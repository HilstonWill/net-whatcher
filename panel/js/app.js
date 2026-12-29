// Arranque: inicio de sesión, estructura con menú lateral, rutas por hash y sondeo de datos.
import {$, $$, esc, cfg, store, bus, load, login, dur, nowS, theme} from "./core.js";
import {wire} from "./charts.js";
import {icons} from "./ui.js";
import dashboard from "./views/dashboard.js";
import lugares from "./views/lugares.js";
import cortes from "./views/cortes.js";
import dispositivos from "./views/dispositivos.js";
import alertas from "./views/alertas.js";
import ajustes from "./views/ajustes.js";

// Para añadir un apartado nuevo: crea js/views/<nombre>.js y agrégalo a esta lista.
const views = [dashboard, lugares, cortes, dispositivos, alertas, ajustes];
const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 17h6l3-8 5 15 3-7h7" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#3155e7"/><path d="M4 17h6l3-8 5 15 3-7h7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const root = $("#root");
let current = null, arg = "", lastHtml = "", hadData = false, started = false, inApp = false;

/* ---------- Inicio de sesión ---------- */
function showLogin(msg = ""){
  inApp = false; document.body.classList.remove("menu");
  root.innerHTML = `<div class="login-wrap"><section class="login"><div class="logo">${LOGO}NetWatch</div>
    <h1>Entra a tu panel</h1><p>Usa el usuario y la contraseña de administrador de tu oyente.</p>
    <form id="lf"><label for="l-u">Usuario</label><input id="l-u" name="username" autocomplete="username" autocapitalize="none" required>
    <label for="l-p">Contraseña</label><input id="l-p" name="password" type="password" autocomplete="current-password" required>
    <div class="btns"><button class="primary" type="submit">Entrar</button></div><div class="res bad" id="lres" role="alert">${esc(msg)}</div></form></section></div>`;
  $("#lf").onsubmit = async ev => {
    ev.preventDefault(); const r = $("#lres"); r.className = "res"; r.textContent = "Entrando… si el oyente estaba dormido puede tardar hasta un minuto.";
    const x = await login($("#l-u").value.trim(), $("#l-p").value);
    if (x.ok){ showApp(); load(); } else { r.className = "res bad"; r.textContent = x.msg; }
  };
  $("#l-u").focus();
}

/* ---------- Estructura con menú lateral ---------- */
function showApp(){
  inApp = true; lastHtml = ""; hadData = false;
  const groups = [...new Set(views.map(v => v.group))];
  root.innerHTML = `<div class="app">
    <aside class="side" id="side"><div class="brand"><span class="mark">${MARK}</span><div><b>NetWatch</b><small>Monitor de internet</small></div></div>
      <nav class="nav" id="nav" aria-label="Secciones">${groups.map(g => `<p class="ntitle">${g}</p>${views.filter(v => v.group === g).map(v => `<a href="#/${v.id}" data-id="${v.id}">${icons[v.icon]}${v.label}</a>`).join("")}`).join("")}</nav>
      <div class="side-foot" id="foot"></div></aside>
    <div class="scrim" id="scrim"></div>
    <div class="main"><header class="topbar"><button id="burger" class="ib" type="button" aria-label="Abrir menú">${icons.menu}</button>
      <div class="bc"><span id="bc-sec"></span><b id="bc-title"></b></div>
      <div class="tb-right"><span class="chip" id="chip"></span><button id="themebtn" class="themebtn" type="button" aria-label="Cambiar tema" title="Cambiar tema">${icons.moon}</button>
        <div class="who"><span class="av">AD</span><div><b>${esc(cfg.user || "admin")}</b><small>Administrador</small></div></div></div></header>
      <div class="content"><div id="msg"></div><div id="ph"></div><main id="view"></main></div></div></div>`;
  $("#themebtn").onclick = () => { const dark = document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme:dark)").matches); theme.set(dark ? "light" : "dark"); };
  $("#burger").onclick = () => document.body.classList.toggle("menu");
  $("#scrim").onclick = () => document.body.classList.remove("menu");
  $("#nav").onclick = () => document.body.classList.remove("menu");
  if (!started){ started = true; setInterval(load, 5000); setInterval(tick, 1000); document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); }); }
  route(); tick();
}

function parse(){
  const [id, ...rest] = location.hash.replace(/^#\/?/, "").split("/");
  return {id: id || "dashboard", arg: decodeURIComponent(rest.join("/"))};
}

function route(){
  if (!inApp) return;
  const r = parse(); current = views.find(v => v.id === r.id) || dashboard; arg = r.arg;
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.id === current.id));
  document.body.classList.remove("menu"); window.scrollTo(0, 0);
  paint(true);
}

function paint(force){
  if (!inApp || !current) return;
  const view = $("#view"), ctx = {data: store.data, arg, rerender: () => paint(true)};
  if (!force && !current.live && hadData === !!store.data) return;
  const h = current.head(ctx);
  $("#ph").innerHTML = `<div class="page-h"><div>${h.crumb ? `<a class="crumb" href="${h.crumb.href}">${esc(h.crumb.text)}</a>` : ""}<h1>${esc(h.title)}</h1><p>${esc(h.sub || "")}</p></div></div>`;
  document.title = `${h.title} · NetWatch`;
  const bs = $("#bc-sec"), bt = $("#bc-title"); if (bs){ bs.textContent = current.group; bt.textContent = current.label; }
  const html = current.needs && !store.data
    ? `<div class="card"><p class="empty" style="margin:0">Cargando datos del oyente… si estaba dormido puede tardar hasta un minuto.</p></div>`
    : current.render(ctx);
  hadData = !!store.data;
  if (html === lastHtml && !force) return;
  lastHtml = html; view.innerHTML = html; view.onclick = null; view.oninput = null;
  if (current.mount) current.mount(view, ctx);
  if (store.data) wire(view, store.data.sites);
}

function banner(){
  const m = $("#msg"); if (!m) return;
  m.innerHTML = store.error ? `<div class="banner err"><b>No se pudo contactar con el oyente.</b> ${store.error === "stale" ? "Se muestran los últimos datos recibidos." : "Si estaba dormido, puede tardar hasta un minuto en despertar; se reintenta solo."}</div>` : "";
}

function tick(){
  $$("[data-ago]").forEach(e => { e.textContent = dur(nowS() - +e.dataset.ago); });
  const f = $("#foot"); if (!f) return;
  const ago = store.lastOk ? Math.max(0, Math.round((Date.now() - store.lastOk) / 1000)) : null;
  const est = store.error ? "Sin conexión" : ago === null ? "Conectando…" : "Conectado", sub = ago === null ? "Esperando datos" : `Actualizado hace ${ago} s`;
  f.innerHTML = `<b><span class="live-dot ${store.error ? "off" : ""}"></span>${est}</b>${sub}`;
  const c = $("#chip"); if (c) c.innerHTML = `<span class="live-dot ${store.error ? "off" : ""}"></span>${est} · ${sub.toLowerCase()}`;
}

bus.addEventListener("data", () => { if (!inApp) return; banner(); paint(false); if (current?.onData && store.data) current.onData($("#view"), {data: store.data, arg}); tick(); });
bus.addEventListener("auth", ev => showLogin(ev.detail?.manual ? "" : "Tu sesión venció o la clave cambió. Entra de nuevo."));
window.addEventListener("hashchange", route);
document.addEventListener("click", ev => { const r = ev.target.closest("tr[data-href]"); if (r && !ev.target.closest("a")) location.hash = r.dataset.href; });

if (cfg.cred){ showApp(); load(); } else showLogin();
