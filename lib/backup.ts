// Backup do banco local (carteira, pedidos e consultas ao vivo).
//
// Uma cópia consistente é feita com VACUUM INTO (funciona com o site no ar) e:
//   1. fica no próprio disco, em <AUTH_DATA_DIR>/backups (últimas LOCAL_KEEP cópias);
//   2. é enviada para o Storage do Supabase, no bucket privado "backups" (últimas REMOTE_KEEP cópias),
//      para que exista uma cópia fora do servidor caso o disco seja perdido.
import {mkdirSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import {db} from './auth-server';
import {adminClient, supabaseConfigured} from './supabase';

const BUCKET = 'backups';
const LOCAL_KEEP = 7;
const REMOTE_KEEP = 30;

const dataDir = () => process.env.AUTH_DATA_DIR || path.join(process.cwd(), 'data');

export async function backupNow() {
  const dir = path.join(dataDir(), 'backups');
  mkdirSync(dir, {recursive: true, mode: 0o700});
  const name = `chama-o-pai-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
  const file = path.join(dir, name);
  db().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);

  const local = readdirSync(dir).filter(f => f.endsWith('.sqlite')).sort();
  for (const old of local.slice(0, Math.max(0, local.length - LOCAL_KEEP))) rmSync(path.join(dir, old), {force: true});

  let remote = false;
  if (supabaseConfigured()) {
    const storage = adminClient().storage;
    await storage.createBucket(BUCKET, {public: false}).catch(() => {}); // já existe: segue
    const {error} = await storage.from(BUCKET).upload(name, readFileSync(file), {contentType: 'application/vnd.sqlite3', upsert: true});
    if (error) throw new Error(`Backup salvo no disco, mas o envio ao Supabase falhou: ${error.message}`);
    remote = true;
    const {data} = await storage.from(BUCKET).list('', {limit: 1000, sortBy: {column: 'name', order: 'asc'}});
    const files = (data || []).map(f => f.name).filter(n => n.endsWith('.sqlite'));
    const extra = files.slice(0, Math.max(0, files.length - REMOTE_KEEP));
    if (extra.length) await storage.from(BUCKET).remove(extra);
  }
  return {name, remote};
}
