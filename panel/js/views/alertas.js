// Vista «Alertas»: canal de Telegram, prueba y cuándo se envían avisos.
import {$, store, sendTest, dur} from "../core.js";

export default {
  id: "alertas", group: "Administración", label: "Alertas", icon: "alertas", live: false, needs: false,
  head: () => ({title: "Alertas", sub: "Cómo y cuándo te avisamos cuando se cae el internet."}),
  render(){
    const d = store.data, tg = d ? d.tg : null, grace = d ? d.grace : 90;
    const estado = tg === null ? "" : `<span class="tag ${tg ? "ok" : "warn"}">${tg ? "Conectado" : "Sin configurar"}</span>`;
    return `<section class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Telegram</h3>${estado}</div>
        <p class="lead" style="margin-top:6px">Los avisos llegan al chat que configuraste en el oyente. Envía un mensaje de prueba para comprobarlo.</p>
        <button type="button" data-act="test">Enviar aviso de prueba</button><div class="res" id="tres" role="status"></div></section>
      <div class="grid2">
      <section class="card"><h3>Cuándo recibes un aviso</h3><ul class="list" style="margin-top:12px">
        <li><b>Corte detectado:</b> en unos 45 a 75 segundos, con la causa probable y qué hacer. El teléfono lo avisa por datos móviles.</li>
        <li><b>Silencio del teléfono:</b> si dejan de llegar latidos durante ${dur(grace)}, avisamos aunque el teléfono no pueda hablar.</li>
        <li><b>Recuperación:</b> cuando vuelve la conexión, con la duración total del corte.</li></ul></section>
      <section class="card"><h3>Comandos del bot</h3><ul class="list" style="margin-top:12px">
        <li><code>/estado</code> resume el estado de todos los lugares.</li>
        <li><code>/panel</code> te da un botón para abrir este panel.</li>
        <li><code>/ayuda</code> lista los comandos.</li></ul>
        <p class="note">El bot solo responde a tu chat; ignora a cualquier otra persona.</p></section></div>`;
  },
  mount(root){
    root.onclick = async ev => {
      const b = ev.target.closest("[data-act=test]"); if (!b) return;
      const r = $("#tres", root); r.className = "res"; r.textContent = "Enviando… si el oyente estaba dormido puede tardar hasta un minuto."; b.disabled = true;
      const x = await sendTest(); r.className = "res " + (x.ok ? "ok" : "bad"); r.textContent = x.msg; b.disabled = false;
    };
  },
};
