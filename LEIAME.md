# Site da Nostálgica (brechó)

> **Banco de dados em uso: Supabase** (projeto `brecho`). Já configurado em `js/config.js`.
> Para dar acesso ao painel a um e-mail: crie o usuário em Supabase → Authentication → Users
> e rode no SQL Editor: `insert into public.admins(user_id) select id from auth.users where email = 'EMAIL';`
> As instruções de Firebase abaixo são da versão antiga e não são mais necessárias.

- **Loja (público):** `index.html`
- **Painel da adm:** `admin.html` (cadastrar peças, marcar como vendida, ver pedidos)

## Testar agora (modo demonstração)

Abra o `index.html` no navegador. Sem o Firebase configurado, o site roda em **modo demonstração**: os dados ficam só naquele navegador, mas dá pra testar tudo.

- Painel: abra o `admin.html`. A senha de demonstração está em `js/config.js` (`demoSenhaAdmin`).
- Para ver o tempo real, abra a loja e o painel em duas abas: venda uma peça no painel e veja ela sumir na loja.

## Colocar no ar de verdade (grátis)

### 1. Criar o Firebase (≈10 min)
1. Acesse <https://console.firebase.google.com>, clique em **Adicionar projeto** e dê um nome (ex: `nostalgica-brecho`). O Analytics pode ficar desligado.
2. No menu, vá em **Criação → Firestore Database → Criar banco de dados** (local `southamerica-east1`, modo **produção**).
3. Vá em **Criação → Authentication → Começar**, ative **E-mail/senha** e, na aba *Users*, **adicione o usuário** da adm (e-mail e senha).
4. Em **Configurações do projeto (engrenagem) → Seus apps**, clique em **</> (Web)**, registre o app e copie o objeto `firebaseConfig`.

### 2. Configurar o site
Em `js/config.js`:
- cole o `firebaseConfig` em `firebase: { ... }`;
- coloque o e-mail da adm em `adminEmails`;
- troque o `whatsapp` (55 + DDD + número) e, se quiser, a `chavePix`.

Em `firestore.rules`, troque `email-da-gab@exemplo.com` pelo mesmo e-mail. Depois, no console, vá em **Firestore → Regras**, cole o conteúdo do arquivo e clique em **Publicar**.

> As regras são importantes: com elas, visitantes só conseguem *reservar* peças disponíveis e criar pedidos. Só a adm edita o catálogo e vê os pedidos.

### 3. Hospedar
Escolha uma opção:
- **Netlify (mais fácil):** acesse <https://app.netlify.com/drop> e arraste a pasta inteira do site.
- **Firebase Hosting:** instale o Node e rode `npx firebase-tools login`, depois `npx firebase-tools init hosting` (use a pasta atual `.` e não sobrescreva o `index.html`) e por último `npx firebase-tools deploy`.

Os links ficam assim:
- `https://seusite/` → loja
- `https://seusite/admin.html` → painel

## Como funciona
- **Tempo real:** a loja escuta o Firestore. Quando uma peça muda de status, a mudança aparece na hora para todo mundo, inclusive na sacolinha de quem estava de olho nela.
- **Peça única:** ao finalizar, uma transação reserva as peças. Se duas pessoas tentarem pegar a mesma peça ao mesmo tempo, só uma consegue; a outra recebe um aviso.
- **Pedido:** chega no painel (com som 🔔) e o cliente é levado ao WhatsApp com o pedido escrito.
  - **"pagou, marcar vendido"**: as peças viram *vendidas*.
  - **"cancelar e liberar"**: as peças voltam para o catálogo.
- **Vendeu pelo Instagram?** Na aba *peças* do painel, mude o status para *vendida*.
- **Fotos:** são comprimidas automaticamente no navegador (até 6 por peça) e guardadas no próprio Firestore, então não precisa do plano pago do Storage. Fotos HEIC do iPhone precisam ser exportadas como JPG.
- **Link de peça:** cada peça tem um link próprio (`#peca-...`), ótimo para colar nos stories.

## Quanto custa? R$ 0

| Parte | Serviço grátis | Limite grátis |
|---|---|---|
| Banco de dados (tempo real) | Firebase Firestore, plano **Spark** (não pede cartão) | 1 GB · 50 mil leituras/dia · 20 mil gravações/dia |
| Login da adm | Firebase Authentication | à vontade para e-mail/senha |
| Hospedagem | Netlify, Firebase Hosting, Cloudflare Pages ou GitHub Pages | sobra para um brechó |

- **1 GB** dá para mais de 3 mil peças (cada peça com fotos fica em torno de 300 KB).
- **Leituras:** a loja não baixa as peças vendidas (só se a cliente marcar "mostrar as que já foram"). Com 100 peças à venda, são cerca de 500 visitas por dia sem custo nenhum.
- Se um dia passar do limite, o Firebase **não cobra**: ele só para de responder até o dia seguinte.
- **Não ative o plano Blaze** (pago). Este site foi feito para não precisar dele: as fotos ficam no próprio banco.
