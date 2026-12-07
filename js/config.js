/* =========================================================
   CONFIGURAÇÃO DA LOJA — edite só este arquivo
   ========================================================= */
window.LOJA_CONFIG = {
  nome: "Nostálgica",
  usuario: "nostallgicabrecho",
  slogan: "breshop e moda autoral",
  cidade: "Manaus",
  desde: "2022",
  bio: [
    "brechó com curadoria",
    "atemporal, retrô e nostálgicos",
    "peças upcycling, indie & art",
  ],
  instagram: "https://www.instagram.com/nostallgicabrecho/",

  // WhatsApp que recebe os pedidos: 55 + DDD + número, só dígitos
  whatsapp: "5592900000000", // <<< TROCAR

  // Chave Pix mostrada depois do pedido (deixe "" para não mostrar)
  chavePix: "",

  // Quantas horas a peça fica reservada esperando o pagamento (só informativo)
  reservaHoras: 24,

  entregas: [
    { id: "retirada", nome: "Retirada em Manaus", detalhe: "combinamos o ponto pelo WhatsApp" },
    { id: "entrega-manaus", nome: "Entrega em Manaus", detalhe: "motoboy, valor a combinar" },
    { id: "correios", nome: "Correios — todo o Brasil", detalhe: "frete calculado pelo CEP no WhatsApp" },
  ],

  categorias: [
    "Calças", "Saias", "Shorts", "Blusas", "Camisas", "Vestidos",
    "Macacões", "Jaquetas & casacos", "Acessórios", "Upcycling",
  ],

  /* ---------------------------------------------------------
     SUPABASE (banco de dados em uso). A chave abaixo é a
     "publishable", feita para ficar no site; quem pode editar
     é controlado pelas regras do banco.
     --------------------------------------------------------- */
  supabase: {
    url: "https://oixkzrwjpxxlhuymethx.supabase.co",
    chave: "sb_publishable_2iPVrojpRWkB97-_XSMz1w_LeqOFOg1",
  },

  /* ---------------------------------------------------------
     FIREBASE (alternativa antiga, não usada) (tempo real de verdade, entre todos os aparelhos)
     Enquanto estiver null, o site roda em MODO DEMONSTRAÇÃO
     (dados salvos só no navegador). Veja o LEIAME.md.
     --------------------------------------------------------- */
  firebase: null,
  // firebase: {
  //   apiKey: "...",
  //   authDomain: "...",
  //   projectId: "...",
  //   appId: "...",
  // },

  // E-mails que podem entrar no painel (precisam existir no Firebase Auth)
  adminEmails: ["email-da-gab@exemplo.com"],

  // Senha do painel SOMENTE no modo demonstração
  demoSenhaAdmin: "nostalgica",
};
