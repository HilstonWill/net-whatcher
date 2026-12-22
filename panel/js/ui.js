// Piezas de interfaz compartidas entre vistas.
import {esc, fmtHora, dur, nowS, store} from "./core.js";
import {strip} from "./charts.js";

const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const icons = {
  dashboard: I('<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>'),
  lugares: I('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  cortes: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  dispositivos: I('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
  alertas: I('<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  ajustes: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  menu: I('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};

export const causeTitle = (data, k) => esc((data.causas[k] || data.causas.SILENCIO).t);

export function summary(data){
  const now = nowS(), S = data.sites, down = S.filter(s => s.status === "down"), n = S.length;
  const cortes = S.reduce((a, s) => a + s.outages24, 0), ready = S.filter(s => s.span >= 3600);
  const disp = ready.length ? (ready.reduce((a, s) => a + s.uptime24, 0) / ready.length).toFixed(2) + " %" : "—";
  const last = Math.max(...S.map(s => s.last));
  const title = down.length ? (n === 1 ? "Sin internet" : `${down.length} de ${n} lugares sin internet`) : "Todo en orden";
  const sub = down.length
    ? down.map(s => `<b>${esc(s.name)}</b> desde las ${fmtHora(s.since)}`).join(" · ")
    : `${n === 1 ? esc(S[0].name) + " tiene" : "Los " + n + " lugares tienen"} internet. Último latido hace <b data-ago="${last}">${dur(now - last)}</b>.`;
  return `<section class="hero ${down.length ? "down" : "live"}" aria-live="polite">
    <div class="disc"><i></i><b>${down.length ? "!" : "✓"}</b></div>
    <div class="ht"><h2>${title}</h2><p>${sub}</p></div>
    <div class="hs">
      <div class="tile"><b>${n}</b><span>${n === 1 ? "Lugar vigilado" : "Lugares vigilados"}</span></div>
      <div class="tile"><b>${disp}</b><span>Disponibilidad 24 h</span></div>
      <div class="tile"><b>${cortes}</b><span>${cortes === 1 ? "Corte" : "Cortes"} en 24 h</span></div>
    </div></section>`;
}

export function placeCard(s){
  const now = nowS(), down = s.status === "down", info = s.info || {}, ready = s.span >= 3600;
  const lat = (!down && info.ms != null) ? `${Math.round(info.ms)} ms` : "—";
  const bat = info.bat != null && info.bat >= 0 ? `${Math.round(info.bat)} %` : "—";
  return `<a class="pcard ${down ? "down" : "live"}" href="#/lugares/${encodeURIComponent(s.name)}">
    <div class="name"><span class="dot"></span><strong>${esc(s.name)}</strong>${info.wifi ? `<span class="wifi" title="Red WiFi vigilada">${esc(info.wifi)}</span>` : ""}<span class="pill">${down ? "Sin internet" : "En línea"}</span></div>
    ${strip(s, now, true)}
    <div class="mini">
      <div><b>${ready ? s.uptime24.toFixed(2) + " %" : "—"}</b><span>Disponibilidad 24 h</span></div>
      <div><b>${lat}</b><span>Latencia</span></div>
      <div><b>${bat}</b><span>Batería</span></div>
    </div>
    <div class="more">${down ? `Sin conexión hace <b>${dur(now - s.since)}</b>` : `Último latido hace <span data-ago="${s.last}">${dur(now - s.last)}</span>`} · Ver detalle</div></a>`;
}

/** Filas de la tabla de cortes. `rows`: [{lugar?, ini, fin|null, causa}] */
export function outageTable(data, rows, showPlace){
  if (!rows.length) return `<div class="empty">Sin cortes registrados. Todo en orden.</div>`;
  const now = nowS();
  return `<div class="tw"><table><thead><tr>${showPlace ? "<th>Lugar</th>" : ""}<th>Inicio</th><th>Fin</th><th>Duración</th><th>Causa</th></tr></thead><tbody>${rows.map(r =>
    `<tr>${showPlace ? `<td>${esc(r.lugar)}</td>` : ""}<td>${fmtFechaS(r.ini)}</td><td>${r.fin ? fmtFechaS(r.fin) : "<b>En curso</b>"}</td><td>${dur((r.fin || now) - r.ini)}</td><td><span class="tag">${causeTitle(data, r.causa)}</span></td></tr>`).join("")}</tbody></table></div>`;
}
const fmtFechaS = ts => new Date(ts * 1000).toLocaleString("es", {day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"});

export function allOutages(data){
  const rows = [];
  for (const s of data.sites){
    if (s.status === "down") rows.push({lugar: s.name, ini: s.since, fin: null, causa: s.cause || "SILENCIO"});
    for (const h of s.hist) rows.push({lugar: s.name, ini: h[0], fin: h[1], causa: h[2]});
  }
  return rows.sort((a, b) => b.ini - a.ini);
}

export const needsData = html => store.data ? html : `<div class="card"><p class="empty" style="margin:0">Cargando datos del oyente… si estaba dormido puede tardar hasta un minuto.</p></div>`;
