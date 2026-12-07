/* =========================================================
   Camada de dados: Firebase (produção) ou localStorage (demo)
   ========================================================= */
(function () {
  const C = window.LOJA_CONFIG;
  const usaFirebase = !!(C.firebase && C.firebase.apiKey);
  const FB_BASE = "https://www.gstatic.com/firebasejs/10.12.2/";

  const ordenar = (lista) =>
    lista.slice().sort((a, b) => (b.destaque ? 1 : 0) - (a.destaque ? 1 : 0) || (b.criadoEm || 0) - (a.criadoEm || 0));

  /* ---------------- FIREBASE ---------------- */
  let fb = null;
  async function F() {
    if (fb) return fb;
    const [appM, fs] = await Promise.all([import(FB_BASE + "firebase-app.js"), import(FB_BASE + "firebase-firestore.js")]);
    const app = appM.initializeApp(C.firebase);
    fb = { app, db: fs.getFirestore(app), fs };
    return fb;
  }
  let authMod = null;
  async function A() {
    const { app } = await F();
    if (!authMod) {
      const au = await import(FB_BASE + "firebase-auth.js");
      authMod = { au, auth: au.getAuth(app) };
    }
    return authMod;
  }

  const firebaseApi = {
    modo: "firebase",
    // opts.semVendidos: a loja não baixa peças vendidas (economiza leituras do plano grátis)
    async ouvirProdutos(cb, erro, opts = {}) {
      const { db, fs } = await F();
      const col = fs.collection(db, "produtos");
      return fs.onSnapshot(
        opts.semVendidos ? fs.query(col, fs.where("status", "in", ["disponivel", "reservado"])) : col,
        (snap) => cb(ordenar(snap.docs.map((d) => ({ id: d.id, ...d.data() })))),
        erro
      );
    },
    async buscarFotos(id) {
      const { db, fs } = await F();
      const s = await fs.getDoc(fs.doc(db, "fotos", id));
      return s.exists() ? s.data().lista || [] : [];
    },
    async reservar(ids, pedido) {
      const { db, fs } = await F();
      try {
        const codigo = await fs.runTransaction(db, async (tx) => {
          const refs = ids.map((id) => fs.doc(db, "produtos", id));
          const snaps = [];
          for (const r of refs) snaps.push(await tx.get(r));
          const indisponiveis = snaps.filter((s) => !s.exists() || s.data().status !== "disponivel").map((s) => s.id);
          if (indisponiveis.length) throw { indisponiveis };
          const pedRef = fs.doc(fs.collection(db, "pedidos"));
          const agora = Date.now();
          refs.forEach((r) => tx.update(r, { status: "reservado", reservadoEm: agora, pedidoId: pedRef.id }));
          tx.set(pedRef, { ...pedido, status: "novo", criadoEm: agora });
          return pedRef.id;
        });
        return { ok: true, id: codigo };
      } catch (e) {
        if (e && e.indisponiveis) return { ok: false, indisponiveis: e.indisponiveis };
        throw e;
      }
    },
    async entrar(email, senha) {
      const { au, auth } = await A();
      await au.signInWithEmailAndPassword(auth, email, senha);
    },
    async sair() {
      const { au, auth } = await A();
      await au.signOut(auth);
    },
    async ouvirSessao(cb) {
      const { au, auth } = await A();
      return au.onAuthStateChanged(auth, (u) => cb(u ? { email: u.email } : null));
    },
    async salvarProduto(dados, fotos) {
      const { db, fs } = await F();
      const ref = dados.id ? fs.doc(db, "produtos", dados.id) : fs.doc(fs.collection(db, "produtos"));
      const { id, ...resto } = dados;
      const batch = fs.writeBatch(db);
      batch.set(ref, resto, { merge: true });
      if (fotos) batch.set(fs.doc(db, "fotos", ref.id), { lista: fotos });
      await batch.commit();
      return ref.id;
    },
    async excluirProduto(id) {
      const { db, fs } = await F();
      const batch = fs.writeBatch(db);
      batch.delete(fs.doc(db, "produtos", id));
      batch.delete(fs.doc(db, "fotos", id));
      await batch.commit();
    },
    async mudarStatus(ids, status) {
      const { db, fs } = await F();
      const batch = fs.writeBatch(db);
      [].concat(ids).forEach((id) => batch.update(fs.doc(db, "produtos", id), patchStatus(status, fs.deleteField())));
      await batch.commit();
    },
    async ouvirPedidos(cb, erro) {
      const { db, fs } = await F();
      return fs.onSnapshot(
        fs.collection(db, "pedidos"),
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.criadoEm - a.criadoEm)),
        erro
      );
    },
    async atualizarPedido(pedido, statusPedido, idsProdutos, statusProduto) {
      const { db, fs } = await F();
      const batch = fs.writeBatch(db);
      batch.update(fs.doc(db, "pedidos", pedido.id), { status: statusPedido, atualizadoEm: Date.now() });
      idsProdutos.forEach((id) => batch.update(fs.doc(db, "produtos", id), patchStatus(statusProduto, fs.deleteField())));
      await batch.commit();
    },
    async excluirPedido(id) {
      const { db, fs } = await F();
      await fs.deleteDoc(fs.doc(db, "pedidos", id));
    },
  };

  function patchStatus(status, apagar) {
    if (status === "disponivel") return { status, pedidoId: apagar, reservadoEm: apagar, vendidoEm: apagar };
    if (status === "vendido") return { status, vendidoEm: Date.now() };
    return { status, reservadoEm: Date.now() };
  }

  /* ---------------- DEMO (localStorage) ---------------- */
  const K = { p: "nb_produtos", f: "nb_fotos_", o: "nb_pedidos", s: "nb_admin" };
  const ler = (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  };
  const gravar = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {
      throw new Error("Sem espaço no modo demonstração. Configure o Firebase para usar fotos de verdade.");
    }
  };
  const ouvintes = { p: new Set(), o: new Set() };
  const emitir = () => {
    const ps = ordenar(ler(K.p, []));
    ouvintes.p.forEach((o) => o.cb(o.semVendidos ? ps.filter((p) => p.status !== "vendido") : ps));
    const os = ler(K.o, []).sort((a, b) => b.criadoEm - a.criadoEm);
    ouvintes.o.forEach((f) => f(os));
  };
  window.addEventListener("storage", (e) => {
    if (e.key === K.p || e.key === K.o || e.key === null) emitir();
  });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const aplicar = (p, patch) => {
    Object.entries(patch).forEach(([k, v]) => (v === undefined ? delete p[k] : (p[k] = v)));
  };

  function semear() {
    if (localStorage.getItem(K.p)) return;
    const exemplos = [
      ["Calça cargo jeans anos 2000", "Calças", "38", 89, "#3c5a86", "calca", "bolsos cargo com botões, cintura baixa, lavagem escura", true],
      ["Calça reta listrada cinza", "Calças", "40", 75, "#8a8a84", "calca", "tecido listradinho com detalhe de vivo azul no bolso"],
      ["Calça jeans clara reta", "Calças", "42", 79, "#a9bed6", "calca", "jeans clarinho, modelagem reta, cós médio"],
      ["Calça xadrez amarela", "Calças", "36", 95, "#d9c43a", "calca", "xadrez amarelo com verde, cintura alta, super anos 90"],
      ["Calça jeans flare desbotada", "Calças", "38", 85, "#9fb6d0", "calca", "flare com lavagem marmorizada"],
      ["Calça sarja off-white", "Calças", "40", 69, "#ece6d8", "calca", "sarja encorpada, perna reta"],
      ["Saia midi xadrez marrom", "Saias", "M", 65, "#7a5a3c", "saia", "xadrez vichy marrom, cós com elástico"],
      ["Blusa de crochê creme", "Blusas", "P", 59, "#efe1c2", "blusa", "crochê feito à mão, peça upcycling"],
    ];
    const agora = Date.now();
    const ps = exemplos.map((e, i) => {
      const id = "demo" + i;
      const capa = desenhoPeca(e[4], e[5]);
      localStorage.setItem(K.f + id, JSON.stringify([capa]));
      return {
        id, nome: e[0], categoria: e[1], tamanho: e[2], preco: e[3], descricao: e[6],
        marca: "", estado: "Ótimo estado", medidas: "cintura 38cm · comprimento 100cm",
        destaque: !!e[7], capa, nFotos: 1, status: i === 4 ? "reservado" : i === 5 ? "vendido" : "disponivel",
        criadoEm: agora - i * 3600e3, reservadoEm: i === 4 ? agora - 2 * 3600e3 : undefined,
      };
    });
    gravar(K.p, ps);
  }

  function desenhoPeca(cor, tipo) {
    const formas = {
      calca: `<path d="M110 60h180l26 470h-86l-40-330-40 330h-86z" fill="${cor}"/><path d="M110 60h180v26H110z" fill="rgba(0,0,0,.18)"/><circle cx="200" cy="73" r="6" fill="#d9b25a"/>`,
      saia: `<path d="M140 90h120l70 360H70z" fill="${cor}"/><path d="M140 90h120v24H140z" fill="rgba(0,0,0,.18)"/>`,
      blusa: `<path d="M150 90l-80 40 30 80 40-20v240h120V190l40 20 30-80-80-40c-10 30-90 30-100 0z" fill="${cor}"/>`,
    };
    // fundo transparente: o tapete (CSS) aparece atrás da peça
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560"><g filter="drop-shadow(0 8px 8px rgba(0,0,0,.45))">${formas[tipo]}</g></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  const demoApi = {
    modo: "demo",
    async ouvirProdutos(cb, erro, opts = {}) {
      semear();
      const o = { cb, semVendidos: !!opts.semVendidos };
      ouvintes.p.add(o);
      setTimeout(() => {
        if (!ouvintes.p.has(o)) return;
        const ps = ordenar(ler(K.p, []));
        cb(o.semVendidos ? ps.filter((p) => p.status !== "vendido") : ps);
      }, 120);
      return () => ouvintes.p.delete(o);
    },
    async buscarFotos(id) {
      return ler(K.f + id, []);
    },
    async reservar(ids, pedido) {
      await new Promise((r) => setTimeout(r, 500));
      const ps = ler(K.p, []);
      const indisponiveis = ids.filter((id) => {
        const p = ps.find((x) => x.id === id);
        return !p || p.status !== "disponivel";
      });
      if (indisponiveis.length) return { ok: false, indisponiveis };
      const id = uid();
      const agora = Date.now();
      ps.forEach((p) => ids.includes(p.id) && Object.assign(p, { status: "reservado", reservadoEm: agora, pedidoId: id }));
      gravar(K.p, ps);
      const os = ler(K.o, []);
      os.push({ id, ...pedido, status: "novo", criadoEm: agora });
      gravar(K.o, os);
      emitir();
      return { ok: true, id };
    },
    async entrar(email, senha) {
      const norm = (s) => String(s || "").trim().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      if (norm(senha) !== norm(C.demoSenhaAdmin)) throw new Error("senha incorreta");
      sessionStorage.setItem(K.s, email || "adm");
      emitirSessao();
    },
    async sair() {
      sessionStorage.removeItem(K.s);
      emitirSessao();
    },
    async ouvirSessao(cb) {
      sessaoCb = cb;
      emitirSessao();
      return () => (sessaoCb = null);
    },
    async salvarProduto(dados, fotos) {
      const ps = ler(K.p, []);
      const id = dados.id || uid();
      const i = ps.findIndex((p) => p.id === id);
      const { id: _, ...resto } = dados;
      if (i >= 0) ps[i] = { ...ps[i], ...resto };
      else ps.push({ id, ...resto });
      if (fotos) gravar(K.f + id, fotos);
      gravar(K.p, ps);
      emitir();
      return id;
    },
    async excluirProduto(id) {
      gravar(K.p, ler(K.p, []).filter((p) => p.id !== id));
      localStorage.removeItem(K.f + id);
      emitir();
    },
    async mudarStatus(ids, status) {
      ids = [].concat(ids);
      const ps = ler(K.p, []);
      ps.forEach((p) => ids.includes(p.id) && aplicar(p, patchStatus(status, undefined)));
      gravar(K.p, ps);
      emitir();
    },
    async ouvirPedidos(cb) {
      ouvintes.o.add(cb);
      setTimeout(() => cb(ler(K.o, []).sort((a, b) => b.criadoEm - a.criadoEm)), 120);
      return () => ouvintes.o.delete(cb);
    },
    async atualizarPedido(pedido, statusPedido, idsProdutos, statusProduto) {
      const os = ler(K.o, []);
      const o = os.find((x) => x.id === pedido.id);
      if (o) Object.assign(o, { status: statusPedido, atualizadoEm: Date.now() });
      gravar(K.o, os);
      const ps = ler(K.p, []);
      ps.forEach((p) => idsProdutos.includes(p.id) && aplicar(p, patchStatus(statusProduto, undefined)));
      gravar(K.p, ps);
      emitir();
    },
    async excluirPedido(id) {
      gravar(K.o, ler(K.o, []).filter((o) => o.id !== id));
      emitir();
    },
  };
  let sessaoCb = null;
  function emitirSessao() {
    const e = sessionStorage.getItem(K.s);
    sessaoCb && sessaoCb(e ? { email: e } : null);
  }


  /* ---------------- SUPABASE ---------------- */
  const usaSupabase = !!(C.supabase && C.supabase.url && C.supabase.chave && window.supabase);
  let sbc = null;
  const S = () => (sbc = sbc || window.supabase.createClient(C.supabase.url, C.supabase.chave));
  const deLinha = (r) => ({ ...(r.dados || {}), id: r.id, status: r.status, criadoEm: Number(r.criado_em) });
  const separar = (obj) => {
    const { id, status, criadoEm, ...dados } = obj;
    Object.keys(dados).forEach((k) => dados[k] === undefined && delete dados[k]);
    return { status, criadoEm, dados };
  };
  const ok = (r) => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  function aoVivo(tabela, recarregar) {
    recarregar();
    const ch = S().channel("rt-" + tabela + "-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: tabela }, () => recarregar())
      .subscribe();
    const vis = () => document.visibilityState === "visible" && recarregar();
    document.addEventListener("visibilitychange", vis);
    return () => { S().removeChannel(ch); document.removeEventListener("visibilitychange", vis); };
  }
  async function patchProdutos(ids, status) {
    const rows = ok(await S().from("produtos").select("*").in("id", ids));
    for (const r of rows) {
      const p = deLinha(r);
      aplicar(p, patchStatus(status, undefined));
      const { dados } = separar(p);
      ok(await S().from("produtos").update({ status: p.status, dados }).eq("id", r.id));
    }
  }
  const supabaseApi = {
    modo: "supabase",
    async ouvirProdutos(cb, erro, opts = {}) {
      return aoVivo("produtos", async () => {
        let q = S().from("produtos").select("*");
        if (opts.semVendidos) q = q.in("status", ["disponivel", "reservado"]);
        const r = await q;
        if (r.error) return erro && erro(r.error);
        cb(ordenar(r.data.map(deLinha)));
      });
    },
    async buscarFotos(id) {
      const r = await S().from("fotos").select("lista").eq("id", id).maybeSingle();
      return (r.data && r.data.lista) || [];
    },
    async reservar(ids, pedido) {
      const res = ok(await S().rpc("reservar_pecas", { ids, pedido }));
      return res.ok ? { ok: true, id: res.id } : { ok: false, indisponiveis: res.indisponiveis || [] };
    },
    async entrar(email, senha) {
      ok(await S().auth.signInWithPassword({ email, password: senha }));
    },
    async sair() {
      await S().auth.signOut();
    },
    async ouvirSessao(cb) {
      const emitirS = async (session) => {
        if (!session) return cb(null);
        const r = await S().from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
        cb({ email: session.user.email, admin: !!r.data });
      };
      const { data } = S().auth.onAuthStateChange((_ev, session) => setTimeout(() => emitirS(session), 0));
      return () => data.subscription.unsubscribe();
    },
    async salvarProduto(dados, fotos) {
      let atual = {};
      if (dados.id) {
        const r = ok(await S().from("produtos").select("*").eq("id", dados.id).maybeSingle());
        if (r) atual = deLinha(r);
      }
      const junto = { ...atual, ...dados };
      const { status, criadoEm, dados: d } = separar(junto);
      const linha = { dados: d, status: status || "disponivel" };
      if (criadoEm) linha.criado_em = criadoEm;
      let id = dados.id;
      if (id && atual.id) ok(await S().from("produtos").update(linha).eq("id", id));
      else id = ok(await S().from("produtos").insert(id ? { id, ...linha } : linha).select("id").single()).id;
      if (fotos) ok(await S().from("fotos").upsert({ id, lista: fotos }));
      return id;
    },
    async excluirProduto(id) {
      ok(await S().from("produtos").delete().eq("id", id));
    },
    async mudarStatus(ids, status) {
      await patchProdutos([].concat(ids), status);
    },
    async ouvirPedidos(cb, erro) {
      return aoVivo("pedidos", async () => {
        const r = await S().from("pedidos").select("*").order("criado_em", { ascending: false });
        if (r.error) return erro && erro(r.error);
        cb(r.data.map(deLinha));
      });
    },
    async atualizarPedido(pedido, statusPedido, idsProdutos, statusProduto) {
      const r = ok(await S().from("pedidos").select("dados").eq("id", pedido.id).single());
      ok(await S().from("pedidos").update({ status: statusPedido, dados: { ...r.dados, atualizadoEm: Date.now() } }).eq("id", pedido.id));
      if (idsProdutos.length) await patchProdutos(idsProdutos, statusProduto);
    },
    async excluirPedido(id) {
      ok(await S().from("pedidos").delete().eq("id", id));
    },
  };

  window.App = window.App || {};
  window.App.db = usaSupabase ? supabaseApi : usaFirebase ? firebaseApi : demoApi;
})();
