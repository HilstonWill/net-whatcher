#!/usr/bin/env python3
"""
Oyente de latidos (dead-man's switch) — servidor propio, sin dependencias.

Los teléfonos/equipos de cada lugar llaman cada ~60 s:
    GET  https://TU-SERVIDOR/beat/<TOKEN>/<lugar>?gap=<seg>
Si pasan más de GRACE_S segundos sin latido, te avisa (ntfy y/o Telegram).
Cuando vuelven los latidos, te avisa que volvió y cuánto duró.

Variables de entorno:
  TOKEN         (obligatoria) secreto compartido con la app; va en la URL
  GRACE_S       segundos sin latido para declarar corte (def. 150)
  CHECK_EVERY_S cada cuánto revisa (def. 10)
  NTFY_TOPIC    tema de ntfy.sh para el push a tu celular   (opcional)
  NTFY_URL      servidor ntfy (def. https://ntfy.sh; sirve uno propio)
  TG_TOKEN, TG_CHAT   Telegram (opcional)
  TZ_OFFSET_H   zona horaria para las horas del aviso (def. -5)
  DATA_DIR      carpeta para guardar estado (def. ./datos)
  PORT          (Render lo define)
"""
import hmac, json, os, threading, time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from html import escape
from urllib.parse import urlparse, parse_qs, unquote
import urllib.request

TOKEN = os.environ.get("TOKEN", "")
GRACE = int(os.environ.get("GRACE_S", "150"))
EVERY = float(os.environ.get("CHECK_EVERY_S", "10"))
NTFY_TOPIC = os.environ.get("NTFY_TOPIC", "")
NTFY_URL = os.environ.get("NTFY_URL", "https://ntfy.sh").rstrip("/")
TG_TOKEN = os.environ.get("TG_TOKEN", "")
TG_CHAT = os.environ.get("TG_CHAT", "")
TZ = timezone(timedelta(hours=float(os.environ.get("TZ_OFFSET_H", "-5"))))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "datos"))
STATE_FILE = os.path.join(DATA_DIR, "estado.json")

lock = threading.Lock()
sites = {}      # lugar -> {"last": ts, "down_since": ts|None, "alerted": bool, "beats": n, "hist": [[ini, fin], ...]}
pending = []    # avisos que no pudieron salir: [titulo, texto, intentos]


def hora(ts):
    return datetime.fromtimestamp(ts, TZ).strftime("%d/%m %H:%M")


def dur(s):
    s = int(s)
    h, r = divmod(s, 3600)
    m, sec = divmod(r, 60)
    return f"{h} h {m} min" if h else (f"{m} min {sec} s" if m else f"{sec} s")


def save():
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(sites, f)
    except OSError:
        pass


def load():
    try:
        with open(STATE_FILE, encoding="utf-8") as f:
            sites.update(json.load(f))
    except (OSError, ValueError):
        pass


def _post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return 200 <= r.status < 300


def send(title, text):
    """True si al menos un canal lo aceptó (o si no hay canales configurados, se imprime)."""
    ok, any_channel = False, False
    if NTFY_TOPIC:
        any_channel = True
        try:
            ok |= _post(NTFY_URL + "/", {"topic": NTFY_TOPIC, "title": title, "message": text,
                                          "priority": 4, "tags": ["warning"]})
        except Exception as e:
            print("ntfy falló:", e, flush=True)
    if TG_TOKEN and TG_CHAT:
        any_channel = True
        try:
            ok |= _post(f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
                        {"chat_id": TG_CHAT, "text": f"{title}\n{text}"})
        except Exception as e:
            print("telegram falló:", e, flush=True)
    print(f"[AVISO] {title} — {text}", flush=True)
    return ok if any_channel else True


def enqueue(title, text):
    if not send(title, text):
        pending.append([title, text, 1])


def watcher():
    while True:
        time.sleep(EVERY)
        now = time.time()
        with lock:
            for name, s in sites.items():
                if not s["alerted"] and now - s["last"] > GRACE:
                    s["down_since"] = s["last"]
                    s["alerted"] = True
                    enqueue(f"Se fue el internet ({name})",
                            f"Dejaron de llegar los latidos de «{name}» desde {hora(s['last'])}. "
                            f"Puede ser: internet/proveedor, luz, router o teléfono apagado.")
                    save()
            for p in list(pending):                       # reintentos de avisos fallidos
                if send(p[0], p[1]) or p[2] >= 20:
                    pending.remove(p)
                else:
                    p[2] += 1


def beat(name, gap):
    now = time.time()
    with lock:
        s = sites.setdefault(name, {"last": now, "down_since": None, "alerted": False, "beats": 0, "hist": []})
        s["last"] = now
        s["beats"] += 1
        if s["alerted"] and s["down_since"]:
            d = now - s["down_since"]
            s["hist"] = ([[s["down_since"], now]] + s["hist"])[:30]
            s["alerted"], s["down_since"] = False, None
            enqueue(f"Internet volvió ({name})",
                    f"Corte de {dur(d)} ({hora(now - d)} a {hora(now)}). Los latidos se reanudaron.")
        elif gap > GRACE:   # el servidor se reinició/durmió durante el corte: lo cuenta la app
            s["hist"] = ([[now - gap, now]] + s["hist"])[:30]
            enqueue(f"Internet volvió ({name})",
                    f"Estuvo ~{dur(gap)} sin latidos ({hora(now - gap)} a {hora(now)}).")
        save()


def page():
    now = time.time()
    rows = ""
    with lock:
        for name, s in sorted(sites.items()):
            down = now - s["last"] > GRACE
            estado = "🔴 SIN LATIDOS" if down else "🟢 en línea"
            hist = "<br>".join(f"{hora(a)} → {hora(b)} ({dur(b - a)})" for a, b in s["hist"][:8]) or "—"
            rows += (f"<tr><td><b>{escape(name)}</b></td><td>{estado}</td>"
                     f"<td>hace {dur(now - s['last'])}</td><td>{s['beats']}</td><td>{hist}</td></tr>")
    return ("<!DOCTYPE html><html lang='es'><meta charset='utf-8'><meta name='viewport' content='width=device-width'>"
            "<meta http-equiv='refresh' content='15'><title>Oyente</title>"
            "<style>body{font:15px system-ui;max-width:900px;margin:24px auto;padding:0 12px}"
            "td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}</style>"
            f"<h2>Oyente de latidos</h2><p>Tiempo de gracia: {GRACE} s</p>"
            "<table><tr><th>Lugar</th><th>Estado</th><th>Último latido</th><th>Latidos</th><th>Cortes</th></tr>"
            f"{rows or '<tr><td colspan=5>Aún no llegan latidos.</td></tr>'}</table></html>")


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body, ctype="text/plain; charset=utf-8"):
        b = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(b)

    def handle_any(self):
        u = urlparse(self.path)
        parts = [unquote(p) for p in u.path.strip("/").split("/")]
        if parts == ["health"] or parts == [""]:
            return self.reply(200, "ok")
        if len(parts) >= 2 and parts[0] in ("beat", "status", "test") and TOKEN \
                and hmac.compare_digest(parts[1], TOKEN):
            if parts[0] == "beat" and len(parts) >= 3 and parts[2].strip():
                q = parse_qs(u.query)
                try:
                    gap = float(q.get("gap", ["0"])[0])
                except ValueError:
                    gap = 0
                beat(parts[2].strip()[:40], gap)
                return self.reply(200, "ok")
            if parts[0] == "status":
                return self.reply(200, page(), "text/html; charset=utf-8")
            if parts[0] == "test":
                ok = send("Prueba del oyente", "Si lees esto, los avisos del oyente funcionan.")
                return self.reply(200 if ok else 502, "enviado" if ok else "falló el envío")
        return self.reply(404, "no encontrado")

    do_GET = do_POST = do_HEAD = handle_any


if __name__ == "__main__":
    if len(TOKEN) < 16:
        raise SystemExit("Define TOKEN (mínimo 16 caracteres) como variable de entorno.")
    load()
    now = time.time()
    for s in sites.values():     # al arrancar, da a cada lugar un margen completo antes de alertar
        s["last"] = max(s["last"], now) if not s["alerted"] else s["last"]
    threading.Thread(target=watcher, daemon=True).start()
    port = int(os.environ.get("PORT", "8080"))
    print(f"Oyente en puerto {port} · gracia {GRACE}s · ntfy={'sí' if NTFY_TOPIC else 'no'} · "
          f"telegram={'sí' if TG_TOKEN else 'no'}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
