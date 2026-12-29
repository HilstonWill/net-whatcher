// Vista «Ajustes»: apariencia, cuenta, servidor y acerca de.
import {$, cfg, store, theme, copy, esc, clearAuth, bus} from "../core.js";

const fmtExp = e => new Date(e * 1000).toLocaleString("es", {day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"});

export default {
  id: "ajustes", group: "Administración", label: "Ajustes", icon: "ajustes", live: false, needs: false,
  head: () => ({title: "Ajustes", sub: "Apariencia, cuenta y datos del servidor."}),
  render(){
    const t = theme.get(), d = store.data;
    const seg = (v, l) => `<button type="button" class="${t === v ? "on" : ""}" data-theme="${v}">${l}</button>`;
    return `<section class="card"><h3>Apariencia</h3><p class="lead">Elige el tema del panel. «Automático» sigue el de tu dispositivo.</p>
        <div class="seg" role="group" aria-label="Tema">${seg("auto", "Automático")}${seg("light", "Claro")}${seg("dark", "Oscuro")}</div></section>
      <section class="card"><h3>Cuenta</h3>
        <dl class="kv" style="margin:14px 0 0"><dt>Acceso</dt><dd>${cfg.ses ? "Administrador (usuario y contraseña)" : "Enlace del bot de Telegram"}</dd>
        ${cfg.ses ? `<dt>La sesión vence</dt><dd>${fmtExp(cfg.exp)}</dd>` : ""}</dl>
        <div class="btns"><button type="button" class="danger" data-act="logout">Cerrar sesión</button></div></section>
      <section class="card"><h3>Servidor</h3>
        <dl class="kv" style="margin:14px 0 0"><dt>Dirección del oyente</dt><dd><code>${esc(cfg.api)}</code></dd>
        <dt>Versión</dt><dd>${d ? esc(d.ver || "—") : "—"}</dd>
        <dt>Margen de silencio</dt><dd>${d ? d.grace + " s" : "—"}</dd></dl>
        <div class="btns"><button type="button" data-act="copyapi">Copiar dirección</button></div></section>
      <section class="card"><h3>Acerca de NetWatch</h3><p class="lead" style="margin:0">Monitor de caídas de internet con latidos: un teléfono en cada lugar, un oyente propio y avisos por Telegram.</p></section>`;
  },
  mount(root, ctx){
    root.onclick = async ev => {
      const th = ev.target.closest("[data-theme]");
      if (th){ theme.set(th.dataset.theme); ctx.rerender(); return; }
      const b = ev.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "logout"){ clearAuth(); localStorage.removeItem("nw_lugar"); store.data = null; bus.dispatchEvent(new CustomEvent("auth", {detail: {manual: true}})); }
      else if (b.dataset.act === "copyapi"){ const ok = await copy(cfg.api); b.textContent = ok ? "¡Copiada!" : "No se pudo copiar"; setTimeout(() => { b.textContent = "Copiar dirección"; }, 1800); }
    };
  },
};
