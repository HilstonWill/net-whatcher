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
    return `<div class="figs" style="margin:0 0 22px">
        <div><dd>${rows.length}</dd><dt>${rows.length === 1 ? "Corte registrado" : "Cortes registrados"}</dt></div>
        <div><dd>${done.length ? dur(tot) : "—"}</dd><dt>Tiempo total sin internet</dt></div>
        <div><dd>${done.length ? dur(peor) : "—"}</dd><dt>Corte más largo</dt></div></div>
      <section class="card"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h3 style="margin:0">Historial</h3>
        <select id="f-lugar" aria-label="Filtrar por lugar" style="width:auto;min-width:200px">${opts}</select></div>
        ${outageTable(data, rows, true)}</section>`;
  },
  mount(root, ctx){ const s = root.querySelector("#f-lugar"); if (s) s.onchange = () => { filtro = s.value; ctx.rerender(); }; },
};
