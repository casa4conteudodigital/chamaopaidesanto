'use client';
import {useState} from 'react';
import {consultants} from '@/lib/consultants';
import {ConsultantCard} from './common';
import {Reveal} from './motion';
export default function ConsultantsList(){const [specialty,setSpecialty]=useState('Todos');const list=consultants.filter(p=>specialty==='Todos'||p.specialties.includes(specialty));return <><div className="filter-tabs" role="group" aria-label="Filtrar por especialidade">{['Todos','Tarot','Astrologia','Búzios','Baralho Cigano'].map(s=><button key={s} onClick={()=>setSpecialty(s)} aria-pressed={s===specialty}>{s}</button>)}</div><p className="result-count" role="status">{list.length} {list.length===1?'perfil':'perfis'} · Perfis fictícios estão identificados como exemplo.</p><div className="consultant-grid">{list.map(p=><Reveal key={p.slug}><ConsultantCard person={p}/></Reveal>)}</div></>;}
