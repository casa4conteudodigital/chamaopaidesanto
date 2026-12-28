import type {CSSProperties} from 'react';
import {CalendarDays, Clock3, Sparkles, Sun} from 'lucide-react';
import type {PresenceStats} from '@/lib/profile-options';

const monthYear = (t: number) => new Intl.DateTimeFormat('pt-BR', {month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo'}).format(t);
const hours = (h: number) => h < 1 ? `${Math.round(h * 60)} min` : `${h.toLocaleString('pt-BR', {maximumFractionDigits: 1})} h`;

/** Quadro "Tempo na plataforma": desde quando, quanto e em que horários o consultor costuma ficar online. */
export default function PresencePanel({stats, own = false}: {stats: PresenceStats; own?: boolean}) {
  const empty = stats.hours30 === 0;
  const top = Math.max(1, ...stats.weekdays.map(d => d.share));
  return <section className="presence-panel" aria-labelledby="presence-title">
    <h2 id="presence-title">Tempo na plataforma</h2>
    <dl className="presence-facts">
      <div><CalendarDays aria-hidden="true"/><dt>Na plataforma desde</dt><dd>{stats.since ? monthYear(stats.since) : 'Chegou agora'}</dd></div>
      <div><Clock3 aria-hidden="true"/><dt>Online nos últimos 30 dias</dt><dd>{hours(stats.hours30)}{stats.activeDays30 > 0 && <small> em {stats.activeDays30} {stats.activeDays30 === 1 ? 'dia' : 'dias'}</small>}</dd></div>
      <div><Sun aria-hidden="true"/><dt>Costuma ficar online</dt><dd>{stats.usual || (own ? 'Aparece depois de algumas horas online' : 'Ainda sem horário definido')}</dd></div>
    </dl>
    {!empty && <>
      <h3>Por período do dia</h3>
      <ul className="presence-bars" aria-label="Tempo online por período do dia">
        {stats.periods.map(p => <li key={p.label}><span>{p.label}<small>{p.range}</small></span><b style={{'--w': `${p.share}%`} as CSSProperties}/><em>{p.share}%</em></li>)}
      </ul>
      <h3>Por dia da semana</h3>
      <ul className="presence-week" aria-label="Tempo online por dia da semana">
        {stats.weekdays.map(d => <li key={d.label} title={`${d.label}: ${d.share}%`}><b style={{'--h': `${Math.max(d.share / top * 100, 3)}%`} as CSSProperties}/><span>{d.label}</span><span className="sr-only">{d.share}%</span></li>)}
      </ul>
    </>}
    <p className="presence-note"><Sparkles aria-hidden="true"/>{own ? 'Calculado pelo tempo em que você fica online no painel (horário de Brasília).' : 'Calculado pelo tempo em que o consultor fica online no site (horário de Brasília).'}</p>
  </section>;
}
