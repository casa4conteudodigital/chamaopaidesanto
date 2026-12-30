// Backup dos dados do site (carteira, pagamentos, pedidos, consultas ao vivo e perfis), esquema "app" do Postgres.
//
// O plano gratuito do Supabase não guarda backups para baixar; por isso o site faz o próprio:
// uma cópia consistente de todas as tabelas (uma única leitura, dentro de uma transação somente leitura)
// vira um arquivo JSON compactado (.json.gz) enviado ao Storage do Supabase, no bucket privado "backups"
// (últimas REMOTE_KEEP cópias).
import {gzipSync} from 'node:zlib';
import {db} from './db';
import {adminClient, supabaseConfigured} from './supabase';

const BUCKET = 'backups';
const REMOTE_KEEP = 30;
const TABLES = [
  'wallet_entries', 'payments', 'question_orders', 'questions', 'consultant_presence',
  'live_sessions', 'live_messages', 'presence_time', 'consultant_profiles',
] as const;

/** Lê todas as tabelas de uma vez, como estavam no mesmo instante. */
export async function exportData() {
  const sql = await db();
  const tables: Record<string, unknown[]> = {};
  await sql.begin('isolation level repeatable read read only', async tx => {
    for (const t of TABLES) tables[t] = [...await tx`select * from ${tx('app.' + t)}`];
  });
  return {app: 'chama-o-pai', version: 1, createdAt: new Date().toISOString(), tables};
}

export async function backupNow() {
  if (!supabaseConfigured()) throw new Error('Supabase não configurado: sem onde guardar o backup.');
  const data = await exportData();
  const name = `chama-o-pai-${data.createdAt.replace(/[:.]/g, '-')}.json.gz`;
  const body = gzipSync(Buffer.from(JSON.stringify(data)));

  const storage = adminClient().storage;
  await storage.createBucket(BUCKET, {public: false}).catch(() => {}); // já existe: segue
  const {error} = await storage.from(BUCKET).upload(name, body, {contentType: 'application/gzip', upsert: true});
  if (error) throw new Error(`envio ao Supabase Storage falhou: ${error.message}`);

  const {data: list} = await storage.from(BUCKET).list('', {limit: 1000, sortBy: {column: 'name', order: 'asc'}});
  const files = (list || []).map(f => f.name).filter(n => n.startsWith('chama-o-pai-'));
  const extra = files.slice(0, Math.max(0, files.length - REMOTE_KEEP));
  if (extra.length) await storage.from(BUCKET).remove(extra);
  const rows = Object.values(data.tables).reduce((n, t) => n + t.length, 0);
  return {name, rows, bytes: body.length};
}
