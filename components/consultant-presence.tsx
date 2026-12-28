'use client';
import {StatusDot, useLiveDirectory} from './live';

/** Indicador ao vivo: online, em atendimento ou offline (atualiza a cada 15s). */
export function LiveStatus({slug}: {slug: string}) {
  const dir = useLiveDirectory();
  const state = dir?.consultants.find(c => c.slug === slug)?.state;
  if (!dir) return <span className="live-dot offline" aria-hidden="true"><i/>…</span>;
  return <span role="status"><StatusDot state={state || 'offline'}/></span>;
}
