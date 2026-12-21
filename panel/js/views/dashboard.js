// Vista «Panel»: resumen general, tarjetas por lugar y últimos cortes.
import {summary, placeCard, allOutages, outageTable} from "../ui.js";

export default {
  id: "dashboard", label: "Panel", icon: "dashboard", live: true, needs: true,
  head: () => ({title: "Panel", sub: "El estado de todos tus lugares, en tiempo real."}),
  render({data}){
    if (!data.sites.length) return `<section class="card"><h3>Todavía no hay ningún lugar</h3>
      <p class="lead">El oyente funciona, pero aún no recibe latidos de ningún teléfono. Conecta el primero para empezar a vigilar tu internet.</p>
      <a class="btn primary" href="#/dispositivos">Conectar un teléfono</a></section>`;
    const outs = allOutages(data).slice(0, 5);
    return summary(data)
      + `<div class="places">${data.sites.map(placeCard).join("")}</div>`
      + `<section class="card"><h3>Últimos cortes</h3><p class="lead">Los cinco más recientes de todos tus lugares.</p>${outageTable(data, outs, true)}
         ${outs.length ? `<div class="btns"><a class="btn" href="#/cortes">Ver todos los cortes</a></div>` : ""}</section>`;
  },
};
