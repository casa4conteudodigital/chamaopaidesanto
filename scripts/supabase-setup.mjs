#!/usr/bin/env node
// Configura o projeto Supabase do Chama o Pai pela API de gerenciamento:
//   1. cria a tabela public.profiles (supabase/migrations/*.sql);
//   2. liga a confirmação de e-mail por código de 6 dígitos;
//   3. aplica o e-mail estilizado de boas-vindas (supabase/templates/confirmacao.html);
//   4. (opcional) configura o SMTP próprio, necessário para enviar e-mails a qualquer pessoa.
//
// Uso:
//   SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=abcd1234 SITE_URL=https://chamaopaidesanto.vercel.app \
//   [SMTP_HOST=smtp.resend.com SMTP_PORT=465 SMTP_USER=resend SMTP_PASS=... SMTP_FROM=contato@seudominio.com.br] \
//   node scripts/supabase-setup.mjs
//
// SUPABASE_ACCESS_TOKEN: painel do Supabase > Account > Access Tokens (token pessoal, não é a chave do projeto).
// SUPABASE_PROJECT_REF: o código do projeto na URL do painel (supabase.com/dashboard/project/<ref>).
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const token = env.SUPABASE_ACCESS_TOKEN, ref = env.SUPABASE_PROJECT_REF;
const site = (env.SITE_URL || '').replace(/\/$/, '');
if (!token || !ref || !site) {
  console.error('Defina SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF e SITE_URL. Veja o cabeçalho deste arquivo.');
  process.exit(1);
}
const api = async (method, path, body) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    method, headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    body: body && JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
};

// 1. Tabelas
const dir = join(root, 'supabase/migrations');
for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  await api('POST', '/database/query', {query: readFileSync(join(dir, file), 'utf8')});
  console.log('✓ SQL aplicado:', file);
}

// 2 e 3. Confirmação por código + modelo de e-mail
const config = {
  site_url: site,
  uri_allow_list: `${site}/**`,
  external_email_enabled: true,
  mailer_autoconfirm: false,
  mailer_otp_length: 6,
  mailer_otp_exp: 3600,
  mailer_subjects_confirmation: 'Seu código de confirmação · Chama o Pai',
  mailer_templates_confirmation_content: readFileSync(join(root, 'supabase/templates/confirmacao.html'), 'utf8'),
};

// 4. SMTP próprio (sem ele, o Supabase só envia para os e-mails da equipe do projeto e poucas mensagens por hora).
if (env.SMTP_HOST) {
  for (const k of ['SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) if (!env[k]) { console.error(`Faltou ${k}.`); process.exit(1); }
  Object.assign(config, {
    smtp_host: env.SMTP_HOST, smtp_port: String(env.SMTP_PORT), smtp_user: env.SMTP_USER, smtp_pass: env.SMTP_PASS,
    smtp_admin_email: env.SMTP_FROM, smtp_sender_name: env.SMTP_SENDER_NAME || 'Chama o Pai',
    rate_limit_email_sent: Number(env.SMTP_RATE_PER_HOUR || 100),
  });
}

await api('PATCH', '/config/auth', config);
console.log('✓ Confirmação de e-mail por código ligada (6 dígitos, válido por 1 hora).');
console.log('✓ Modelo de e-mail "Confirm signup" aplicado.');
console.log(env.SMTP_HOST ? `✓ SMTP configurado (${env.SMTP_HOST}).` : '! SMTP não configurado: o Supabase só enviará e-mails para membros da equipe do projeto.');

const current = await api('GET', '/config/auth');
console.log('  Conferência:', {site_url: current.site_url, mailer_autoconfirm: current.mailer_autoconfirm, mailer_otp_length: current.mailer_otp_length, smtp_host: current.smtp_host || '(padrão do Supabase)'});
