// Roda uma vez quando o servidor do site liga (somente no servidor Node.js, nunca no navegador).
// - Liga o relógio que cobra as consultas ao vivo por minuto, mesmo sem ninguém acessando.
// - Em produção, faz backup do banco local 5 minutos após ligar e depois a cada 12 horas.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Na Vercel o site só repassa os pedidos ao Render: relógio, conferências e backups rodam lá.
  if (process.env.VERCEL) return;
  const {ensureTicker} = await import('./lib/live');
  ensureTicker();
  // Perfis de contas apagadas saem do ar sozinhos (a cada hora).
  const {hideDeletedAccounts} = await import('./lib/profiles');
  setInterval(() => { hideDeletedAccounts().catch(e => console.error('[perfis] conferência falhou:', e instanceof Error ? e.message : e)); }, 3600_000).unref?.();

  if (process.env.NODE_ENV !== 'production' || process.env.BACKUP_DISABLED === '1') return;
  if (!process.env.AUTH_DATA_DIR) console.warn('[aviso] AUTH_DATA_DIR não definido: o banco local pode se perder a cada deploy. Use um disco persistente.');
  const {backupNow} = await import('./lib/backup');
  const run = () => backupNow()
    .then(r => console.log(`[backup] ${r.name} salvo${r.remote ? ' no disco e no Supabase Storage' : ' no disco'}.`))
    .catch(e => console.error('[backup] falhou:', e instanceof Error ? e.message : e));
  setTimeout(run, 5 * 60_000).unref?.();
  setInterval(run, 12 * 3600_000).unref?.();
}
