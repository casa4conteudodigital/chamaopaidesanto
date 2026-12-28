# Publicação no Railway (servidor com disco persistente)

O site roda como **um único servidor ligado o tempo todo**, com um **disco que não se apaga** (volume em `/data`).
Lá ficam a carteira, os pedidos e as consultas ao vivo. As contas ficam no Supabase.
**Não publique na Vercel**: lá esse disco não existe e os saldos se perderiam.

Arquivos que preparam isso: `Dockerfile`, `railway.json` (1 cópia do servidor, verificação em `/api/health/`)
e `instrumentation.ts` (relógio da cobrança por minuto + backup automático).

## 1. Criar o serviço
1. Crie a conta em **railway.com** e assine o plano **Hobby** (US$ 5/mês, necessário para volume e uso contínuo).
2. **New Project → Deploy from GitHub repo →** `casa4conteudodigital/chamaopaidesanto`
   (o código precisa estar enviado ao GitHub). O Railway encontra o `Dockerfile` sozinho.
3. No serviço criado: **clique com o botão direito → Attach Volume →** caminho de montagem **`/data`**.
4. **Settings → Networking → Generate Domain** (porta **3000**). Anote o endereço, ex.: `https://chamaopai.up.railway.app`.
   Domínio próprio: **Custom Domain**, e crie no seu DNS o registro CNAME que o Railway mostrar.


## Alternativa: Render (no lugar do Railway)
1. **render.com → New → Blueprint** → escolha o repositório. O arquivo `render.yaml` já cria o serviço com o `Dockerfile`,
   a verificação em `/api/health/` e o **disco em `/data`** (plano **Starter** ou acima: o gratuito não tem disco).
2. A Render pede os valores das variáveis: copie do `.env.local`. `APP_ORIGIN` = o endereço `https://….onrender.com`
   (ou o domínio próprio), sem barra no final.
3. Mudou uma variável depois? **Environment → Save, rebuild and deploy**.

**Vercel não serve para este site**: lá não existe disco, e a carteira, os pedidos e as consultas se perdem.

## 2. Variáveis (aba **Variables → Raw Editor**)
Copie do `.env.local`, trocando o que está indicado:
```
SUPABASE_URL=...
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
AUTH_SECRET=...                 (o MESMO do .env.local; nunca troque depois de existirem contas)
APP_ORIGIN=https://SEU-ENDERECO  (o endereço do passo 1.4, sem barra no final)
LIVEKIT_URL=wss://...
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
CONSULTANT_ACCOUNTS=pai-vinny=EMAIL-DA-CONTA-DO-PAI-VINNY
ADMIN_EMAILS=EMAILS-DA-EQUIPE    (quem aprova perfis em /admin/consultores/, separados por vírgula)
PAGBANK_ENV=sandbox              (production quando a conta PagBank de produção for aprovada)
PAGBANK_TOKEN=...
PAYMENTS_SIMULATE=0
```
`AUTH_DATA_DIR=/data` já vem no Dockerfile. Salve: o Railway publica de novo sozinho.

## 3. Código de confirmação para qualquer cliente (SMTP)
Sem isso, o Supabase só envia e-mail para a equipe do projeto. No `.env.local`, preencha:
- `SMTP_USER`, `SMTP_FROM`: o Gmail da casa. `SMTP_PASS`: a **senha de app** do Gmail
  (Conta Google → Segurança → ligar a Verificação em duas etapas → myaccount.google.com/apppasswords).
- `SUPABASE_ACCESS_TOKEN`: supabase.com → Account → Access Tokens → Generate new token.
- `SITE_URL`: o endereço do passo 1.4.

Depois rode na pasta do projeto: **`npm run supabase:setup`**. Ele liga o código de 6 dígitos, aplica o e-mail estilizado,
configura o SMTP e o endereço do site, e mostra uma conferência no final.
O Gmail envia até ~500 e-mails por dia. Com domínio próprio, troque depois por Resend ou Brevo (mais volume e melhor entrega).

## 4. Webhooks (avisos automáticos)
- **LiveKit Cloud → Settings → Webhooks → Add**: `https://SEU-ENDERECO/api/webhooks/livekit/`
  (para a cobrança parar na hora se alguém fechar a aba).
- **PagBank**: o site já envia o endereço `https://SEU-ENDERECO/api/webhooks/pagbank/` em cada pedido.

## 5. Conferir depois de publicar
- `https://SEU-ENDERECO/api/health/` deve mostrar `{"ok":true}`.
- Cadastre uma conta com um e-mail de fora da equipe e confirme que o código chega.
- Faça uma consulta de teste por vídeo entre duas contas (cliente e Pai Vinny).
- Nos registros do Railway (**Deployments → View logs**), cerca de 5 minutos depois de ligar aparece `[backup] ... salvo no disco e no Supabase Storage`.

## Perfis de consultores
1. O consultor cria a conta escolhendo **Consultor** em /login/ e abre **Minha conta → Meu perfil público** (`/painel/perfil/`).
2. Preenche foto, capa, com o que trabalha, especialidades, frase de apresentação e biografia, e clica **Enviar para aprovação**.
3. Alguém da equipe (e-mail em `ADMIN_EMAILS`) entra no site e abre **`/admin/consultores/`**: aprova, pede ajustes (com observação) ou tira do ar.
4. Aprovado, o perfil aparece em /consultores/ e o consultor pode ficar online em /painel/ para receber consultas ao vivo.
- Preço por minuto: único para todos, em `lib/billing-config.ts` (`LIVE_RATE`).
- Fotos e capas ficam no Supabase Storage, bucket público `perfis` (criado sozinho no primeiro envio).

## Backup e restauração
- A cada 12 horas o banco é copiado para `/data/backups` (últimas 7) e para o **Supabase → Storage → bucket `backups`** (privado, últimas 30).
- Para restaurar: baixe o arquivo do bucket, pare o serviço, coloque-o no volume como `/data/accounts.sqlite` e ligue de novo.

## Limites desta opção
Um único servidor atende bem os primeiros milhares de clientes. Para crescer além disso (várias cópias do servidor),
o próximo passo é mover a carteira, os pedidos e as consultas para o Postgres do Supabase.
