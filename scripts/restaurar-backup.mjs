// Restaura um backup (.json.gz baixado do Supabase → Storage → bucket "backups") no banco do DATABASE_URL.
// ATENÇÃO: apaga os dados atuais do esquema "app" e coloca os do arquivo no lugar.
//
// Uso:  node --env-file=.env.local scripts/restaurar-backup.mjs caminho/do/arquivo.json.gz --confirmar
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import postgres from 'postgres';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('Informe o arquivo: node --env-file=.env.local scripts/restaurar-backup.mjs backup.json.gz --confirmar'); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL não definido.'); process.exit(1); }

const data = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
if (data.app !== 'chama-o-pai' || !data.tables) { console.error('Arquivo não parece um backup do Chama o Pai.'); process.exit(1); }
// Ordem: tabelas "pai" antes das que dependem delas.
const order = ['wallet_entries', 'payments', 'question_orders', 'questions', 'consultant_presence', 'live_sessions', 'live_messages', 'presence_time', 'consultant_profiles'];
console.log(`Backup de ${data.createdAt}:`);
for (const t of order) console.log(`  ${t}: ${(data.tables[t] || []).length} registros`);
if (flag !== '--confirmar') { console.log('\nNada foi alterado. Para restaurar de verdade, rode de novo com --confirmar no final.'); process.exit(0); }

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL, {prepare: false, ssl: local ? false : 'require', max: 1, onnotice: () => {}});
await sql.begin(async tx => {
  await tx.unsafe(`truncate ${order.map(t => 'app.' + t).join(', ')} cascade`);
  for (const t of order) {
    const rows = data.tables[t] || [];
    for (let i = 0; i < rows.length; i += 500) await tx`insert into ${tx('app.' + t)} ${tx(rows.slice(i, i + 500))}`;
  }
});
await sql.end();
console.log('\nRestaurado.');
