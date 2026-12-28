'use client';
import {useState} from 'react';
import type {Consultant} from '@/lib/consultants';
import {ConsultantCard} from './common';
import {useLiveDirectory} from './live';
import {Reveal} from './motion';

const order = {online: 0, busy: 1, offline: 2} as const;

export default function ConsultantsList({people}: {people: Consultant[]}) {
  const [specialty, setSpecialty] = useState('Todos');
  const dir = useLiveDirectory();
  const stateOf = (slug: string) => dir?.consultants.find(c => c.slug === slug)?.state;
  // Filtros: só as especialidades que algum consultor oferece, das mais comuns para as menos comuns.
  const counts = new Map<string, number>();
  for (const p of people) for (const s of p.specialties) counts.set(s, (counts.get(s) || 0) + 1);
  const tabs = ['Todos', ...[...counts].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 8)];
  const list = people
    .filter(p => specialty === 'Todos' || p.specialties.includes(specialty))
    .sort((a, b) => order[stateOf(a.slug) || 'offline'] - order[stateOf(b.slug) || 'offline']);
  const online = people.filter(p => stateOf(p.slug) === 'online').length;
  return <>
    <div className="filter-tabs" role="group" aria-label="Filtrar por especialidade">{tabs.map(s => <button key={s} onClick={() => setSpecialty(s)} aria-pressed={s === specialty}>{s}</button>)}</div>
    <p className="result-count" role="status">{list.length} {list.length === 1 ? 'perfil' : 'perfis'}{dir ? ` · ${online} online agora` : ''}</p>
    <div className="consultant-grid">{list.map(p => <Reveal key={p.slug}><ConsultantCard person={p} state={stateOf(p.slug)}/></Reveal>)}</div>
  </>;
}
