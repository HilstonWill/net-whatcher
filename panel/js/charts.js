// Gráficos reutilizables: tira de 24 horas y línea de latencia.
import {$$, esc, fmtHora, showTip, hideTip} from "./core.js";

export function strip(s, now, small = false){
  const B = 96, span = 86400, w = span / B, t0 = now - span, outs = s.hist.map(h => [h[0], h[1]]);
  if (s.status === "down") outs.push([s.since, now]);
  let out = "";
  for (let i = 0; i < B; i++){
    const a = t0 + i * w, b = a + w; let c = "up", t = "En línea";
    if (b < s.first){ c = "none"; t = "Sin datos"; }
    else if (outs.some(o => o[0] < b && o[1] > a)){ c = "down"; t = "Sin internet"; }
    out += `<i class="${c}" data-tip="${esc(fmtHora(a))} – ${esc(fmtHora(b))}<br>${t}"></i>`;
  }
  return `<div class="strip${small ? " sm" : ""}" role="img" aria-label="Línea de tiempo de 24 horas: verde en línea, rojo sin internet">${out}</div>`;
}

const W = 840, H = 210, L = 38, R = 8, T = 10, B = 26;
const niceMax = v => { const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p; return 10 * p; };

function geom(pts){
  const x0 = pts[0][0], x1 = pts[pts.length - 1][0], ymax = niceMax(Math.max(...pts.map(p => p[1]), 20) * 1.1);
  return {x0, x1, ymax, X: t => L + (t - x0) / Math.max(1, x1 - x0) * (W - L - R), Y: v => T + (1 - v / ymax) * (H - T - B)};
}

export function chart(s, idx){
  const pts = s.lat; if (pts.length < 2) return `<div class="empty">Aún no hay suficientes mediciones de latencia.</div>`;
  const {x0, x1, ymax, X, Y} = geom(pts);
  let d = "", prev = null;
  for (const p of pts){ d += (prev === null || p[0] - prev > 150 ? "M" : "L") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); prev = p[0]; }
  let g = "";
  for (let i = 0; i <= 3; i++){ const v = ymax * i / 3, y = Y(v); g += `<line class="gl" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${L-8}" y="${y+4}" text-anchor="end">${Math.round(v)}</text>`; }
  g += `<text x="${L}" y="${H-6}">${fmtHora(x0)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${fmtHora(x1)}</text>`;
  return `<div class="chart" data-i="${idx}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Latencia en milisegundos de las últimas horas"><g>${g}</g><path class="ln" d="${d}"/><g class="hv" style="display:none"><line class="cur" y1="${T}" y2="${H-B}"/><circle class="pt" r="4.5"/></g><rect x="${L}" y="${T}" width="${W-L-R}" height="${H-T-B}" fill="transparent"/></svg></div>`;
}

/** Conecta tooltips de tira y cursor del gráfico dentro de `root`. `sites` es la lista usada al renderizar. */
export function wire(root, sites){
  root.querySelectorAll(".chart").forEach(el => {
    const s = sites[+el.dataset.i], svg = el.querySelector("svg"); if (!s || !svg) return;
    const pts = s.lat, {X, Y} = geom(pts), hv = svg.querySelector(".hv");
    svg.addEventListener("pointermove", ev => {
      const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      let best = pts[0]; for (const p of pts) if (Math.abs(X(p[0]) - px) < Math.abs(X(best[0]) - px)) best = p;
      hv.style.display = ""; const ln = hv.querySelector("line"); ln.setAttribute("x1", X(best[0])); ln.setAttribute("x2", X(best[0]));
      const c = hv.querySelector("circle"); c.setAttribute("cx", X(best[0])); c.setAttribute("cy", Y(best[1]));
      showTip(ev.clientX, ev.clientY, `<b>${best[1]} ms</b><br>${fmtHora(best[0])}`);
    });
    svg.addEventListener("pointerleave", () => { hv.style.display = "none"; hideTip(); });
  });
  $$("[data-tip]", root).forEach(el => {
    el.addEventListener("pointermove", ev => showTip(ev.clientX, ev.clientY, el.dataset.tip));
    el.addEventListener("pointerleave", hideTip);
  });
}
