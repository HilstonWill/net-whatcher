// Vista «Lugares»: lista de lugares y, con un nombre en la ruta, el detalle completo de uno.
import {esc, fmtHora, dur, nowS} from "../core.js";
import {strip, chart} from "../charts.js";
import {placeCard, outageTable, causeTitle} from "../ui.js";

function detail(data, s, idx){
  const now = nowS(), down = s.status === "down", info = s.info || {}, c = data.causas[s.cause] || data.causas.SILENCIO;
  const ready = s.span >= 3600;
  const bat = info.bat != null && info.bat >= 0 ? `${Math.round(info.bat)} %` : "—";
  const batNote = info.plug === 0 ? "Teléfono con batería" : info.plug === 1 ? "Teléfono enchufado" : "Batería del teléfono";
  const lat = (!down && info.ms != null) ? `${Math.round(info.ms)} ms` : "—";
  const head = down
    ? `<h2>Sin internet desde las ${fmtHora(s.since)}.</h2><p class="sub">Lleva <b>${dur(now - s.since)}</b> sin conexión. Último latido a las ${fmtHora(s.last)}.</p>`
    : `<h2>Tiene internet.</h2><p class="sub">Último latido hace <b data-ago="${s.last}">${dur(now - s.last)}</b>${info.ms != null ? ` · ${Math.round(info.ms)} ms de latencia` : ""}${info.wifi ? ` · red WiFi <b>${esc(info.wifi)}</b>` : ""}.</p>`;
  const cause = down ? `<div class="cause"><h3>${esc(c.t)}</h3><p>${esc(c.d)}</p><ol>${c.p.map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>` : "";
  const rows = [];
  if (down) rows.push({ini: s.since, fin: null, causa: s.cause || "SILENCIO"});
  for (const h of s.hist.slice(0, 20)) rows.push({ini: h[0], fin: h[1], causa: h[2]});
  return `<section class="place ${down ? "down" : "live"}" aria-label="${esc(s.name)}">
    <div class="head"><div class="name"><span class="dot"></span><strong>${esc(s.name)}</strong><span class="pill">${down ? "Sin internet" : "En línea"}</span></div>${head}</div>
    ${cause}
    <div class="sec"><h4>Últimas 24 horas</h4>${strip(s, now)}<div class="axis"><span>hace 24 h</span><span>hace 12 h</span><span>ahora</span></div></div>
    <div class="facts">
      <div class="tile"><b>${ready ? s.uptime24.toFixed(2) + " %" : "—"}</b><span>${ready ? "Disponibilidad 24 h" : "Disponibilidad (calculando)"}</span></div>
      <div class="tile"><b>${ready ? s.uptime7.toFixed(2) + " %" : "—"}</b><span>Disponibilidad 7 días</span></div>
      <div class="tile"><b>${s.outages24}</b><span>${s.outages24 === 1 ? "Corte" : "Cortes"} en 24 h</span></div>
      <div class="tile"><b>${lat}</b><span>Latencia actual</span></div>
      <div class="tile"><b>${bat}</b><span>${batNote}</span></div>
    </div>
    <div class="sec"><h4>Latencia reciente (ms)</h4>${chart(s, idx)}</div>
    <div class="sec"><h4>Historial de cortes</h4>${outageTable(data, rows, false)}</div>
    <div class="foot"></div></section>`;
}

export default {
  id: "lugares", label: "Lugares", icon: "lugares", live: true, needs: true,
  head({arg}){ return arg ? {crumb: {href: "#/lugares", text: "← Todos los lugares"}, title: arg, sub: "Detalle de este lugar."} : {title: "Lugares", sub: "Cada teléfono vigilante aparece como un lugar."}; },
  render({data, arg}){
    if (!arg) return data.sites.length ? `<div class="places">${data.sites.map(placeCard).join("")}</div>`
      : `<section class="card"><p class="lead" style="margin:0">Aún no hay lugares. <a href="#/dispositivos">Conecta un teléfono</a> y aparecerá aquí.</p></section>`;
    const i = data.sites.findIndex(s => s.name === arg);
    return i < 0 ? `<section class="card"><p class="lead" style="margin:0">No existe un lugar llamado «${esc(arg)}». <a href="#/lugares">Ver todos</a></p></section>` : detail(data, data.sites[i], i);
  },
};
