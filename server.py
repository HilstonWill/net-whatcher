#!/usr/bin/env python3
"""
NetWatch · oyente de latidos (servidor propio, sin dependencias).

Cada dispositivo vigilante (la app Android) llama, con su CLAVE de dispositivo (o el TOKEN maestro):
  GET /beat/<CLAVE>/<lugar>?ms=&bat=&plug=&gap=&wifi=  latido cada ~30 s
  GET /event/<CLAVE>/<lugar>?diag=&since=&bat=&plug= el teléfono vio el corte y avisa por datos móviles
Si el servidor deja de oír latidos GRACE_S segundos, avisa por Telegram.
Administración (con una SESIÓN del login, o el TOKEN maestro):
  POST /login                JSON {user, pass} -> {session, exp}
  GET /api/<SESION>/state    JSON para el panel web (CORS abierto)
  GET /keys/<SESION>/new?label=Casa   genera una clave de dispositivo nueva
  GET /status/<SESION>       panel mínimo HTML
  GET /test/<SESION>         aviso de prueba
  Bot de Telegram: /estado /panel /ayuda   (solo responde a TG_CHAT)

Las claves de dispositivo y las sesiones se firman con HMAC derivado de TOKEN: no se guardan en disco,
así que sobreviven a reinicios. Cambiar TOKEN invalida todas las claves y sesiones.

Variables de entorno:
  TOKEN (obligatoria, >=16)   GRACE_S (def. 90)      CHECK_EVERY_S (def. 5)
  ADMIN_USER (def. admin)     ADMIN_PASS (para entrar al panel con usuario y contraseña)
  TG_TOKEN, TG_CHAT           PANEL_URL (botón «Ver panel»; opcional)
  TZ_OFFSET_H (def. -5)       DATA_DIR  PORT
"""
import base64, hashlib, hmac, json, os, secrets, threading, time
from datetime import datetime, timedelta, timezone
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote
import urllib.request

TOKEN = os.environ.get("TOKEN", "")
ADMIN_USER = os.environ.get("ADMIN_USER", "admin")
ADMIN_PASS = os.environ.get("ADMIN_PASS", "")
SESSION_H = 12
VERSION = "2.3"
GRACE = int(os.environ.get("GRACE_S", "90"))
EVERY = float(os.environ.get("CHECK_EVERY_S", "5"))
TG_TOKEN = os.environ.get("TG_TOKEN", "")
TG_CHAT = os.environ.get("TG_CHAT", "")
TG_API = os.environ.get("TG_API", "https://api.telegram.org").rstrip("/")
PANEL_URL = os.environ.get("PANEL_URL", "").rstrip("/")
TZ = timezone(timedelta(hours=float(os.environ.get("TZ_OFFSET_H", "-5"))))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "datos"))
STATE_FILE = os.path.join(DATA_DIR, "estado.json")
LAT_KEEP = 2880          # ~24 h a un latido cada 30 s
HIST_KEEP = 200

lock = threading.RLock()
sites = {}
pending = []             # avisos que no salieron: [html, intentos]
_last_save = 0.0

CAUSAS = {
    "LAN": ("El teléfono perdió el router",
            "WiFi caído, router apagado o corte de luz en el lugar.",
            ["Mira si el router tiene luz y energía.", "Reinícialo (30 s apagado).",
             "Si hay luz y sigue igual, el problema es la red local."]),
    "ISP": ("Hay router, pero no sale a internet",
            "Falla del proveedor, del módem/ONT o de la línea.",
            ["Reinicia módem/ONT y router (30 s apagados).", "Revisa las luces WAN/PON/Internet del módem.",
             "Si no vuelve, llama al proveedor con la hora del corte."]),
    "DNS": ("Hay internet, pero falla el DNS",
            "Las páginas no resuelven aunque la conexión existe.",
            ["Cambia el DNS del router a 1.1.1.1 y 8.8.8.8."]),
    "SILENCIO": ("Dejaron de llegar señales del lugar",
                 "Puede ser el internet, un corte de luz, el router o el teléfono apagado.",
                 ["Pregunta si hay luz en el lugar.", "Revisa que el teléfono esté encendido y enchufado.",
                  "Si el teléfono tiene SIM, espera: puede enviar el diagnóstico exacto."]),
}


# ------------------------------------------------------------------ utilidades
def hora(ts, fecha=False):
    return datetime.fromtimestamp(ts, TZ).strftime("%d/%m %H:%M" if fecha else "%H:%M")


def dur(s):
    s = int(max(0, s))
    h, r = divmod(s, 3600)
    m, sec = divmod(r, 60)
    return f"{h} h {m} min" if h else (f"{m} min {sec} s" if m else f"{sec} s")


def num(q, key, cast=float, default=None):
    try:
        return cast(q.get(key, [""])[0])
    except (ValueError, IndexError):
        return default


def save(force=False):
    global _last_save
    if not force and time.time() - _last_save < 60:
        return
    _last_save = time.time()
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with lock, open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(sites, f)
    except OSError:
        pass


def load():
    try:
        with open(STATE_FILE, encoding="utf-8") as f:
            sites.update(json.load(f))
    except (OSError, ValueError):
        pass


def overlap(a, b, w0, w1):
    return max(0.0, min(b, w1) - max(a, w0))


def uptime(s, window, now):
    start = max(now - window, s.get("first", now))
    span = now - start
    if span <= 0:
        return 100.0
    down = sum(overlap(h[0], h[1], start, now) for h in s["hist"])
    if s["alerted"] and s["down_since"]:
        down += overlap(s["down_since"], now, start, now)
    return round(100 * (1 - min(down, span) / span), 2)


def disp(s, window, now):
    """Texto de disponibilidad; con menos de 1 h de datos aún no es representativa."""
    return f"{uptime(s, window, now)} %" if now - s.get("first", now) >= 3600 else "calculando…"


def outages_since(s, t0, now):
    n = sum(1 for h in s["hist"] if h[1] >= t0)
    return n + (1 if s["alerted"] else 0)


def is_down(s, now):
    return s["alerted"] or now - s["last"] > GRACE


# ------------------------------------------------------------------ Telegram
def tg(method, payload, timeout=15):
    req = urllib.request.Request(f"{TG_API}/bot{TG_TOKEN}/{method}", data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def panel_link():
    if not PANEL_URL:
        return None
    return f"{PANEL_URL}/#t={TOKEN}"


def send(html, button=True, chat=None):
    if not (TG_TOKEN and (chat or TG_CHAT)):
        print("[AVISO sin Telegram]", html, flush=True)
        return True
    body = {"chat_id": chat or TG_CHAT, "text": html, "parse_mode": "HTML", "disable_web_page_preview": True}
    link = panel_link()
    if button and link:
        body["reply_markup"] = {"inline_keyboard": [[{"text": "📊 Abrir panel", "url": link}]]}
    try:
        return bool(tg("sendMessage", body).get("ok"))
    except Exception as e:
        print("telegram falló:", e, flush=True)
        return False


flush_lock = threading.Lock()


def flush():
    """Envía los avisos en cola (fuera del cerrojo de estado) y reintenta los que fallaron."""
    if not flush_lock.acquire(blocking=False):
        return
    try:
        for p in list(pending):
            if send(p[0]) or p[1] >= 30:
                pending.remove(p)
            else:
                p[1] += 1
    finally:
        flush_lock.release()


def enqueue(html):
    pending.append([html, 0])
    threading.Thread(target=flush, daemon=True).start()


def msg_down(name, s, diag, desde):
    titulo, detalle, pasos = CAUSAS.get(diag, CAUSAS["SILENCIO"])
    info = s.get("info", {})
    red = f" ({escape(info['wifi'])})" if info.get("wifi") else ""
    lineas = [f"🔴 <b>Sin internet · {escape(name)}</b>{red}", "",
              f"<b>{escape(titulo)}</b>", escape(detalle), "",
              f"🕐 Desde las <b>{hora(desde)}</b> (hace {dur(time.time() - desde)})"]
    if info.get("bat") is not None:
        modo = "enchufado" if info.get("plug") else "<b>con batería</b>"
        lineas.append(f"🔋 Teléfono vigilante: {int(info['bat'])} % · {modo}")
        if info.get("plug") == 0 and diag in ("LAN", "SILENCIO"):
            lineas.append("⚡ El teléfono pasó a batería: es probable que se fuera la luz.")
    lineas += ["", "<b>Qué hacer</b>"] + [f"{i}. {escape(p)}" for i, p in enumerate(pasos, 1)]
    return "\n".join(lineas)


def msg_up(name, s, ini, fin, diag):
    now = time.time()
    titulo = CAUSAS.get(diag or "SILENCIO", CAUSAS["SILENCIO"])[0]
    hoy = now - 86400
    return "\n".join([
        f"🟢 <b>Internet restablecido · {escape(name)}</b>" + (f" ({escape(s['info']['wifi'])})" if s.get("info", {}).get("wifi") else ""), "",
        f"⏱ Duración del corte: <b>{dur(fin - ini)}</b>",
        f"🕐 {hora(ini)} → {hora(fin)}",
        f"🔎 Causa: {escape(titulo)}", "",
        f"📈 Disponibilidad 24 h: <b>{disp(s, 86400, now)}</b> · 7 días: {disp(s, 7 * 86400, now)}",
        f"📉 Cortes en 24 h: {outages_since(s, hoy, now)}",
    ])


def msg_nuevo(name, s):
    info = s.get("info", {})
    lineas = [f"🆕 <b>Lugar conectado · {escape(name)}</b>", ""]
    if info.get("dev"):
        lineas.append(f"📱 Teléfono: {escape(info['dev'])}")
    if info.get("wifi"):
        lineas.append(f"📶 Red WiFi: {escape(info['wifi'])}")
    if info.get("bat") is not None:
        lineas.append(f"🔋 Batería: {int(info['bat'])} %")
    lineas += ["", "Ya lo vigilo. Te aviso si pierde internet."]
    return "\n".join(lineas)


def msg_estado():
    now = time.time()
    if not sites:
        return "ℹ️ Aún no hay dispositivos conectados. Instala NetWatch y pega la URL del oyente."
    out = ["📡 <b>Estado de tus lugares</b>", ""]
    for name, s in sorted(sites.items()):
        info = s.get("info", {})
        if is_down(s, now):
            desde = s["down_since"] or s["last"]
            wf = f" 📶 {escape(info['wifi'])}" if info.get("wifi") else ""
            out.append(f"🔴 <b>{escape(name)}</b>{wf} · sin internet desde las {hora(desde)} ({dur(now - desde)})")
        else:
            ms = f" · {int(info['ms'])} ms" if info.get("ms") is not None else ""
            wf = f" 📶 {escape(info['wifi'])}" if info.get("wifi") else ""
            out.append(f"🟢 <b>{escape(name)}</b>{wf} · en línea{ms} · último latido hace {dur(now - s['last'])}")
        out.append(f"      Disponibilidad 24 h: {disp(s, 86400, now)} · 7 d: {disp(s, 7 * 86400, now)}")
    return "\n".join(out)


# ------------------------------------------------------------------ lógica
def new_site(now):
    return {"first": now, "last": now, "beats": 0, "down_since": None, "alerted": False, "cause": None,
            "info": {}, "hist": [], "lat": []}


def touch_info(s, q):
    for k, cast in (("ms", float), ("bat", float), ("plug", int)):
        v = num(q, k, cast)
        if v is not None:
            s["info"][k] = v
    for k, n in (("wifi", 40), ("dev", 40)):
        w = (q.get(k, [""])[0] or "").strip()[:n]
        if w:
            s["info"][k] = w


def beat(name, q):
    now = time.time()
    gap = num(q, "gap", float, 0) or 0
    with lock:
        nuevo = name not in sites
        s = sites.setdefault(name, new_site(now))
        s["last"] = now
        s["beats"] += 1
        touch_info(s, q)
        if nuevo:
            enqueue(msg_nuevo(name, s))
        if "ms" in s["info"]:
            s["lat"].append([int(now), round(s["info"]["ms"])])
            del s["lat"][:-LAT_KEEP]
        if s["alerted"] and s["down_since"]:
            ini, diag = s["down_since"], s["cause"]
            s["hist"] = ([[ini, now, diag]] + s["hist"])[:HIST_KEEP]
            s["alerted"], s["down_since"], s["cause"] = False, None, None
            enqueue(msg_up(name, s, ini, now, diag))
            save(True)
        elif gap > GRACE:          # el servidor durmió/reinició durante el corte: lo cuenta la app
            ini = now - gap
            s["hist"] = ([[ini, now, "SILENCIO"]] + s["hist"])[:HIST_KEEP]
            enqueue(msg_up(name, s, ini, now, "SILENCIO"))
            save(True)
        else:
            save()


def event(name, q):
    """El teléfono detectó el corte y lo avisa por datos móviles (sin esperar el plazo)."""
    now = time.time()
    diag = (q.get("diag", ["ISP"])[0] or "ISP").upper()
    diag = diag if diag in CAUSAS else "ISP"
    since = num(q, "since", float, now) or now
    with lock:
        nuevo = name not in sites
        s = sites.setdefault(name, new_site(now))
        touch_info(s, q)
        if nuevo:
            enqueue(msg_nuevo(name, s))
        if s["alerted"]:
            s["cause"] = diag          # ya avisado por silencio: afina la causa para el aviso de recuperación
        else:
            s["alerted"], s["down_since"], s["cause"] = True, min(since, now), diag
            enqueue(msg_down(name, s, diag, s["down_since"]))
        save(True)


def watcher():
    while True:
        time.sleep(EVERY)
        now = time.time()
        with lock:
            for name, s in sites.items():
                if not s["alerted"] and now - s["last"] > GRACE:
                    s["alerted"], s["down_since"], s["cause"] = True, s["last"], "SILENCIO"
                    enqueue(msg_down(name, s, "SILENCIO", s["last"]))
                    save(True)
        if pending:
            flush()


def poller():
    """Atiende los comandos del bot. Solo responde al chat autorizado."""
    if not (TG_TOKEN and TG_CHAT):
        return
    offset = 0
    while True:
        try:
            r = tg("getUpdates", {"offset": offset, "timeout": 25}, timeout=35)
            for u in r.get("result", []):
                offset = u["update_id"] + 1
                m = u.get("message") or {}
                if str(m.get("chat", {}).get("id", "")) != str(TG_CHAT):
                    continue
                cmd = (m.get("text") or "").strip().split(" ")[0].split("@")[0].lower()
                if cmd in ("/estado", "/status"):
                    with lock:
                        texto = msg_estado()
                    send(texto)
                elif cmd == "/panel":
                    send("📊 Tu panel de monitoreo está aquí:" if panel_link() else "El panel aún no está configurado.")
                elif cmd in ("/start", "/ayuda", "/help"):
                    send("👋 <b>NetWatch</b>\nTe aviso cuando se cae el internet en tus lugares y cuando vuelve.\n\n"
                         "/estado — situación actual\n/panel — abrir el panel\n/ayuda — esta ayuda", button=False)
        except Exception as e:
            print("poller:", e, flush=True)
            time.sleep(5)


def state_json():
    now = time.time()
    out = []
    with lock:
        for name, s in sorted(sites.items()):
            lat = s["lat"][-360:]
            step = max(1, len(lat) // 180)
            down = is_down(s, now)
            out.append({
                "name": name, "status": "down" if down else "up", "last": s["last"], "first": s["first"],
                "since": (s["down_since"] or s["last"]) if down else None, "cause": s["cause"] or ("SILENCIO" if down else None),
                "info": s["info"], "beats": s["beats"], "span": now - s["first"],
                "uptime24": uptime(s, 86400, now), "uptime7": uptime(s, 7 * 86400, now),
                "outages24": outages_since(s, now - 86400, now),
                "lat": lat[::step], "hist": s["hist"][:50],
            })
    return json.dumps({"now": now, "grace": GRACE, "tg": bool(TG_TOKEN and TG_CHAT), "ver": VERSION, "check_s": EVERY, "tz": TZ.utcoffset(None).total_seconds() / 3600,
                       "causas": {k: {"t": v[0], "d": v[1], "p": v[2]} for k, v in CAUSAS.items()}, "sites": out})


def mini_page():
    with lock:
        msg = msg_estado().replace("<b>", "").replace("</b>", "")
    return f"<!DOCTYPE html><meta charset=utf-8><meta http-equiv=refresh content=15><pre style='font:15px system-ui;padding:20px'>{escape(msg)}</pre>"



# ---------- Autenticación sin estado (HMAC derivado de TOKEN) ----------
def eq(a, b):
    return hmac.compare_digest(str(a).encode(), str(b).encode())


def _sig(msg):
    k = hashlib.sha256(("nw|" + TOKEN).encode()).digest()
    return hmac.new(k, msg.encode(), hashlib.sha256).hexdigest()[:32]


def _b64(t):
    return base64.urlsafe_b64encode(t.encode()).decode().rstrip("=")


def make_session():
    exp = int(time.time() + SESSION_H * 3600)
    return f"s.{exp}.{_sig(f'sess|{exp}')}", exp


def ok_session(c):
    p = c.split(".")
    return len(p) == 3 and p[0] == "s" and p[1].isdigit() and int(p[1]) > time.time() and eq(p[2], _sig(f"sess|{p[1]}"))


def make_key(label):
    lb, nonce = _b64(label[:40]), secrets.token_hex(4)
    return f"nw.{lb}.{nonce}.{_sig(f'dev|{lb}|{nonce}')}"


def ok_key(c):
    p = c.split(".")
    return len(p) == 4 and p[0] == "nw" and eq(p[3], _sig(f"dev|{p[1]}|{p[2]}"))


def is_master(c):
    return bool(TOKEN) and eq(c, TOKEN)


def auth_admin(c):
    return is_master(c) or ok_session(c)


def auth_device(c):
    return is_master(c) or ok_key(c)


_fails = {}   # ip -> (intentos, primer intento)
_last_test = [0.0]   # evita inundar Telegram con avisos de prueba


def throttled(ip):
    n, t = _fails.get(ip, (0, 0))
    if time.time() - t > 600:
        _fails.pop(ip, None)
        return False
    return n >= 8


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body, ctype="text/plain; charset=utf-8"):
        b = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(b)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def login(self):
        ip = (self.headers.get("X-Forwarded-For", "").split(",")[0].strip()) or self.client_address[0]
        if not ADMIN_PASS:
            return self.reply(503, "el inicio de sesión no está configurado en el oyente")
        if throttled(ip):
            return self.reply(429, "demasiados intentos; espera 10 minutos")
        try:
            n = min(int(self.headers.get("Content-Length", "0")), 1024)
            body = json.loads(self.rfile.read(n) or b"{}")
            user, pw = str(body.get("user", "")), str(body.get("pass", ""))
        except Exception:
            return self.reply(400, "solicitud no válida")
        ok_u, ok_p = eq(user, ADMIN_USER), eq(pw, ADMIN_PASS)
        if ok_u and ok_p:
            _fails.pop(ip, None)
            ses, exp = make_session()
            return self.reply(200, json.dumps({"session": ses, "exp": exp}), "application/json; charset=utf-8")
        n0, t0 = _fails.get(ip, (0, time.time()))
        _fails[ip] = (n0 + 1, t0)
        time.sleep(1)
        return self.reply(401, "usuario o contraseña incorrectos")

    def handle_any(self):
        u = urlparse(self.path)
        parts = [unquote(p) for p in u.path.strip("/").split("/")]
        if parts in (["health"], [""]):
            return self.reply(200, "ok")
        if parts == ["login"] and self.command == "POST":
            return self.login()
        admin = bool(parts) and parts[0] in ("status", "api", "keys")   # /test también la usa la app con su clave
        if len(parts) >= 2 and parts[0] in ("beat", "event", "status", "test", "api", "keys") and TOKEN \
                and (auth_admin(parts[1]) if admin else (auth_device(parts[1]) or (parts[0] == "test" and auth_admin(parts[1])))):
            q = parse_qs(u.query)
            if parts[0] == "keys" and parts[2:3] == ["new"]:
                label = (q.get("label", [""])[0].strip() or "Casa")[:40]
                return self.reply(200, json.dumps({"key": make_key(label), "label": label}), "application/json; charset=utf-8")
            if parts[0] in ("beat", "event") and len(parts) >= 3 and parts[2].strip():
                (beat if parts[0] == "beat" else event)(parts[2].strip()[:40], q)
                return self.reply(200, "ok")
            if parts[0] == "api" and parts[2:3] == ["state"]:
                return self.reply(200, state_json(), "application/json; charset=utf-8")
            if parts[0] == "status":
                return self.reply(200, mini_page(), "text/html; charset=utf-8")
            if parts[0] == "test":
                now_t = time.time()
                if now_t - _last_test[0] < 15:
                    return self.reply(429, "espera unos segundos")
                _last_test[0] = now_t
                ok = send("✅ <b>NetWatch funciona</b>\nLos avisos de tu oyente están configurados correctamente.")
                return self.reply(200 if ok else 502, "enviado" if ok else "falló el envío")
        return self.reply(404, "no encontrado")

    do_GET = do_POST = do_HEAD = handle_any


if __name__ == "__main__":
    if len(TOKEN) < 16:
        raise SystemExit("Define TOKEN (mínimo 16 caracteres) como variable de entorno.")
    load()
    now = time.time()
    for s in sites.values():     # tras un reinicio, cada lugar recibe un margen completo antes de alertar
        if not s["alerted"]:
            s["last"] = now
    threading.Thread(target=watcher, daemon=True).start()
    threading.Thread(target=poller, daemon=True).start()
    port = int(os.environ.get("PORT", "8080"))
    print(f"NetWatch oyente · puerto {port} · gracia {GRACE}s · telegram={'sí' if TG_TOKEN else 'no'} · "
          f"panel={'sí' if PANEL_URL else 'no'}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
