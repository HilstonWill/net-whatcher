// Núcleo compartido: configuración, sesión, acceso al oyente, formatos y utilidades.
export const API_DEFAULT = "https://net-whatcher.onrender.com";
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

// El enlace del bot llega como #t=TOKEN: se guarda en este navegador y se quita de la URL.
(() => {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("t")) localStorage.nw_tok = h.get("t");
  if (h.get("api")) localStorage.nw_api = h.get("api");
  if (h.get("t") || h.get("api")) history.replaceState(null, "", location.pathname + location.search + "#/dashboard");
})();

export const cfg = {
  get api(){ return (localStorage.nw_api || API_DEFAULT).replace(/\/+$/, ""); },
  get tok(){ return localStorage.nw_tok || ""; },
  get ses(){ return (+localStorage.nw_exp || 0) * 1000 > Date.now() ? (localStorage.nw_ses || "") : ""; },
  get cred(){ return this.ses || this.tok; },
  get exp(){ return +localStorage.nw_exp || 0; },
  get user(){ return localStorage.nw_user || ""; },
  get lugar(){ return localStorage.nw_lugar || "Casa"; },
  set lugar(v){ localStorage.nw_lugar = v; },
};
export const clearAuth = () => ["nw_ses", "nw_exp", "nw_tok"].forEach(k => localStorage.removeItem(k));

// Tema: auto | claro | oscuro
export const theme = {
  get(){ return localStorage.nw_theme || "auto"; },
  set(v){ if (v === "auto") localStorage.removeItem("nw_theme"); else localStorage.nw_theme = v; this.apply(); },
  apply(){ const t = this.get(); if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t); },
};
theme.apply();

// ---------- Formatos ----------
export const fmtHora = ts => new Date(ts * 1000).toLocaleTimeString("es", {hour:"2-digit", minute:"2-digit"});
export const fmtFecha = ts => new Date(ts * 1000).toLocaleString("es", {day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit"});
export function dur(s){
  s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min ${x} s` : `${x} s`;
}

// ---------- Datos del oyente ----------
export const store = { data: null, skew: 0, lastOk: 0, error: "", inflight: false };
export const bus = new EventTarget();
export const nowS = () => Date.now() / 1000 + store.skew;

export async function load(){
  if (store.inflight || !cfg.cred) return; store.inflight = true;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch(`${cfg.api}/api/${encodeURIComponent(cfg.cred)}/state`, {signal: ctl.signal, cache: "no-store"});
    if (r.status === 404){ clearAuth(); store.data = null; store.error = ""; bus.dispatchEvent(new Event("auth")); return; }
    if (!r.ok) throw new Error("http " + r.status);
    store.data = await r.json(); store.skew = store.data.now - Date.now() / 1000; store.lastOk = Date.now(); store.error = "";
  } catch (e) { store.error = store.data ? "stale" : "net"; }
  finally { clearTimeout(to); store.inflight = false; bus.dispatchEvent(new Event("data")); }
}

export async function login(user, pass){
  try {
    const x = await fetch(`${cfg.api}/login`, {method: "POST", body: JSON.stringify({user, pass}), cache: "no-store"});
    if (x.ok){ const j = await x.json(); localStorage.nw_ses = j.session; localStorage.nw_exp = j.exp; localStorage.nw_user = user; return {ok: true}; }
    return {ok: false, msg: x.status === 401 ? "Usuario o contraseña incorrectos."
      : x.status === 429 ? "Demasiados intentos. Espera 10 minutos."
      : x.status === 503 ? "El oyente aún no tiene configurado el inicio de sesión."
      : "No se pudo entrar. Inténtalo de nuevo."};
  } catch (e) { return {ok: false, msg: "No se pudo contactar con el oyente. Si estaba dormido, espera un minuto e inténtalo otra vez."}; }
}

export async function newKey(label){
  const r = await fetch(`${cfg.api}/keys/${encodeURIComponent(cfg.cred)}/new?label=${encodeURIComponent(label)}`, {cache: "no-store"});
  if (!r.ok) throw new Error("x");
  return (await r.json()).key;
}

export async function sendTest(){
  try {
    const x = await fetch(`${cfg.api}/test/${encodeURIComponent(cfg.cred)}`, {cache: "no-store"});
    if (x.ok) return {ok: true, msg: "Listo: revisa tu Telegram, debe llegar un mensaje."};
    if (x.status === 429) return {ok: false, msg: "Espera unos segundos antes de enviar otra prueba."};
    if (x.status === 404) return {ok: false, msg: "El oyente respondió, pero la credencial no es válida."};
    return {ok: false, msg: "El oyente funciona, pero no pudo enviar el mensaje de Telegram."};
  } catch (e) { return {ok: false, msg: "No se pudo contactar con el oyente."}; }
}

export async function copy(text){
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} t.remove(); return ok;
  }
}

// ---------- Código QR (librería qr.js cargada antes como global) ----------
export function qrSvg(text){
  const q = window.qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 3; let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c+m} ${r+m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n+2*m} ${n+2*m}" shape-rendering="crispEdges" role="img" aria-label="Código QR con la dirección del oyente"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#13201c"/></svg>`;
}

// ---------- Tooltip global ----------
const tip = () => $("#tip");
export function showTip(x, y, html){
  const t = tip(); if (!t) return; t.innerHTML = html; t.classList.add("on");
  const w = t.offsetWidth; t.style.left = Math.min(innerWidth - w - 8, Math.max(8, x + 14)) + "px"; t.style.top = (y + 16) + "px";
}
export const hideTip = () => tip()?.classList.remove("on");
