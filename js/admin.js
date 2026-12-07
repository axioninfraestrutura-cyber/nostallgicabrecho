/* =========================================================
   Painel da adm
   ========================================================= */
(function () {
  const C = window.LOJA_CONFIG;
  const { db, u } = window.App;
  const { $, $$, esc, brl } = u;

  const MAX_FOTOS = 6;
  const LIMITE_DOC = 900000; // ~0,9 MB (limite do Firestore é 1 MB por documento)

  let iniciado = false;
  const S = {
    produtos: [],
    pedidos: null,
    aba: "pecas",
    filtroStatus: "",
    busca: "",
    filtroPedido: "novo",
    fotos: [], // [{src}]
    processando: 0,
    editId: null,
    fotosMudaram: false,
    unsubs: [],
  };

  /* ---------- sessão ---------- */
  if (db.modo === "demo") {
    $("#modo-demo").hidden = false;
    $("#senha-demo").textContent = C.demoSenhaAdmin;
    $("#campo-email").hidden = true;
    $("#l-email").required = false;
  }

  db.ouvirSessao((sessao) => {
    const permitido = sessao && (db.modo === "demo" || sessao.admin || C.adminEmails.map((e) => e.toLowerCase()).includes(String(sessao.email).toLowerCase()));
    if (sessao && !permitido) {
      $("#erro-login").textContent = "esse e-mail não tem acesso ao painel.";
      db.sair();
      return;
    }
    $("#tela-login").hidden = !!permitido;
    $("#painel").hidden = !permitido;
    if (permitido) iniciarPainel();
    else pararPainel();
  });

  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    $("#erro-login").textContent = "";
    try {
      await db.entrar($("#l-email").value.trim(), $("#l-senha").value);
    } catch (err) {
      console.warn(err);
      $("#erro-login").textContent = db.modo === "demo" ? `senha incorreta (no modo demonstração é "${C.demoSenhaAdmin}")` : "e-mail ou senha incorretos.";
    } finally {
      btn.disabled = false;
    }
  });
  $("#sair").addEventListener("click", () => db.sair());

  async function iniciarPainel() {
    if (iniciado) return;
    iniciado = true;
    montarCategorias();
    try {
      S.unsubs.push(
        await db.ouvirProdutos(
          (lista) => {
            S.produtos = lista;
            conexao(true);
            render();
          },
          (err) => erroConexao(err)
        )
      );
      let primeira = true;
      S.unsubs.push(
        await db.ouvirPedidos(
          (lista) => {
            if (!primeira) {
              const conhecidos = new Set((S.pedidos || []).map((p) => p.id));
              const novos = lista.filter((p) => !conhecidos.has(p.id));
              if (novos.length) {
                novos.forEach((p) => u.aviso(`🔔 novo pedido <b>#${u.codigo(p.id)}</b> de ${esc(p.cliente?.nome)}: ${brl(p.total)}`, "ok", 8000));
                plim();
                S.recemChegados = new Set(novos.map((p) => p.id));
              }
            }
            primeira = false;
            S.pedidos = lista;
            render();
          },
          (err) => erroConexao(err)
        )
      );
    } catch (e) {
      erroConexao(e);
    }
  }
  function pararPainel() {
    S.unsubs.forEach((f) => typeof f === "function" && f());
    S.unsubs = [];
    iniciado = false;
  }
  function conexao(ok) {
    const el = $("#ao-vivo");
    el.classList.toggle("off", !ok);
    el.textContent = ok ? "ao vivo" : "sem conexão";
  }
  function erroConexao(err) {
    console.error(err);
    conexao(false);
    if (String(err?.code || err).includes("permission")) u.aviso("sem permissão no Firebase: confira as regras e o e-mail da adm (LEIAME.md)", "erro", 9000);
  }
  function plim() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((f, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.12, ac.currentTime + i * 0.15);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.15 + 0.35);
        o.connect(g).connect(ac.destination);
        o.start(ac.currentTime + i * 0.15);
        o.stop(ac.currentTime + i * 0.15 + 0.4);
      });
    } catch (e) {}
  }

  /* ---------- render geral ---------- */
  function render() {
    renderStats();
    renderPecas();
    renderPedidos();
    const novos = (S.pedidos || []).filter((p) => p.status === "novo").length;
    const b = $("#qtd-pedidos");
    b.hidden = !novos;
    b.textContent = novos;
    document.title = (novos ? `(${novos}) ` : "") + "Painel — Nostálgica";
  }

  function renderStats() {
    const c = { disponivel: 0, reservado: 0, vendido: 0 };
    let faturado = 0;
    S.produtos.forEach((p) => {
      c[p.status] = (c[p.status] || 0) + 1;
      if (p.status === "vendido") faturado += Number(p.preco || 0);
    });
    const novos = (S.pedidos || []).filter((p) => p.status === "novo").length;
    $("#stats").innerHTML = `
      <div class="stat"><b>${c.disponivel}</b><span>no catálogo</span></div>
      <div class="stat"><b>${c.reservado}</b><span>reservadas</span></div>
      <div class="stat"><b>${c.vendido}</b><span>vendidas</span></div>
      <div class="stat destaque"><b>${brl(faturado)}</b><span>faturado (peças vendidas)</span></div>
      <div class="stat"><b>${novos}</b><span>pedidos aguardando</span></div>`;
  }

  /* ---------- peças ---------- */
  function renderPecas() {
    const q = u.normal(S.busca);
    const cont = { "": S.produtos.length, disponivel: 0, reservado: 0, vendido: 0 };
    S.produtos.forEach((p) => cont[p.status]++);
    $("#a-chips").innerHTML = [["", "todas"], ["disponivel", "disponíveis"], ["reservado", "reservadas"], ["vendido", "vendidas"]]
      .map(([v, n]) => `<button class="chip" data-status="${v}" aria-pressed="${S.filtroStatus === v}">${n} <small>${cont[v]}</small></button>`)
      .join("");
    const peso = { reservado: 0, disponivel: 1, vendido: 2 };
    const lista = S.produtos
      .filter((p) => (!S.filtroStatus || p.status === S.filtroStatus) && (!q || u.normal(p.nome + " " + p.categoria + " " + (p.marca || "")).includes(q)))
      .sort((a, b) => peso[a.status] - peso[b.status] || (b.criadoEm || 0) - (a.criadoEm || 0));
    if (!lista.length) {
      $("#lista-pecas").innerHTML = `<div class="vazio"><span class="mao">nenhuma peça aqui</span>${S.produtos.length ? "" : `<button class="btn" data-aba-ir="nova" style="margin-top:1rem">cadastrar a primeira peça</button>`}</div>`;
      return;
    }
    $("#lista-pecas").innerHTML = lista
      .map((p) => {
        const venc = p.status === "reservado" && p.reservadoEm && Date.now() - p.reservadoEm > C.reservaHoras * 3600e3;
        const extra =
          p.status === "reservado"
            ? ` · reservada ${u.tempoAtras(p.reservadoEm)}${p.pedidoId ? ` · pedido #${u.codigo(p.pedidoId)}` : ""}${venc ? ` · <b style="color:var(--alerta)">prazo vencido</b>` : ""}`
            : p.status === "vendido" && p.vendidoEm
            ? ` · vendida ${u.tempoAtras(p.vendidoEm)}`
            : "";
        return `<div class="linha-peca ${p.status}">
          <img src="${esc(p.capa || "assets/logo.svg")}" alt="" loading="lazy" />
          <div><h3>${p.destaque ? "★ " : ""}${esc(p.nome)}</h3>
            <p><span class="preco">${brl(p.preco)}</span> · ${esc(p.categoria)}${p.tamanho ? " · tam. " + esc(p.tamanho) : ""}${extra}</p></div>
          <div class="controles">
            <select class="status-sel ${p.status}" data-mudar="${esc(p.id)}" aria-label="Status de ${esc(p.nome)}">
              ${["disponivel", "reservado", "vendido"].map((s) => `<option value="${s}" ${p.status === s ? "selected" : ""}>${u.STATUS[s]}</option>`).join("")}
            </select>
            <div class="botoes-linha">
              <button class="btn-icone" data-editar="${esc(p.id)}" title="editar" aria-label="Editar">✎</button>
              <button class="btn-icone" data-excluir="${esc(p.id)}" title="excluir" aria-label="Excluir">🗑</button>
            </div>
          </div>
        </div>`;
      })
      .join("");
  }

  /* ---------- pedidos ---------- */
  function renderPedidos() {
    const lista = S.pedidos || [];
    const cont = { "": lista.length, novo: 0, pago: 0, cancelado: 0 };
    lista.forEach((p) => cont[p.status]++);
    $("#p-chips").innerHTML = [["novo", "aguardando"], ["pago", "pagos"], ["cancelado", "cancelados"], ["", "todos"]]
      .map(([v, n]) => `<button class="chip" data-fpedido="${v}" aria-pressed="${S.filtroPedido === v}">${n} <small>${cont[v]}</small></button>`)
      .join("");
    const vis = lista.filter((p) => !S.filtroPedido || p.status === S.filtroPedido);
    if (S.pedidos === null) {
      $("#lista-pedidos").innerHTML = `<div class="vazio"><span class="girando"></span></div>`;
      return;
    }
    if (!vis.length) {
      $("#lista-pedidos").innerHTML = `<div class="vazio"><span class="mao">nenhum pedido aqui</span>quando alguém finalizar pelo site, aparece na hora ✿</div>`;
      return;
    }
    const nomesStatus = { novo: "aguardando pagamento", pago: "pago · vendido", cancelado: "cancelado" };
    $("#lista-pedidos").innerHTML = vis
      .map((o) => {
        const whatsCliente = String(o.cliente?.whatsapp || "").replace(/\D/g, "");
        const num = whatsCliente.length <= 11 ? "55" + whatsCliente : whatsCliente;
        const msg = encodeURIComponent(`Oii ${o.cliente?.nome || ""}! Aqui é da ${C.nome} 🤎 Sobre seu pedido #${u.codigo(o.id)}…`);
        const recem = S.recemChegados && S.recemChegados.has(o.id);
        return `<article class="pedido ${o.status} ${recem ? "novo-chegou" : ""}">
          <div class="pedido-topo">
            <h3>#${u.codigo(o.id)}</h3>
            <span class="selo-status ${o.status}">${nomesStatus[o.status] || o.status}</span>
            <small>${new Date(o.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (${u.tempoAtras(o.criadoEm)})</small>
          </div>
          <ul>${(o.itens || []).map((i) => `<li>${esc(i.nome)}${i.tamanho ? ` (tam. ${esc(i.tamanho)})` : ""}: <b>${brl(i.preco)}</b></li>`).join("")}</ul>
          <p style="margin:0;font-family:var(--f-maquina)"><b>total: ${brl(o.total)}</b> + frete</p>
          <div class="cliente" style="margin-top:.5rem">
            <span><b>${esc(o.cliente?.nome)}</b> · ${esc(o.cliente?.whatsapp)}${o.cliente?.cidade ? " · " + esc(o.cliente.cidade) : ""}</span>
            <span>entrega: ${esc(o.entrega)}</span>
            ${o.obs ? `<span>obs: ${esc(o.obs)}</span>` : ""}
          </div>
          <div class="acoes">
            ${whatsCliente ? `<a class="btn pequeno verde" target="_blank" rel="noopener" href="https://wa.me/${num}?text=${msg}">chamar no whats</a>` : ""}
            ${o.status === "novo" ? `<button class="btn pequeno" data-confirmar="${esc(o.id)}">✓ pagou, marcar vendido</button>
              <button class="btn pequeno claro" data-cancelar="${esc(o.id)}">cancelar e liberar peças</button>` : ""}
            ${o.status !== "novo" ? `<button class="btn-texto" data-apagar-pedido="${esc(o.id)}">apagar registro</button>` : ""}
          </div>
        </article>`;
      })
      .join("");
  }

  async function confirmarPedido(id) {
    const o = S.pedidos.find((p) => p.id === id);
    if (!o) return;
    const ids = (o.itens || []).map((i) => i.id).filter((pid) => {
      const p = S.produtos.find((x) => x.id === pid);
      return p && (p.pedidoId === o.id || p.status === "reservado" && !p.pedidoId);
    });
    const faltando = (o.itens || []).length - ids.length;
    if (faltando && !confirm(`${faltando} peça(s) desse pedido não estão mais reservadas pra ele (foram liberadas, vendidas ou excluídas). Confirmar mesmo assim só com as outras?`)) return;
    try {
      await db.atualizarPedido(o, "pago", ids, "vendido");
      u.aviso(`pedido #${u.codigo(o.id)} confirmado, ${ids.length} peça(s) marcadas como vendidas 🎉`, "ok");
    } catch (e) {
      falha(e);
    }
  }
  async function cancelarPedido(id) {
    const o = S.pedidos.find((p) => p.id === id);
    if (!o || !confirm(`Cancelar o pedido #${u.codigo(o.id)} e devolver as peças pro catálogo?`)) return;
    const ids = (o.itens || []).map((i) => i.id).filter((pid) => {
      const p = S.produtos.find((x) => x.id === pid);
      return p && p.status === "reservado" && p.pedidoId === o.id;
    });
    try {
      await db.atualizarPedido(o, "cancelado", ids, "disponivel");
      u.aviso(`pedido cancelado, ${ids.length} peça(s) voltaram pro catálogo`, "ok");
    } catch (e) {
      falha(e);
    }
  }

  /* ---------- formulário de peça ---------- */
  function montarCategorias() {
    $("#p-categoria").innerHTML = C.categorias.map((c) => `<option>${esc(c)}</option>`).join("");
  }

  function lerImagem(src) {
    return new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("imagem inválida"));
      i.src = src;
    });
  }
  async function comprimir(src, maxLado, qualidade) {
    const img = await lerImagem(src);
    const esc = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * esc);
    c.height = Math.round(img.naturalHeight * esc);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", qualidade);
  }
  async function adicionarArquivos(files) {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const espaco = MAX_FOTOS - S.fotos.length - S.processando;
    if (imgs.length > espaco) u.aviso(`máximo de ${MAX_FOTOS} fotos por peça`, "erro");
    for (const f of imgs.slice(0, Math.max(0, espaco))) {
      S.processando++;
      renderPrevias();
      const url = URL.createObjectURL(f);
      try {
        S.fotos.push({ src: await comprimir(url, 1100, 0.74) });
        S.fotosMudaram = true;
      } catch (e) {
        u.aviso(`não consegui ler "${esc(f.name)}". Se for HEIC do iPhone, exporte como JPG`, "erro", 6000);
      } finally {
        URL.revokeObjectURL(url);
        S.processando--;
        renderPrevias();
      }
    }
  }
  function tamanhoFotos() {
    return S.fotos.reduce((s, f) => s + f.src.length, 0);
  }
  function renderPrevias() {
    $("#previas").innerHTML =
      S.fotos
        .map(
          (f, i) => `<div class="previa"><img src="${f.src}" alt="foto ${i + 1}" />${i === 0 ? `<span class="capa-tag">capa</span>` : ""}
          <div class="ctrl"><button type="button" data-mover="${i}" data-dir="-1" aria-label="Mover para a esquerda" ${i === 0 ? "disabled" : ""}>‹</button>
          <button type="button" data-remover="${i}" aria-label="Remover foto">✕</button>
          <button type="button" data-mover="${i}" data-dir="1" aria-label="Mover para a direita" ${i === S.fotos.length - 1 ? "disabled" : ""}>›</button></div></div>`
        )
        .join("") + Array.from({ length: S.processando }, () => `<div class="previa processando"><span class="girando"></span></div>`).join("");
    const kb = Math.round(tamanhoFotos() / 1024);
    $("#info-fotos").textContent = S.fotos.length ? `${S.fotos.length}/${MAX_FOTOS} fotos · ${kb} KB` : "";
  }

  function numero(v) {
    const s = String(v || "").trim().replace(/[^\d,.]/g, "");
    if (!s) return null;
    const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
    return isFinite(n) ? Math.round(n * 100) / 100 : null;
  }

  async function encaixarNoLimite(fotos) {
    let lista = fotos.slice();
    const total = () => lista.reduce((s, f) => s + f.length, 0);
    const passos = [[1000, 0.66], [900, 0.6], [800, 0.55], [700, 0.5]];
    for (const [lado, q] of passos) {
      if (total() <= LIMITE_DOC) break;
      lista = await Promise.all(lista.map((f) => comprimir(f, lado, q)));
    }
    if (total() > LIMITE_DOC) throw new Error("fotos grandes demais, tente menos fotos");
    return lista;
  }

  async function salvar(e) {
    e.preventDefault();
    if (S.processando) return u.aviso("espera as fotos terminarem de carregar ✿");
    const fd = new FormData(e.target);
    const nome = String(fd.get("nome") || "").trim();
    const preco = numero(fd.get("preco"));
    if (!nome) return u.aviso("dá um nome pra peça 🤎", "erro"), $("#p-nome").focus();
    if (preco === null || preco <= 0) return u.aviso("coloca um preço válido", "erro"), $("#p-preco").focus();
    if (!S.fotos.length) return u.aviso("adiciona pelo menos uma foto", "erro");

    const btn = $("#btn-salvar");
    btn.disabled = true;
    btn.innerHTML = `<span class="girando"></span> salvando…`;
    try {
      let fotos = null;
      let capa;
      if (S.fotosMudaram || !S.editId) {
        fotos = await encaixarNoLimite(S.fotos.map((f) => f.src));
        capa = await comprimir(fotos[0], 520, 0.7);
      }
      const antigo = numero(fd.get("precoAntigo"));
      const dados = {
        nome: nome.slice(0, 80),
        categoria: String(fd.get("categoria") || C.categorias[0]),
        tamanho: String(fd.get("tamanho") || "").trim().slice(0, 12),
        preco,
        precoAntigo: antigo && antigo > preco ? antigo : null,
        marca: String(fd.get("marca") || "").trim(),
        estado: String(fd.get("estado") || ""),
        medidas: String(fd.get("medidas") || "").trim(),
        descricao: String(fd.get("descricao") || "").trim(),
        destaque: !!fd.get("destaque"),
      };
      if (fotos) {
        dados.capa = capa;
        dados.nFotos = fotos.length;
      }
      if (S.editId) {
        dados.id = S.editId;
        dados.atualizadoEm = Date.now();
      } else {
        dados.status = "disponivel";
        dados.criadoEm = Date.now();
      }
      await db.salvarProduto(dados, fotos);
      u.aviso(S.editId ? "peça atualizada ✿" : "peça publicada! já está no ar no catálogo ✨", "ok");
      limparForm();
      if (dados.id) irAba("pecas");
    } catch (err) {
      falha(err);
    } finally {
      btn.disabled = false;
      btn.textContent = S.editId ? "salvar alterações" : "publicar peça";
    }
  }

  function limparForm() {
    $("#form-peca").reset();
    S.fotos = [];
    S.editId = null;
    S.fotosMudaram = false;
    $("#titulo-form").textContent = "nova peça";
    $("#btn-salvar").textContent = "publicar peça";
    $("#btn-cancelar-edicao").hidden = true;
    $("#aba-nova").textContent = "+ nova peça";
    renderPrevias();
  }

  async function editar(id) {
    const p = S.produtos.find((x) => x.id === id);
    if (!p) return;
    limparForm();
    S.editId = id;
    const f = $("#form-peca");
    f.nome.value = p.nome || "";
    if (![...f.categoria.options].some((o) => o.value === p.categoria)) f.categoria.insertAdjacentHTML("beforeend", `<option>${esc(p.categoria)}</option>`);
    f.categoria.value = p.categoria;
    f.tamanho.value = p.tamanho || "";
    f.preco.value = String(p.preco).replace(".", ",");
    f.precoAntigo.value = p.precoAntigo ? String(p.precoAntigo).replace(".", ",") : "";
    f.marca.value = p.marca || "";
    f.estado.value = p.estado || "Ótimo estado";
    f.medidas.value = p.medidas || "";
    f.descricao.value = p.descricao || "";
    f.destaque.checked = !!p.destaque;
    $("#titulo-form").textContent = "editando peça";
    $("#btn-salvar").textContent = "salvar alterações";
    $("#btn-cancelar-edicao").hidden = false;
    $("#aba-nova").textContent = "✎ editando";
    irAba("nova");
    S.processando = 1;
    renderPrevias();
    try {
      const fotos = await db.buscarFotos(id);
      S.fotos = (fotos.length ? fotos : [p.capa].filter(Boolean)).map((src) => ({ src }));
    } catch (e) {
      falha(e);
    } finally {
      S.processando = 0;
      renderPrevias();
    }
  }

  async function excluir(id) {
    const p = S.produtos.find((x) => x.id === id);
    if (!p || !confirm(`Excluir "${p.nome}" de vez? (se ela foi vendida, prefira marcar como vendida)`)) return;
    try {
      await db.excluirProduto(id);
      u.aviso("peça excluída", "ok");
    } catch (e) {
      falha(e);
    }
  }

  async function mudarStatus(id, status, el) {
    const p = S.produtos.find((x) => x.id === id);
    if (!p || p.status === status) return;
    try {
      await db.mudarStatus(id, status);
      u.aviso(`"${esc(p.nome)}" agora está ${u.STATUS[status]}`, "ok", 2500);
    } catch (e) {
      el.value = p.status;
      falha(e);
    }
  }

  function falha(e) {
    console.error(e);
    u.aviso("algo deu errado: " + esc(e.message || e), "erro", 7000);
  }

  /* ---------- abas e eventos ---------- */
  function irAba(aba) {
    S.aba = aba;
    $$("[data-aba]").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === aba));
    $$("[data-painel]").forEach((s) => (s.hidden = s.dataset.painel !== aba));
    if (aba === "pedidos") setTimeout(() => (S.recemChegados = null), 3500);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, a");
    if (!t) return;
    const d = t.dataset;
    if (d.aba) return irAba(d.aba);
    if (d.abaIr) return irAba(d.abaIr);
    if (d.status !== undefined) {
      S.filtroStatus = d.status;
      return renderPecas();
    }
    if (d.fpedido !== undefined) {
      S.filtroPedido = d.fpedido;
      return renderPedidos();
    }
    if (d.editar) return editar(d.editar);
    if (d.excluir) return excluir(d.excluir);
    if (d.confirmar) return confirmarPedido(d.confirmar);
    if (d.cancelar) return cancelarPedido(d.cancelar);
    if (d.apagarPedido) {
      if (confirm("Apagar esse registro de pedido?")) db.excluirPedido(d.apagarPedido).catch(falha);
      return;
    }
    if (d.remover !== undefined) {
      S.fotos.splice(Number(d.remover), 1);
      S.fotosMudaram = true;
      return renderPrevias();
    }
    if (d.mover !== undefined) {
      const i = Number(d.mover);
      const j = i + Number(d.dir);
      if (j < 0 || j >= S.fotos.length) return;
      [S.fotos[i], S.fotos[j]] = [S.fotos[j], S.fotos[i]];
      S.fotosMudaram = true;
      return renderPrevias();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.dataset.mudar) mudarStatus(e.target.dataset.mudar, e.target.value, e.target);
  });
  $("#a-busca").addEventListener("input", (e) => {
    S.busca = e.target.value;
    renderPecas();
  });
  $("#form-peca").addEventListener("submit", salvar);
  $("#btn-cancelar-edicao").addEventListener("click", () => {
    limparForm();
    irAba("pecas");
  });
  $("#input-fotos").addEventListener("change", (e) => {
    adicionarArquivos(e.target.files);
    e.target.value = "";
  });
  const zona = $("#soltar");
  ["dragenter", "dragover"].forEach((ev) =>
    zona.addEventListener(ev, (e) => {
      e.preventDefault();
      zona.classList.add("arrastando");
    })
  );
  ["dragleave", "drop"].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove("arrastando")));
  zona.addEventListener("drop", (e) => {
    e.preventDefault();
    adicionarArquivos(e.dataTransfer.files);
  });
  // colar foto (Ctrl+V) na aba nova peça
  document.addEventListener("paste", (e) => {
    if (S.aba !== "nova") return;
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) adicionarArquivos(files);
  });
  // atualiza "há X min" de tempos em tempos
  setInterval(() => iniciado && render(), 60000);
  window.addEventListener("online", () => conexao(true));
  window.addEventListener("offline", () => conexao(false));
})();
