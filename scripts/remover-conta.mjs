#!/usr/bin/env node
// Remove uma conta do Chama o Pai pelo e-mail: o login no Supabase Auth, o perfil (nome, CPF protegido,
// nascimento) e as fotos do perfil de consultor. Depois disso, o e-mail e o CPF ficam livres para um cadastro novo.
//
// Uso (na pasta do projeto, com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local):
//   npm run conta:remover -- email@exemplo.com              → só mostra a conta encontrada
//   npm run conta:remover -- email@exemplo.com --confirmar  → apaga de verdade
//
// No servidor publicado, o perfil público de consultor dessa conta sai do ar sozinho em até 1 hora
// (ou na hora, quando alguém da equipe abrir /admin/consultores/).
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createClient} from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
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

const email = process.argv.slice(2).find(a => a.includes('@'))?.trim().toLowerCase();
const confirm = process.argv.includes('--confirmar');
if (!email) { console.error('Informe o e-mail: npm run conta:remover -- email@exemplo.com [--confirmar]'); process.exit(1); }
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) { console.error('Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local.'); process.exit(1); }

const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth: {persistSession: false, autoRefreshToken: false}});

let user;
for (let page = 1; !user; page++) {
  const {data, error} = await admin.auth.admin.listUsers({page, perPage: 1000});
  if (error) { console.error('Erro ao consultar o Supabase:', error.message); process.exit(1); }
  user = data.users.find(u => u.email?.toLowerCase() === email);
  if (data.users.length < 1000) break;
}
if (!user) { console.log(`Nenhuma conta com o e-mail ${email}. Nada a remover.`); process.exit(0); }

const {data: profile} = await admin.from('profiles').select('name, role, created_at').eq('id', user.id).maybeSingle();
console.log('Conta encontrada:');
console.log(`  e-mail:     ${user.email}`);
console.log(`  nome:       ${profile?.name ?? '(sem perfil)'}`);
console.log(`  tipo:       ${profile?.role ?? '?'}`);
console.log(`  criada em:  ${new Date(user.created_at).toLocaleString('pt-BR')}`);
console.log(`  confirmada: ${user.email_confirmed_at ? 'sim' : 'não'}`);

if (!confirm) {
  console.log('\nNada foi apagado. Para remover de verdade, rode de novo com --confirmar no final.');
  process.exit(0);
}

const {data: files} = await admin.storage.from('perfis').list(user.id);
if (files?.length) await admin.storage.from('perfis').remove(files.map(f => `${user.id}/${f.name}`));
const {error} = await admin.auth.admin.deleteUser(user.id);
if (error) { console.error('Não foi possível apagar:', error.message); process.exit(1); }
const {data: left} = await admin.from('profiles').select('id').eq('id', user.id).maybeSingle();
console.log(`\n✓ Conta ${email} removida${files?.length ? ` (e ${files.length} foto(s) do perfil)` : ''}.`);
console.log(left ? '! O perfil ainda aparece na tabela profiles. Confira no painel do Supabase.' : '✓ Perfil (nome, CPF, nascimento) apagado junto. E-mail e CPF livres para um cadastro novo.');
if (profile?.role === 'consultor') console.log('Lembrete: se era a conta do Pai Vinny, troque o e-mail em CONSULTANT_ACCOUNTS (pai-vinny=EMAIL-NOVO) no .env.local e no Railway.');
