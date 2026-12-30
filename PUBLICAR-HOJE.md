# Publicação (Render como servidor, Vercel só repassa o domínio)

O site roda como **um servidor Node ligado o tempo todo** (Render, plano Starter).
Contas, carteira, pagamentos, pedidos, consultas ao vivo e perfis ficam no **Supabase** (Postgres, esquema `app`),
então o servidor **não precisa de disco**: deploy, reinício ou troca de servidor não apagam nada.
A Vercel serve o domínio e repassa tudo ao Render (`next.config.ts`).

## 0. Banco de dados (uma vez)
1. Supabase → botão **Connect** (topo da página) → **Session pooler** → copie a URI.
2. Troque `[YOUR-PASSWORD]` pela senha do banco (Project Settings → Database → *Reset database password*, se não lembrar).
3. Essa linha é o `DATABASE_URL`: coloque no `.env.local` e nas variáveis do Render.
As tabelas são criadas sozinhas quando o site liga (arquivo `supabase/migrations/20261230000000_app_data.sql`).

Arquivos que preparam isso: `Dockerfile`, `railway.json` (1 cópia do servidor, verificação em `/api/health/`)
e `instrumentation.ts` (relógio da cobrança por minuto + backup automático).

## 1. Criar o serviço
1. Crie a conta em **railway.com** e assine o plano **Hobby** (US$ 5/mês, necessário para volume e uso contínuo).
2. **New Project → Deploy from GitHub repo →** `casa4conteudodigital/chamaopaidesanto`
   (o código precisa estar enviado ao GitHub). O Railway encontra o `Dockerfile` sozinho.
4. **Settings → Networking → Generate Domain** (porta **3000**). Anote o endereço, ex.: `https://chamaopai.up.railway.app`.
   Domínio próprio: **Custom Domain**, e crie no seu DNS o registro CNAME que o Railway mostrar.


## Alternativa: Render (no lugar do Railway)
1. **render.com → New → Blueprint** → escolha o repositório. O arquivo `render.yaml` já cria o serviço com o `Dockerfile`,
   e a verificação em `/api/health/` (plano **Starter**: o gratuito dorme após 15 min sem visitas e atrasa o relógio das consultas).
2. A Render pede os valores das variáveis: copie do `.env.local`. `APP_ORIGIN` = o endereço `https://….onrender.com`
   (ou o domínio próprio), sem barra no final.
3. Mudou uma variável depois? **Environment → Save, rebuild and deploy**.

**A Vercel não roda o servidor**: ela só repassa os pedidos ao Render (o relógio da cobrança por minuto precisa ficar ligado).

## 2. Variáveis (aba **Variables → Raw Editor**)
Copie do `.env.local`, trocando o que está indicado:
```
DATABASE_URL=postgresql://...    (passo 0)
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
Salve: a hospedagem publica de novo sozinha.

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
- Nos registros do Railway (**Deployments → View logs**), cerca de 5 minutos depois de ligar aparece `[banco] conectado ao Postgres.` e, cerca de 5 minutos depois, `[backup] ... salvo no Supabase Storage`.

## Perfis de consultores
1. O consultor cria a conta escolhendo **Consultor** em /login/ e abre **Minha conta → Meu perfil público** (`/painel/perfil/`).
2. Preenche foto, capa, com o que trabalha, especialidades, frase de apresentação e biografia, e clica **Enviar para aprovação**.
3. Alguém da equipe (e-mail em `ADMIN_EMAILS`) entra no site e abre **`/admin/consultores/`**: aprova, pede ajustes (com observação) ou tira do ar.
4. Aprovado, o perfil aparece em /consultores/ e o consultor pode ficar online em /painel/ para receber consultas ao vivo.
- Preço por minuto: único para todos, em `lib/billing-config.ts` (`LIVE_RATE`).
- Fotos e capas ficam no Supabase Storage, bucket público `perfis` (criado sozinho no primeiro envio).

## Backup e restauração
- A cada 12 horas os dados do esquema `app` são copiados para o **Supabase → Storage → bucket `backups`** (privado, últimas 30), em `.json.gz`.
  (O plano gratuito do Supabase não guarda backups para baixar; no plano Pro há também os backups diários do próprio Supabase.)
- Para restaurar: baixe o arquivo do bucket e rode `node --env-file=.env.local scripts/restaurar-backup.mjs ARQUIVO.json.gz`
  (mostra o conteúdo); para gravar de verdade, repita com `--confirmar` no final. Isso substitui os dados atuais.
- As contas (Supabase Auth e `profiles`) não entram nesse arquivo: ficam no Supabase.

## Limites desta opção
Os dados já estão no Postgres, com travas que impedem gastar o mesmo saldo duas vezes (mesmo com vários servidores).
O relógio da cobrança por minuto roda em cada servidor; com uma cópia só (o padrão), tudo funciona como está.
