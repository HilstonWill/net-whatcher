// Vista «Dispositivos»: instalar la app, crear la clave de cada teléfono y ver cuáles están activos.
import {$, esc, cfg, newKey, copy, qrSvg, nowS, dur, store} from "../core.js";
import {icons} from "../ui.js";

let curKey = "", reveal = false;
const keyUrl = () => `${cfg.api}/beat/${curKey}`;
const deepLink = () => `netwatch://setup?u=${encodeURIComponent(keyUrl())}&n=${encodeURIComponent(cfg.lugar)}`;
const masked = () => curKey.slice(0, 6) + "••••••••" + curKey.slice(-4);

function connect(){
  if (!curKey) return `<p class="note" style="margin:0 0 14px">Cada teléfono tiene su propia clave, y solo sirve para enviar latidos: no da acceso al panel.</p>
    <button class="primary" type="button" data-act="mkkey">Crear clave para «${esc(cfg.lugar)}»</button><div class="res" id="kres" role="status"></div>`;
  return `<div class="connect"><div class="qr" id="qr">${qrSvg(deepLink())}</div><div>
    <ol class="steps">
      <li><b>Instala NetWatch</b> en un teléfono que se quede en el lugar, enchufado y conectado al WiFi.</li>
      <li>Abre la app y pulsa <b>Pegar</b> tras copiar la dirección de abajo, o escanea este código con la cámara.</li>
      <li>Pulsa <b>Guardar y probar</b> y luego <b>Iniciar monitoreo</b>. El lugar aparecerá aquí en menos de un minuto.</li>
    </ol>
    <div class="addr"><code>${esc(`${cfg.api}/beat/${reveal ? curKey : masked()}`)}</code><button type="button" data-act="reveal">${reveal ? "Ocultar" : "Mostrar"}</button></div>
    <div class="btns"><button class="primary" type="button" data-act="copy">Copiar dirección</button><button type="button" data-act="mkkey">Crear otra clave</button></div>
    <p class="note">La dirección contiene la clave secreta de este teléfono: no la compartas. Si la cámara no abre la app, usa «Copiar dirección» y «Pegar» en la app.</p></div></div>`;
}

function list(){
  const d = store.data; if (!d) return `<p class="empty">Cargando…</p>`;
  if (!d.sites.length) return `<p class="empty">Todavía no hay teléfonos enviando latidos.</p>`;
  const now = nowS();
  return `<div class="devs">${d.sites.map(s => {
    const i = s.info || {}, off = s.status === "down";
    const bat = i.bat != null && i.bat >= 0 ? ` · batería ${Math.round(i.bat)} %${i.plug === 1 ? " (enchufado)" : ""}` : "";
    return `<div class="dev ${off ? "off" : ""}"><div class="ic">${icons.dispositivos}</div><div class="t"><b>${esc(s.name)}</b><span>${i.dev ? esc(i.dev) + " · " : ""}${i.wifi ? "WiFi " + esc(i.wifi) + " · " : ""}Último latido hace ${dur(now - s.last)}${bat}</span></div><span class="tag ${off ? "" : "ok"}">${off ? "Sin internet" : "Activo"}</span></div>`;
  }).join("")}</div>`;
}

export default {
  id: "dispositivos", group: "Administración", label: "Dispositivos", icon: "dispositivos", live: false, needs: false,
  head: () => ({title: "Dispositivos", sub: "Conecta los teléfonos que vigilan cada lugar."}),
  render(){
    return `<section class="card"><h3>1 · Instala la aplicación</h3><p class="lead">NetWatch es una app de Android que se queda en el lugar a vigilar y envía un latido cada 30 segundos.</p>
        <a class="btn primary" href="NetWatch.apk" download>Descargar NetWatch.apk</a>
        <p class="note">Al instalarla, Android puede pedir permiso para «instalar apps desconocidas». Es normal: la app no viene de Play Store.</p></section>
      <section class="card"><h3>2 · Conecta un teléfono</h3><p class="lead">Nombre del lugar que verás en el panel y en los avisos.</p>
        <input id="f-lugar" value="${esc(cfg.lugar)}" maxlength="40" autocomplete="off" aria-label="Nombre del lugar" style="max-width:360px;margin-bottom:18px">
        <div id="conn">${connect()}</div></section>
      <section class="card"><h3>Teléfonos activos</h3><p class="lead">Los que ya enviaron latidos al oyente.</p><div id="devlist">${list()}</div></section>`;
  },
  mount(root){
    const redraw = () => { $("#conn", root).innerHTML = connect(); };
    const inp = $("#f-lugar", root);
    inp.oninput = () => { cfg.lugar = inp.value.trim() || "Casa"; const q = $("#qr", root); if (q) q.innerHTML = qrSvg(deepLink()); const b = $('[data-act=mkkey]', root); if (b && !curKey) b.textContent = `Crear clave para «${cfg.lugar}»`; };
    root.onclick = async ev => {
      const b = ev.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "reveal"){ reveal = !reveal; redraw(); }
      else if (b.dataset.act === "copy"){ const ok = await copy(keyUrl()); b.textContent = ok ? "¡Copiada!" : "No se pudo copiar"; setTimeout(() => { b.textContent = "Copiar dirección"; }, 1800); }
      else if (b.dataset.act === "mkkey"){
        b.disabled = true;
        try { curKey = await newKey(cfg.lugar); reveal = false; redraw(); }
        catch (e) { b.disabled = false; const k = $("#kres", root); if (k){ k.className = "res bad"; k.textContent = "No se pudo crear la clave. Revisa tu sesión e inténtalo de nuevo."; } }
      }
    };
  },
  onData(root){ const l = $("#devlist", root); if (l) l.innerHTML = list(); },
};
