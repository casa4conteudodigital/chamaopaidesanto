// Roda uma vez quando o servidor do site liga (somente no servidor Node.js, nunca no navegador).
// - Liga o relógio que cobra as consultas ao vivo por minuto, mesmo sem ninguém acessando.
// - Tira do ar, a cada hora, perfis de contas apagadas.
// - Em produção, faz backup dos dados (Postgres do Supabase → Storage) 5 minutos após ligar e depois a cada 12 horas.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Na Vercel o site só repassa os pedidos ao Render: relógio, conferências e backups rodam lá.
  if (process.env.VERCEL) return;
  const {databaseConfigured, db} = await import('./lib/db');
  if (!databaseConfigured()) {
    console.warn('[aviso] DATABASE_URL não definido: carteira, pagamentos e consultas ficam indisponíveis.');
    return;
  }
  // Cria as tabelas que faltarem já ao ligar (e mostra no log se a conexão falhar).
  db().then(() => console.log('[banco] conectado ao Postgres.'))
    .catch(e => console.error('[banco] falha ao conectar:', e instanceof Error ? e.message : e));

  const {ensureTicker} = await import('./lib/live');
  ensureTicker();
  const {hideDeletedAccounts} = await import('./lib/profiles');
  setInterval(() => { hideDeletedAccounts().catch(e => console.error('[perfis] conferência falhou:', e instanceof Error ? e.message : e)); }, 3600_000).unref?.();

  if (process.env.NODE_ENV !== 'production' || process.env.BACKUP_DISABLED === '1') return;
  const {backupNow} = await import('./lib/backup');
  const run = () => backupNow()
    .then(r => console.log(`[backup] ${r.name} salvo no Supabase Storage (${r.rows} registros).`))
    .catch(e => console.error('[backup] falhou:', e instanceof Error ? e.message : e));
  setTimeout(run, 5 * 60_000).unref?.();
  setInterval(run, 12 * 3600_000).unref?.();
}
