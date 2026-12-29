// Vista «Panel»: resumen general, tarjetas por lugar y últimos cortes.
import {summary, placesTable, allOutages, outageTable} from "../ui.js";

export default {
  id: "dashboard", group: "Monitoreo", label: "Panel", icon: "dashboard", live: true, needs: true,
  head: () => ({hide: true, title: "Panel"}),
  render({data}){
    if (!data.sites.length) return `<section class="card"><h3>Todavía no hay ningún lugar</h3>
      <p class="lead">El oyente funciona, pero aún no recibe latidos de ningún teléfono. Conecta el primero para empezar a vigilar tu internet.</p>
      <a class="btn primary" href="#/dispositivos">Conectar un teléfono</a></section>`;
    const outs = allOutages(data).slice(0, 5);
    return summary(data)
      + placesTable(data)
      + `<section class="sect"><div class="sect-h"><h3>Últimos cortes</h3>${outs.length ? `<a href="#/cortes">Ver todos</a>` : ""}</div>${outageTable(data, outs, true)}</section>`;
  },
};
