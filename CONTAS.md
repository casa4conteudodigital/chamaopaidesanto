# Contas: Supabase Auth com confirmação por código no e-mail

## Como funciona
1. A pessoa escolhe o perfil (cliente ou consultor) e preenche o cadastro em **/login/**.
2. O site cria o usuário no **Supabase Auth**. O Supabase envia um e-mail de boas-vindas com um **código de 6 dígitos**
   (modelo em `supabase/templates/confirmacao.html`).
3. A pessoa digita o código no site. A conta só é ativada depois disso.
   - Se tentar entrar antes de confirmar, o site envia um novo código e abre a mesma etapa.
   - "Reenviar código" fica disponível a cada 60 segundos.
4. Nome, tipo de conta, nascimento e gênero ficam na tabela `public.profiles`. O CPF nunca fica em texto puro:
   só um hash, para impedir duplicidade, e uma cópia criptografada com `AUTH_SECRET`.
   A tabela não tem acesso público: só o servidor do site, com a chave secreta, lê e grava.

As chaves do Supabase ficam só no servidor. O navegador fala apenas com `/api/auth/`.

## Configurar (uma vez)

### 1. Variáveis na Vercel (Project Settings > Environment Variables)
| Variável | Onde pegar |
|---|---|
| `SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `SUPABASE_ANON_KEY` | chave **anon** ou **publishable** |
| `SUPABASE_SERVICE_ROLE_KEY` | chave **service_role** ou **secret** (nunca divulgue) |
| `AUTH_SECRET` | gere com `openssl rand -base64 48`. **Não troque depois** (os CPFs ficariam ilegíveis) |
| `APP_ORIGIN` | `https://chamaopaidesanto.vercel.app` (ou o domínio definitivo) |

Depois de salvar, faça um novo deploy.

### 2. Banco, código por e-mail e modelo de e-mail
Rode, na pasta do projeto:
```
SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=xxxxxxxx SITE_URL=https://chamaopaidesanto.vercel.app \
node scripts/supabase-setup.mjs
```
- `SUPABASE_ACCESS_TOKEN`: supabase.com > Account > **Access Tokens** > Generate new token.
- `SUPABASE_PROJECT_REF`: o código na URL do painel (`supabase.com/dashboard/project/<ref>`).

O script cria a tabela `profiles`, liga a confirmação de e-mail (código de 6 dígitos, válido por 1 h)
e aplica o e-mail estilizado.

Se preferir fazer à mão, no painel do Supabase:
- **SQL Editor**: cole e rode `supabase/migrations/20261226000000_profiles.sql`.
- **Authentication > Sign In / Providers > Email**: ligue *Confirm email*.
- **Authentication > Emails > Confirm signup**: assunto `Seu código de confirmação · Chama o Pai`
  e cole o conteúdo de `supabase/templates/confirmacao.html`.
- **Authentication > URL Configuration**: *Site URL* = endereço do site (o logo do e-mail vem de lá).

### 3. Servidor de e-mail próprio (SMTP): obrigatório para clientes reais
O envio padrão do Supabase **só entrega para os e-mails da equipe do projeto** e poucas mensagens por hora.
Para que qualquer pessoa receba o código, configure um SMTP (ex.: Resend, Brevo, Amazon SES, ou o Gmail da casa
com "senha de app"). Pelo script:
```
... SMTP_HOST=smtp.resend.com SMTP_PORT=465 SMTP_USER=resend SMTP_PASS=re_... \
SMTP_FROM=contato@seudominio.com.br node scripts/supabase-setup.mjs
```
Ou no painel: **Authentication > Emails > SMTP Settings**.

## Testar localmente
Com a CLI do Supabase (Docker ou Podman), numa pasta com `supabase/` (migração e modelo):
`npx supabase start`. Ela mostra as chaves locais e a caixa de e-mails de teste em http://127.0.0.1:54324.
