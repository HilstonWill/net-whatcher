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
  wifi: I('<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r=".8"/>'),
  ok: I('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>'),
  warn: I('<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v5M12 18v.1"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'),
  moon: I('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'),
  logout: I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  menu: I('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};

export const causeTitle = (data, k) => esc((data.causas[k] || data.causas.SILENCIO).t);

/** Titular de estado: la palabra grande, el trazo del latido y cuatro cifras. */
export function summary(data){
  const now = nowS(), S = data.sites, down = S.filter(s => s.status === "down"), n = S.length;
  const cortes = S.reduce((a, s) => a + s.outages24, 0), ready = S.filter(s => s.span >= 3600);
  const disp = ready.length ? (ready.reduce((a, s) => a + s.uptime24, 0) / ready.length).toFixed(2) + " %" : "—";
  const lats = S.filter(s => s.status !== "down" && s.info && s.info.ms != null).map(s => s.info.ms);
  const lat = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) + " ms" : "—";
  const last = Math.max(...S.map(s => s.last));
  const word = down.length ? (down.length === n && n === 1 ? "Sin internet" : `${down.length} de ${n} sin internet`) : "En línea";
  const line = down.length
    ? down.map(s => `<b>${esc(s.name)}</b> desde las ${fmtHora(s.since)}`).join(" · ")
    : `${n === 1 ? `<b>${esc(S[0].name)}</b> tiene internet` : `Los <b>${n}</b> lugares tienen internet`}. Último latido hace <b data-ago="${last}">${dur(now - last)}</b>.`;
  return `<section class="mast ${down.length ? "down" : "up"}" aria-live="polite"><h2>${word}</h2><p>${line}</p><div class="trace" aria-hidden="true"></div>
    <dl class="figs"><div><dt>${n === 1 ? "Lugar vigilado" : "Lugares vigilados"}</dt><dd>${n}</dd></div><div><dt>Disponibilidad 24 h</dt><dd>${disp}</dd></div>
    <div><dt>${cortes === 1 ? "Corte" : "Cortes"} en 24 h</dt><dd>${cortes}</dd></div><div><dt>Latencia media</dt><dd>${lat}</dd></div></dl></section>`;
}

/** Tabla de lugares: una fila por teléfono vigilante, con su tira de las últimas 24 horas. */
export function placesTable(data, title = "Lugares", sub = ""){
  const now = nowS();
  const rows = data.sites.map(s => {
    const down = s.status === "down", i = s.info || {}, ready = s.span >= 3600;
    const lat = (!down && i.ms != null) ? `${Math.round(i.ms)} ms` : "—";
    const bat = i.bat != null && i.bat >= 0 ? `${Math.round(i.bat)} %${i.plug === 1 ? " · enchufado" : ""}` : "—";
    return `<tr data-href="#/lugares/${encodeURIComponent(s.name)}">
      <td><div class="pl"><span class="dot ${down ? "down" : ""}"></span><div><b>${esc(s.name)}</b><small>${i.dev ? esc(i.dev) : "Teléfono"}</small></div></div></td>
      <td><span class="wifi">${i.wifi ? esc(i.wifi) : "—"}</span></td>
      <td>${strip(s, now, true)}</td>
      <td><span class="num">${ready ? s.uptime24.toFixed(2) + " %" : "—"}</span></td><td><span class="num">${lat}</span></td><td>${bat}</td>
      <td>${down ? `<b style="color:var(--down)">Sin conexión hace ${dur(now - s.since)}</b>` : `hace <span data-ago="${s.last}">${dur(now - s.last)}</span>`}</td></tr>`;
  }).join("");
  return `<section class="sect ptable"><div class="sect-h"><h3>${esc(title)}</h3><span>${sub || "Toca una fila para ver el detalle"}</span></div>
    <div class="tw"><table><thead><tr><th>Lugar</th><th>Red WiFi</th><th>Últimas 24 horas</th><th>Disp.</th><th>Latencia</th><th>Batería</th><th>Último latido</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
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
