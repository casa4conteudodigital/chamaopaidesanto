'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {Check, EyeOff, LoaderCircle, MessageSquareWarning, ExternalLink} from 'lucide-react';
import {useAuth, loginUrl} from './auth';
import {api} from './wallet';
import {statusLabel, type ProfileStatus} from '@/lib/profile-options';
import type {Consultant} from '@/lib/consultants';

type Item = {userId: string; slug: string; email: string | null; status: ProfileStatus; reviewNote: string | null; updatedAt: number; submittedAt: number | null; consultant: Consultant};
const when = (t: number) => new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(t);

export default function AdminProfiles() {
  const {user, ready} = useAuth();
  const [items, setItems] = useState<Item[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({}), [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const load = useCallback(() => api<{profiles: Item[]}>('/api/admin/consultores/').then(d => setItems(d.profiles)).catch(e => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);

  async function act(userId: string, action: 'approve' | 'reject' | 'hide') {
    setBusy(userId + action); setError('');
    try { setItems((await api<{profiles: Item[]}>('/api/admin/consultores/', {userId, action, note: notes[userId] || ''})).profiles); }
    catch (e) { setError((e as Error).message); }
    setBusy('');
  }

  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><h2>Entre com a conta da equipe</h2><button className="button primary" onClick={() => location.assign(loginUrl())}>Entrar</button></div>;
  if (error && !items) return <div className="wallet-empty"><h2>Área restrita</h2><p>{error}</p></div>;
  if (!items) return <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;

  const pending = items.filter(i => i.status === 'pending').length;
  const shown = filter === 'pending' ? items.filter(i => i.status === 'pending' || i.status === 'rejected') : items;
  return <div className="admin-profiles">
    <div className="filter-tabs" role="group" aria-label="Filtrar perfis">
      <button aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>Aguardando ({pending})</button>
      <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos ({items.length})</button>
    </div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {shown.length === 0 && <p className="panel-empty">Nenhum perfil aguardando aprovação.</p>}
    {shown.map(({userId, slug, email, status, reviewNote, updatedAt, consultant: c}) => <article key={userId} className={`admin-card ${status}`}>
      <div className="admin-cover">{c.coverImage && <img src={c.coverImage} alt=""/>}</div>
      <div className="admin-main">
        <span className="admin-photo">{c.image ? <img src={c.image} alt=""/> : c.initials}</span>
        <div>
          <span className={`order-tag ${status === 'approved' ? 'ok' : status === 'pending' ? 'wait' : ''}`}>{statusLabel[status]}</span>
          <h3>{c.name}</h3><p className="profile-role">{c.role || '—'}</p>
          <small>{email || 'e-mail não sincronizado'} · atualizado {when(updatedAt)}</small>
        </div>
      </div>
      <div className="chips">{c.specialties.map(s => <span key={s}>{s}</span>)}</div>
      <p><strong>{c.bio}</strong></p>
      <details><summary>Ler biografia completa</summary>{c.about.map(a => <p key={a}>{a}</p>)}<p><em>Idiomas: {c.languages}</em></p></details>
      {reviewNote && <blockquote>Observação enviada: {reviewNote}</blockquote>}
      <label className="field-label">Observação para o consultor (obrigatória para pedir ajustes)<textarea rows={2} maxLength={500} value={notes[userId] || ''} onChange={e => setNotes({...notes, [userId]: e.target.value})}/></label>
      <div className="button-row">
        {status !== 'approved' && <button className="button primary" disabled={!!busy} onClick={() => act(userId, 'approve')}><Check size={17}/>Aprovar e publicar</button>}
        <button className="button soft" disabled={!!busy} onClick={() => act(userId, 'reject')}><MessageSquareWarning size={17}/>Pedir ajustes</button>
        {status !== 'hidden' && <button className="button soft" disabled={!!busy} onClick={() => act(userId, 'hide')}><EyeOff size={17}/>Tirar do ar</button>}
        {status === 'approved' && <Link className="button soft" href={`/consultores/${slug}/`} target="_blank">Ver perfil <ExternalLink size={16}/></Link>}
      </div>
    </article>)}
  </div>;
}
