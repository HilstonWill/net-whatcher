// Vista «Cortes»: historial de todos los lugares con filtro y resumen.
import {esc, dur} from "../core.js";
import {allOutages, outageTable} from "../ui.js";

let filtro = "";

export default {
  id: "cortes", group: "Monitoreo", label: "Cortes", icon: "cortes", live: false, needs: true,
  head: () => ({title: "Cortes", sub: "Todos los cortes de internet que se han detectado."}),
  render({data}){
    const all = allOutages(data), rows = filtro ? all.filter(r => r.lugar === filtro) : all;
    const done = rows.filter(r => r.fin), tot = done.reduce((a, r) => a + (r.fin - r.ini), 0);
    const peor = done.reduce((m, r) => Math.max(m, r.fin - r.ini), 0);
    const opts = [`<option value="">Todos los lugares</option>`, ...data.sites.map(s => `<option ${s.name === filtro ? "selected" : ""} value="${esc(s.name)}">${esc(s.name)}</option>`)].join("");
    return `<div class="hs" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:20px">
        <div class="tile" style="flex:1 1 150px;background:var(--surface);border:1px solid var(--line)"><b>${rows.length}</b><span>${rows.length === 1 ? "Corte registrado" : "Cortes registrados"}</span></div>
        <div class="tile" style="flex:1 1 150px;background:var(--surface);border:1px solid var(--line)"><b>${done.length ? dur(tot) : "—"}</b><span>Tiempo total sin internet</span></div>
        <div class="tile" style="flex:1 1 150px;background:var(--surface);border:1px solid var(--line)"><b>${done.length ? dur(peor) : "—"}</b><span>Corte más largo</span></div></div>
      <section class="card"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h3 style="margin:0">Historial</h3>
        <select id="f-lugar" aria-label="Filtrar por lugar" style="width:auto;min-width:200px">${opts}</select></div>
        ${outageTable(data, rows, true)}</section>`;
  },
  mount(root, ctx){ const s = root.querySelector("#f-lugar"); if (s) s.onchange = () => { filtro = s.value; ctx.rerender(); }; },
};
