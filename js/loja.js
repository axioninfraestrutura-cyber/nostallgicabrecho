/* =========================================================
   Loja pública
   ========================================================= */
(function () {
  const C = window.LOJA_CONFIG;
  const { db, u } = window.App;
  const { $, $$, esc, brl } = u;

  const S = {
    produtos: [],
    mapa: new Map(),
    carregou: false,
    sacola: lerSacola(),
    filtro: { busca: "", cat: "", tam: "", ordem: "novas", vendidas: false },
    passo: "lista", // lista | dados | ok
    reservando: new Set(),
    ultimoPedido: null,
    modalId: null,
    fotosCache: new Map(),
    fotoIdx: 0,
  };

  /* ---------- textos fixos ---------- */
  function montarTextos() {
    $("#usuario").textContent = C.usuario;
    $("#slogan").textContent = `${C.nome} — ${C.slogan}`;
    $("#bio").innerHTML =
      C.bio.map((b, i) => `<li>${i === 1 ? `<em>${esc(b)}</em> 🤎` : esc(b)}</li>`).join("") +
      `<li>desde ${esc(C.desde)} · ${esc(C.cidade)} pra todo o Brasil</li>`;
    $("#link-insta").href = C.instagram;
    $("#link-insta-info").href = C.instagram;
    $("#link-whats-info").href = `https://wa.me/${C.whatsapp}`;
    $("#horas-reserva").textContent = C.reservaHoras;
    $("#lista-entregas").innerHTML = C.entregas.map((e) => `<li><b>${esc(e.nome)}</b>: ${esc(e.detalhe)}</li>`).join("");
    $("#rodape-txt").innerHTML = `@${esc(C.usuario)} · desde ${esc(C.desde)} · <a href="${esc(C.instagram)}" target="_blank" rel="noopener">instagram</a>`;
    const frases = ["peças únicas", "quando vende, some do catálogo", "atemporal, retrô e nostálgico", "upcycling, indie & art", `${C.cidade} → todo o Brasil`, "catálogo ao vivo"];
    $("#marquee").innerHTML = [...frases, ...frases, ...frases, ...frases].map((f) => `<span>${esc(f)}</span>`).join("");
  }

  /* ---------- sacola (localStorage) ---------- */
  function lerSacola() {
    try {
      return JSON.parse(localStorage.getItem("nb_sacola") || "[]");
    } catch (e) {
      return [];
    }
  }
  function salvarSacola() {
    try {
      localStorage.setItem("nb_sacola", JSON.stringify(S.sacola));
    } catch (e) {}
    $("#qtd-sacola").textContent = S.sacola.length;
  }
  function addSacola(id) {
    const p = S.mapa.get(id);
    if (!p || p.status !== "disponivel") return;
    if (!S.sacola.includes(id)) S.sacola.push(id);
    salvarSacola();
    const b = $("#abrir-sacola");
    b.classList.remove("pulou");
    void b.offsetWidth;
    b.classList.add("pulou");
    u.aviso(`<b>${esc(p.nome)}</b> foi pra sacolinha ✿`, "ok", 2500);
    renderTudo();
  }
  function tirarSacola(id) {
    S.sacola = S.sacola.filter((x) => x !== id);
    salvarSacola();
    renderTudo();
  }

  /* ---------- dados em tempo real ---------- */
  function aoReceber(lista) {
    const antes = S.mapa;
    const novoMapa = new Map(lista.map((p) => [p.id, p]));
    const avisar = S.carregou && !S.silencio;
    S.silencio = false;

    if (avisar) {
      // peças vendidas/excluídas saem da consulta (a loja não baixa vendidas)
      for (const [id, ant] of antes) {
        if (novoMapa.has(id) || S.reservando.has(id) || ant.status === "vendido") continue;
        if (S.sacola.includes(id)) u.aviso(`ah não! <b>${esc(ant.nome)}</b>, que estava na sua sacolinha, acabou de ser vendida 💔`, "erro", 6500);
        else if (S.modalId === id) u.aviso(`essa peça acabou de ser vendida 💔`, "erro");
        const card = $(`.card[data-id="${CSS.escape(id)}"]`);
        if (card) card.classList.add("some");
      }
    }
    if (avisar) {
      for (const p of lista) {
        const ant = antes.get(p.id);
        if (!ant && p.status === "disponivel") u.aviso(`peça nova no catálogo: <b>${esc(p.nome)}</b> ✨`, "", 5000);
        if (ant && ant.status === "disponivel" && p.status !== "disponivel" && !S.reservando.has(p.id)) {
          if (S.sacola.includes(p.id))
            u.aviso(`ah não! <b>${esc(p.nome)}</b>, que estava na sua sacolinha, acabou de ser ${u.STATUS[p.status]} por outra pessoa 💔`, "erro", 6500);
          else if (S.modalId === p.id) u.aviso(`essa peça acabou de ser ${u.STATUS[p.status]} 💔`, "erro");
          const card = $(`.card[data-id="${CSS.escape(p.id)}"]`);
          if (card) card.classList.add("some");
        }
        if (ant && ant.status !== "disponivel" && p.status === "disponivel") {
          if (S.filtro.vendidas || ant.status === "reservado") u.aviso(`<b>${esc(p.nome)}</b> voltou pro catálogo!`, "", 4000);
        }
      }
    }
    S.mapa = novoMapa;
    S.produtos = lista;
    // remove da sacola peças que foram excluídas
    const antesQtd = S.sacola.length;
    S.sacola = S.sacola.filter((id) => novoMapa.has(id));
    if (S.sacola.length !== antesQtd) salvarSacola();

    const primeira = !S.carregou;
    S.carregou = true;
    setTimeout(renderTudo, primeira ? 0 : 650); // deixa a animação "sumir" aparecer
    if (primeira) abrirPeloHash();
  }

  function renderTudo() {
    renderContador();
    renderChips();
    renderGrade();
    renderSacola();
    if (S.modalId) renderModal();
  }

  function renderContador() {
    $("#cont-disp").textContent = S.produtos.filter((p) => p.status === "disponivel").length;
    $("#qtd-sacola").textContent = S.sacola.length;
  }

  /* ---------- filtros ---------- */
  function visiveis() {
    return S.produtos.filter((p) => S.filtro.vendidas || p.status !== "vendido");
  }
  function renderChips() {
    const base = visiveis();
    const cont = {};
    base.forEach((p) => (cont[p.categoria] = (cont[p.categoria] || 0) + 1));
    const cats = [...new Set([...C.categorias, ...Object.keys(cont)])].filter((c) => cont[c]);
    if (S.filtro.cat && !cont[S.filtro.cat]) S.filtro.cat = "";
    $("#chips").innerHTML =
      `<button class="chip" data-cat="" aria-pressed="${!S.filtro.cat}">tudo <small>${base.length}</small></button>` +
      cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${S.filtro.cat === c}">${esc(c.toLowerCase())} <small>${cont[c]}</small></button>`).join("");

    const tams = [...new Set(base.map((p) => p.tamanho).filter(Boolean))].sort((a, b) => {
      const ordem = ["PP", "P", "M", "G", "GG", "XG", "U"];
      const na = parseFloat(a), nb = parseFloat(b);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      if (!isNaN(na)) return 1;
      if (!isNaN(nb)) return -1;
      return ordem.indexOf(a.toUpperCase()) - ordem.indexOf(b.toUpperCase());
    });
    const sel = $("#f-tamanho");
    const atual = S.filtro.tam;
    sel.innerHTML = `<option value="">todos os tamanhos</option>` + tams.map((t) => `<option value="${esc(t)}">tam. ${esc(t)}</option>`).join("");
    sel.value = tams.includes(atual) ? atual : "";
    S.filtro.tam = sel.value;
  }

  function filtrados() {
    const f = S.filtro;
    const q = u.normal(f.busca);
    let lista = visiveis().filter(
      (p) =>
        (!f.cat || p.categoria === f.cat) &&
        (!f.tam || p.tamanho === f.tam) &&
        (!q || u.normal([p.nome, p.descricao, p.marca, p.categoria, p.tamanho].join(" ")).includes(q))
    );
    const peso = (p) => (p.status === "disponivel" ? 0 : p.status === "reservado" ? 1 : 2);
    lista = lista.slice().sort((a, b) => {
      const d = peso(a) - peso(b);
      if (d) return d;
      if (f.ordem === "menor") return a.preco - b.preco;
      if (f.ordem === "maior") return b.preco - a.preco;
      return 0; // já vem ordenado por destaque/novidade
    });
    return lista;
  }

  /* ---------- grade ---------- */
  function cardHTML(p) {
    const giro = ((u.hash(p.id) % 25) - 12) / 10;
    const naSacola = S.sacola.includes(p.id);
    const disp = p.status === "disponivel";
    return `<article class="card ${p.status}" data-id="${esc(p.id)}" style="--giro:${giro}deg">
      ${p.destaque && disp ? `<span class="destaque-fita">queridinha</span>` : ""}
      <button class="card-foto" data-abrir="${esc(p.id)}" aria-label="Ver ${esc(p.nome)}">
        <img src="${esc(p.capa || "assets/logo.svg")}" alt="" loading="lazy" />
        ${disp ? "" : `<span class="carimbo"><span>${u.STATUS[p.status]}</span></span>`}
      </button>
      <h3>${esc(p.nome)}</h3>
      <p class="meta">${[p.tamanho && "tam. " + esc(p.tamanho), esc(p.marca)].filter(Boolean).join(" · ")}</p>
      <div class="rodape-card">
        <span class="etiqueta">${p.precoAntigo ? `<s>${brl(p.precoAntigo)}</s>` : ""}${brl(p.preco)}</span>
        <button class="add ${naSacola ? "na-sacola" : ""}" data-add="${esc(p.id)}" ${disp ? "" : "disabled"}
          aria-label="${naSacola ? "Já está na sacolinha" : "Adicionar à sacolinha"}" title="${naSacola ? "já está na sacolinha" : disp ? "pôr na sacolinha" : u.STATUS[p.status]}">${naSacola ? "✓" : "+"}</button>
      </div>
    </article>`;
  }
  function renderGrade() {
    const lista = filtrados();
    const grade = $("#grade");
    if (!S.animou) {
      S.animou = true;
      grade.classList.add("animar");
      setTimeout(() => grade.classList.remove("animar"), 1200);
    }
    grade.innerHTML = lista.map(cardHTML).join("");
    $("#vazio").hidden = lista.length > 0;
  }

  /* ---------- modal da peça ---------- */
  async function abrirModal(id) {
    if (!S.mapa.has(id)) return;
    S.modalId = id;
    S.fotoIdx = 0;
    renderModal();
    const m = $("#modal");
    m.classList.add("aberto");
    m.setAttribute("aria-hidden", "false");
    $("#fundo").classList.add("aberto");
    document.body.style.overflow = "hidden";
    if (location.hash !== "#peca-" + id) history.replaceState(null, "", "#peca-" + id);
    if (!S.fotosCache.has(id)) {
      try {
        const fotos = await db.buscarFotos(id);
        S.fotosCache.set(id, fotos);
        if (S.modalId === id) renderModal();
      } catch (e) {
        console.warn(e);
      }
    }
  }
  function fecharModal() {
    S.modalId = null;
    const m = $("#modal");
    m.classList.remove("aberto");
    m.setAttribute("aria-hidden", "true");
    if (!$("#gaveta").classList.contains("aberto")) {
      $("#fundo").classList.remove("aberto");
      document.body.style.overflow = "";
    }
    if (location.hash.startsWith("#peca-")) history.replaceState(null, "", location.pathname + location.search);
  }
  function renderModal() {
    const p = S.mapa.get(S.modalId);
    if (!p) return fecharModal();
    const fotos = S.fotosCache.get(p.id) || [p.capa].filter(Boolean);
    if (S.fotoIdx >= fotos.length) S.fotoIdx = 0;
    const disp = p.status === "disponivel";
    const naSacola = S.sacola.includes(p.id);
    const ficha = [
      ["tamanho", p.tamanho],
      ["marca", p.marca],
      ["medidas", p.medidas],
      ["estado", p.estado],
    ].filter((x) => x[1]);
    $("#modal-caixa").innerHTML = `
      <button class="btn-icone modal-fechar" data-fechar aria-label="Fechar">✕</button>
      <div class="galeria">
        <div class="galeria-principal">
          <img src="${esc(fotos[S.fotoIdx] || "assets/logo.svg")}" alt="${esc(p.nome)}" />
          ${disp ? "" : `<span class="carimbo"><span>${u.STATUS[p.status]}</span></span>`}
          ${fotos.length > 1 ? `<button class="btn-icone seta esq" data-foto="-1" aria-label="Foto anterior">‹</button><button class="btn-icone seta dir" data-foto="1" aria-label="Próxima foto">›</button>` : ""}
        </div>
        ${fotos.length > 1 ? `<div class="miniaturas">${fotos.map((f, i) => `<button data-ir="${i}" aria-current="${i === S.fotoIdx}" aria-label="Foto ${i + 1}"><img src="${esc(f)}" alt="" /></button>`).join("")}</div>` : ""}
      </div>
      <div class="detalhes">
        <span class="categoria">${esc(p.categoria || "")}</span>
        <h2 id="m-nome">${esc(p.nome)}</h2>
        <span class="etiqueta">${p.precoAntigo ? `<s>${brl(p.precoAntigo)}</s>` : ""}${brl(p.preco)}</span>
        ${p.descricao ? `<p class="descricao">${esc(p.descricao)}</p>` : ""}
        ${ficha.length ? `<dl class="ficha">${ficha.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
        ${disp
          ? naSacola
            ? `<button class="btn verde bloco" data-abrir-sacola>✓ já tá na sacolinha, ver sacola</button>`
            : `<button class="btn vinho bloco" data-add="${esc(p.id)}">pôr na sacolinha</button>`
          : `<p class="status-linha ${p.status}">${p.status === "reservado" ? "Essa peça está reservada. Se o pagamento não rolar, ela volta pro catálogo 🤞" : "Essa já foi pra um novo lar 🤎"}</p>`}
        <p class="nota">peça única · ${C.cidade} · envio pra todo o Brasil</p>
        <button class="btn-texto compartilhar" data-compartilhar>copiar link da peça</button>
      </div>`;
  }

  function abrirPeloHash() {
    const m = location.hash.match(/^#peca-(.+)$/);
    if (m && S.mapa.has(m[1])) abrirModal(m[1]);
  }

  /* ---------- gaveta / sacolinha ---------- */
  function abrirSacola() {
    if (S.modalId) fecharModal();
    if (S.passo === "ok" && !S.ultimoPedido) S.passo = "lista";
    renderSacola();
    $("#gaveta").classList.add("aberto");
    $("#gaveta").setAttribute("aria-hidden", "false");
    $("#fundo").classList.add("aberto");
    document.body.style.overflow = "hidden";
  }
  function fecharSacola() {
    $("#gaveta").classList.remove("aberto");
    $("#gaveta").setAttribute("aria-hidden", "true");
    if (!S.modalId) {
      $("#fundo").classList.remove("aberto");
      document.body.style.overflow = "";
    }
    if (S.passo === "ok") {
      S.passo = "lista";
      S.ultimoPedido = null;
    }
  }

  function itensSacola() {
    return S.sacola.map((id) => S.mapa.get(id)).filter(Boolean);
  }

  function renderSacola() {
    const corpo = $("#gaveta-corpo");
    const pe = $("#gaveta-pe");
    if (!corpo) return;
    const itens = itensSacola();
    const disp = itens.filter((p) => p.status === "disponivel");
    const total = disp.reduce((s, p) => s + Number(p.preco || 0), 0);

    if (S.passo === "ok" && S.ultimoPedido) {
      const o = S.ultimoPedido;
      $("#gaveta-titulo").textContent = "pedido feito!";
      corpo.innerHTML = `<div class="confirmado">
        <div class="selo">oba!</div>
        <h3>suas peças estão reservadas</h3>
        <p>Agora é só mandar o pedido no WhatsApp pra combinar frete e pagamento.</p>
        <div class="codigo">#${esc(u.codigo(o.id))}</div>
        <ul style="text-align:left;padding-left:1.1rem;margin:0 0 .6rem">${o.itens.map((i) => `<li>${esc(i.nome)}: ${brl(i.preco)}</li>`).join("")}</ul>
        <p><b>Total das peças: ${brl(o.total)}</b> <small>(+ frete)</small></p>
        ${C.chavePix ? `<div class="pix"><b>Chave Pix:</b><br>${esc(C.chavePix)}<br><button class="btn pequeno claro" data-copiar-pix style="margin-top:.5rem">copiar chave</button></div>` : ""}
        <p class="nota">A reserva vale por ${C.reservaHoras}h. Sem pagamento nesse prazo, as peças voltam pro catálogo.</p>
      </div>`;
      pe.innerHTML = `<a class="btn verde bloco" target="_blank" rel="noopener" href="${esc(linkWhats(o))}">enviar pedido no WhatsApp</a>
        <button class="btn-texto" data-fechar style="width:100%;margin-top:.5rem">voltar pro catálogo</button>`;
      return;
    }

    if (S.passo === "dados" && disp.length) {
      $("#gaveta-titulo").textContent = "quase lá";
      const salvo = lerCliente();
      corpo.innerHTML = `<form id="form-pedido" novalidate>
        <div class="campo"><label for="c-nome">seu nome *</label><input id="c-nome" name="nome" required autocomplete="name" value="${esc(salvo.nome)}" /></div>
        <div class="campo"><label for="c-whats">seu WhatsApp *</label><input id="c-whats" name="whatsapp" required inputmode="tel" autocomplete="tel" placeholder="(92) 9 0000-0000" value="${esc(salvo.whatsapp)}" /></div>
        <div class="campo"><label for="c-cidade">cidade / bairro</label><input id="c-cidade" name="cidade" autocomplete="address-level2" value="${esc(salvo.cidade)}" /></div>
        <div class="campo"><span>entrega</span><div class="opcoes-entrega">
          ${C.entregas.map((e, i) => `<label class="opcao"><input type="radio" name="entrega" value="${esc(e.id)}" ${(salvo.entrega ? salvo.entrega === e.id : i === 0) ? "checked" : ""}/> <b>${esc(e.nome)}</b><small>${esc(e.detalhe)}</small></label>`).join("")}
        </div></div>
        <div class="campo"><label for="c-obs">observação</label><textarea id="c-obs" name="obs" rows="2" placeholder="algum recado?"></textarea></div>
      </form>`;
      pe.innerHTML = `<div class="linha-total"><span>${disp.length} ${disp.length > 1 ? "peças" : "peça"}</span><b>${brl(total)}</b></div>
        <p class="nota">+ frete, combinado no WhatsApp</p>
        <button class="btn vinho bloco" id="btn-reservar">reservar minhas peças</button>
        <button class="btn-texto" data-passo="lista" style="width:100%;margin-top:.4rem">← voltar pra sacolinha</button>`;
      return;
    }

    S.passo = "lista";
    $("#gaveta-titulo").textContent = "sacolinha";
    if (!itens.length) {
      corpo.innerHTML = `<div class="vazio"><span class="mao">sacolinha vazia…</span>dá uma olhada no catálogo, tem coisa linda esperando por você ✿</div>`;
      pe.innerHTML = `<button class="btn bloco" data-fechar>ver o catálogo</button>`;
      return;
    }
    corpo.innerHTML = itens
      .map((p) => {
        const ok = p.status === "disponivel";
        return `<div class="item-sacola ${ok ? "" : "indisponivel"}">
          <img src="${esc(p.capa || "assets/logo.svg")}" alt="" />
          <div><h4>${esc(p.nome)}</h4><p>${p.tamanho ? "tam. " + esc(p.tamanho) : ""}</p>
          ${ok ? `<span class="preco">${brl(p.preco)}</span>` : `<span class="aviso-item">ops, foi ${u.STATUS[p.status]} 💔</span>`}</div>
          <button class="btn-icone" data-tirar="${esc(p.id)}" aria-label="Tirar ${esc(p.nome)} da sacolinha">✕</button>
        </div>`;
      })
      .join("");
    pe.innerHTML = `<div class="linha-total"><span>total das peças</span><b>${brl(total)}</b></div>
      <p class="nota">peças únicas: ninguém reserva enquanto você não finalizar. Corre! ✿</p>
      <button class="btn vinho bloco" data-passo="dados" ${disp.length ? "" : "disabled"}>finalizar pedido</button>`;
  }

  function lerCliente() {
    try {
      return { nome: "", whatsapp: "", cidade: "", entrega: "", ...JSON.parse(localStorage.getItem("nb_cliente") || "{}") };
    } catch (e) {
      return { nome: "", whatsapp: "", cidade: "", entrega: "" };
    }
  }

  async function reservar() {
    const form = $("#form-pedido");
    const d = Object.fromEntries(new FormData(form));
    d.nome = (d.nome || "").trim();
    d.whatsapp = (d.whatsapp || "").trim();
    if (!d.nome || d.whatsapp.replace(/\D/g, "").length < 10) {
      u.aviso("preenche seu nome e um WhatsApp com DDD, por favor 🤎", "erro");
      (d.nome ? $("#c-whats") : $("#c-nome")).focus();
      return;
    }
    try {
      localStorage.setItem("nb_cliente", JSON.stringify({ nome: d.nome, whatsapp: d.whatsapp, cidade: d.cidade, entrega: d.entrega }));
    } catch (e) {}

    const disp = itensSacola().filter((p) => p.status === "disponivel");
    const entrega = C.entregas.find((e) => e.id === d.entrega) || C.entregas[0];
    const pedido = {
      itens: disp.map((p) => ({ id: p.id, nome: p.nome, preco: Number(p.preco), tamanho: p.tamanho || "" })),
      total: disp.reduce((s, p) => s + Number(p.preco || 0), 0),
      cliente: { nome: d.nome.slice(0, 80), whatsapp: d.whatsapp.slice(0, 30), cidade: (d.cidade || "").slice(0, 80) },
      entrega: entrega.nome,
      obs: (d.obs || "").slice(0, 500),
    };
    const btn = $("#btn-reservar");
    btn.disabled = true;
    btn.innerHTML = `<span class="girando"></span> reservando…`;
    const ids = pedido.itens.map((i) => i.id);
    ids.forEach((id) => S.reservando.add(id));
    try {
      const r = await db.reservar(ids, pedido);
      if (!r.ok) {
        const nomes = r.indisponiveis.map((id) => S.mapa.get(id)?.nome || "uma peça").join(", ");
        u.aviso(`poxa, alguém foi mais rápido: <b>${esc(nomes)}</b> não está mais disponível. Revisa a sacolinha 💔`, "erro", 7000);
        S.passo = "lista";
        renderSacola();
        return;
      }
      S.ultimoPedido = { id: r.id, ...pedido };
      S.sacola = S.sacola.filter((id) => !ids.includes(id));
      salvarSacola();
      S.passo = "ok";
      renderTudo();
    } catch (e) {
      console.error(e);
      u.aviso("não consegui reservar agora, verifica sua internet e tenta de novo 🙏", "erro");
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = "reservar minhas peças";
      }
    } finally {
      setTimeout(() => ids.forEach((id) => S.reservando.delete(id)), 3000);
    }
  }

  function linkWhats(o) {
    const linhas = [
      `Oii! Fiz um pedido no site da ${C.nome} 🤎`,
      `*Pedido #${u.codigo(o.id)}*`,
      "",
      ...o.itens.map((i) => `• ${i.nome}${i.tamanho ? ` (tam. ${i.tamanho})` : ""}: ${brl(i.preco)}`),
      "",
      `*Total das peças:* ${brl(o.total)}`,
      `*Entrega:* ${o.entrega}`,
      `*Nome:* ${o.cliente.nome}`,
      o.cliente.cidade ? `*Cidade/bairro:* ${o.cliente.cidade}` : "",
      o.obs ? `*Obs:* ${o.obs}` : "",
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
    return `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(linhas.join("\n"))}`;
  }

  /* ---------- eventos ---------- */
  function ligarEventos() {
    document.addEventListener("click", (e) => {
      const t = e.target.closest("button, a");
      if (!t) return;
      if (t.dataset.add) return addSacola(t.dataset.add);
      if (t.dataset.abrir) return abrirModal(t.dataset.abrir);
      if (t.dataset.tirar) return tirarSacola(t.dataset.tirar);
      if (t.dataset.cat !== undefined && t.classList.contains("chip")) {
        S.filtro.cat = t.dataset.cat;
        S.animou = false;
        renderChips();
        renderGrade();
        return;
      }
      if (t.dataset.foto) {
        const n = (S.fotosCache.get(S.modalId) || [1]).length;
        S.fotoIdx = (S.fotoIdx + Number(t.dataset.foto) + n) % n;
        return renderModal();
      }
      if (t.dataset.ir) {
        S.fotoIdx = Number(t.dataset.ir);
        return renderModal();
      }
      if (t.dataset.passo) {
        S.passo = t.dataset.passo;
        renderSacola();
        if (S.passo === "dados") setTimeout(() => $("#c-nome")?.focus(), 50);
        return;
      }
      if (t.id === "btn-reservar") return reservar();
      if (t.id === "abrir-sacola" || t.hasAttribute("data-abrir-sacola")) return abrirSacola();
      if (t.hasAttribute("data-fechar")) {
        if (t.closest("#modal")) return fecharModal();
        return fecharSacola();
      }
      if (t.hasAttribute("data-compartilhar")) {
        const link = location.href.split("#")[0] + "#peca-" + S.modalId;
        navigator.clipboard?.writeText(link).then(
          () => u.aviso("link copiado! manda pra amiga 💌", "ok", 2500),
          () => prompt("copie o link:", link)
        );
        return;
      }
      if (t.hasAttribute("data-copiar-pix")) {
        navigator.clipboard?.writeText(C.chavePix).then(() => u.aviso("chave Pix copiada!", "ok", 2500));
      }
    });
    $("#fundo").addEventListener("click", () => {
      if (S.modalId) fecharModal();
      if ($("#gaveta").classList.contains("aberto")) fecharSacola();
    });
    $("#modal").addEventListener("click", (e) => {
      if (e.target.id === "modal") fecharModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (S.modalId) fecharModal();
        else if ($("#gaveta").classList.contains("aberto")) fecharSacola();
      }
      if (S.modalId && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        const n = (S.fotosCache.get(S.modalId) || [1]).length;
        S.fotoIdx = (S.fotoIdx + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
        renderModal();
      }
    });
    let tBusca;
    $("#busca").addEventListener("input", (e) => {
      clearTimeout(tBusca);
      tBusca = setTimeout(() => {
        S.filtro.busca = e.target.value;
        renderGrade();
      }, 150);
    });
    $("#f-tamanho").addEventListener("change", (e) => {
      S.filtro.tam = e.target.value;
      renderGrade();
    });
    $("#f-ordem").addEventListener("change", (e) => {
      S.filtro.ordem = e.target.value;
      renderGrade();
    });
    $("#f-vendidas").addEventListener("change", (e) => {
      S.filtro.vendidas = e.target.checked;
      assinar(); // passa a baixar (ou não) as peças vendidas
    });
    window.addEventListener("hashchange", abrirPeloHash);
    // sacola compartilhada entre abas
    window.addEventListener("storage", (e) => {
      if (e.key === "nb_sacola") {
        S.sacola = lerSacola();
        renderTudo();
      }
    });
  }

  /* ---------- início ---------- */
  function conexao(ok) {
    const el = $("#ao-vivo");
    el.classList.toggle("off", !ok);
    el.textContent = ok ? "ao vivo" : "reconectando…";
  }

  function assinar() {
    if (S.unsub) S.unsub();
    S.unsub = null;
    S.silencio = S.carregou; // troca de consulta não deve gerar avisos
    const minha = (S.assinatura = {});
    db.ouvirProdutos(
      (lista) => {
        if (S.assinatura !== minha) return;
        conexao(true);
        aoReceber(lista);
      },
      (err) => {
        console.error(err);
        conexao(false);
      },
      { semVendidos: !S.filtro.vendidas }
    )
      .then((f) => (S.assinatura === minha ? (S.unsub = f) : f()))
      .catch((e) => {
        console.error(e);
        conexao(false);
        u.aviso("não consegui carregar o catálogo 😢 confere a internet e recarrega a página", "erro", 8000);
      });
  }

  montarTextos();
  ligarEventos();
  salvarSacola();
  assinar();
  window.addEventListener("online", () => conexao(true));
  window.addEventListener("offline", () => conexao(false));
})();
