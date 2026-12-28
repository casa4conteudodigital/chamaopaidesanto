#!/usr/bin/env node
// Configura o projeto Supabase do Chama o Pai pela API de gerenciamento:
//   1. cria a tabela public.profiles (supabase/migrations/*.sql);
//   2. liga a confirmação de e-mail por código de 6 dígitos;
//   3. aplica o e-mail estilizado de boas-vindas (supabase/templates/confirmacao.html);
//   4. (opcional) configura o SMTP próprio, necessário para enviar e-mails a qualquer pessoa.
//
// Uso (mais simples): preencha no .env.local SUPABASE_ACCESS_TOKEN, SITE_URL e as linhas SMTP_*, depois rode
//   npm run supabase:setup
// O código do projeto (SUPABASE_PROJECT_REF) é tirado do SUPABASE_URL. Também aceita tudo pela linha de comando:
//   SUPABASE_ACCESS_TOKEN=sbp_... SITE_URL=https://seu-site [SMTP_HOST=... SMTP_PORT=465 SMTP_USER=... SMTP_PASS=... SMTP_FROM=...] \
//   node scripts/supabase-setup.mjs
//
// SUPABASE_ACCESS_TOKEN: supabase.com > Account > Access Tokens (token pessoal, não é a chave do projeto).
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Também lê o .env.local (o que vier na linha de comando tem prioridade).
const env = {...process.env};
try {
  for (const line of readFileSync(join(root, '.env.local'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || env[m[1]]) continue;
    let v = m[2].trim();
    v = /^["']/.test(v) ? v.slice(1, v.indexOf(v[0], 1)) : v.replace(/\s+#.*$/, '').trim();
    if (v) env[m[1]] = v;
  }
} catch {}
if (!env.SUPABASE_PROJECT_REF && env.SUPABASE_URL) env.SUPABASE_PROJECT_REF = new URL(env.SUPABASE_URL).hostname.split('.')[0];
if (!env.SITE_URL && env.APP_ORIGIN && !/localhost/.test(env.APP_ORIGIN)) env.SITE_URL = env.APP_ORIGIN;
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
  mailer_subjects_recovery: 'Código para criar uma nova senha · Chama o Pai',
  mailer_templates_recovery_content: readFileSync(join(root, 'supabase/templates/recuperacao.html'), 'utf8'),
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
console.log('✓ Modelo de e-mail "Reset Password" (código para nova senha) aplicado.');
console.log(env.SMTP_HOST ? `✓ SMTP configurado (${env.SMTP_HOST}).` : '! SMTP não configurado: o Supabase só enviará e-mails para membros da equipe do projeto.');

const current = await api('GET', '/config/auth');
console.log('  Conferência:', {site_url: current.site_url, mailer_autoconfirm: current.mailer_autoconfirm, mailer_otp_length: current.mailer_otp_length, smtp_host: current.smtp_host || '(padrão do Supabase)'});
