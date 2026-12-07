/* utilidades compartilhadas entre loja e painel */
(function () {
  const U = {};
  U.$ = (s, el = document) => el.querySelector(s);
  U.$$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  U.esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  U.brl = (v) => fmt.format(Number(v) || 0);
  U.codigo = (id) => String(id || "").slice(-6).toUpperCase();
  U.hash = (s) => {
    let h = 0;
    for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
    return Math.abs(h);
  };
  U.tempoAtras = (ms) => {
    if (!ms) return "";
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return "agora";
    if (m < 60) return `há ${m} min`;
    const h = Math.round(m / 60);
    if (h < 48) return `há ${h}h`;
    return `há ${Math.round(h / 24)} dias`;
  };
  U.normal = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  U.aviso = (msg, tipo = "", ms = 4200) => {
    const box = document.getElementById("avisos");
    if (!box) return alert(msg);
    const el = document.createElement("div");
    el.className = "aviso " + tipo;
    el.innerHTML = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.style.transition = "opacity .3s";
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 300);
    }, ms);
  };
  U.STATUS = { disponivel: "disponível", reservado: "reservada", vendido: "vendida" };
  window.App = window.App || {};
  window.App.u = U;
})();
