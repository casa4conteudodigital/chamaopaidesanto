'use client';
import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import Link from 'next/link';
import {Camera, ImagePlus, LoaderCircle, Send, Save, ExternalLink, CheckCircle2, Clock, AlertCircle, EyeOff} from 'lucide-react';
import {useAuth} from './auth';
import {api} from './wallet';
import PresencePanel from './presence-panel';
import {roleOptions, specialtyOptions, PROFILE_LIMITS as L, statusLabel, type ProfileStatus, type PresenceStats} from '@/lib/profile-options';

type Profile = {
  slug: string | null; status: ProfileStatus; reviewNote: string | null; linked: boolean;
  name: string; title: string; roles: string[]; specialties: string[]; bio: string; about: string; languages: string;
  photoUrl: string | null; coverUrl: string | null; updatedAt: number | null;
};
type Data = {profile: Profile; stats: PresenceStats | null};
const statusIcon = {draft: Save, pending: Clock, approved: CheckCircle2, rejected: AlertCircle, hidden: EyeOff};

export default function ProfileEditor() {
  const {user, ready} = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [saved, setSaved] = useState('');
  const photoInput = useRef<HTMLInputElement>(null), coverInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user?.role !== 'consultor') return;
    api<Data>('/api/consultor/perfil/').then(d => { setData(d); setForm(d.profile); }).catch(e => setError(e.message));
  }, [user]);

  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><h2>Entre como consultor</h2><button className="button primary" onClick={() => location.assign('/login/?perfil=consultor&next=/painel/perfil/')}>Entrar</button></div>;
  if (user.role !== 'consultor') return <div className="wallet-empty"><h2>Área exclusiva de consultores</h2><p>Para conversar com um consultor, escolha uma consulta.</p><Link className="button primary" href="/consultas/">Ver consultas</Link></div>;
  if (!form || !data) return <div className="wallet-loading">{error || <><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</>}</div>;

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => { setForm({...form, [k]: v}); setSaved(''); };
  const toggle = (k: 'roles' | 'specialties', v: string, max: number) => {
    const has = form[k].includes(v);
    if (!has && form[k].length >= max) { setError(`Escolha no máximo ${max}.`); return; }
    setError(''); set(k, has ? form[k].filter(x => x !== v) : [...form[k], v]);
  };

  async function save(submit: boolean) {
    setBusy(submit ? 'submit' : 'save'); setError(''); setSaved('');
    try {
      const d = await api<Data>('/api/consultor/perfil/', {...form, submit});
      setData(d); setForm(d.profile);
      setSaved(d.profile.status === 'approved' ? 'Perfil salvo e publicado.' : submit ? 'Perfil enviado! A equipe vai analisar e avisar você.' : 'Rascunho salvo.');
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  }

  async function upload(kind: 'foto' | 'capa', e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > L.imageBytes) { setError('Imagem grande demais. Envie até 8 MB.'); return; }
    setBusy(kind); setError(''); setSaved('');
    try {
      const r = await fetch(`/api/consultor/perfil/imagem/?tipo=${kind}`, {method: 'POST', headers: {'Content-Type': file.type || 'application/octet-stream'}, body: file});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Não foi possível enviar a imagem.');
      setForm(f => f && {...f, photoUrl: d.profile.photoUrl, coverUrl: d.profile.coverUrl, slug: d.profile.slug, status: d.profile.status});
      setData(x => x && {...x, profile: d.profile});
      setSaved(kind === 'foto' ? 'Foto de perfil atualizada.' : 'Capa atualizada.');
    } catch (err) { setError((err as Error).message); }
    setBusy('');
  }

  const st = data.profile.status, Icon = statusIcon[st];
  const live = st === 'approved';
  const count = (v: string, [min, max]: readonly [number, number]) => <small className={v.length && v.length < min ? 'warn' : ''}>{v.length}/{max}{min ? ` · mínimo ${min}` : ''}</small>;

  return <div className="profile-editor">
    <div className={`profile-state ${st}`} role="status">
      <Icon aria-hidden="true"/>
      <div><strong>{statusLabel[st]}</strong>
        <span>{st === 'draft' ? 'Preencha seu perfil e envie para a equipe aprovar. Só depois ele aparece para os clientes.'
          : st === 'pending' ? 'Recebemos seu perfil. Você pode continuar ajustando enquanto a equipe analisa.'
          : st === 'approved' ? 'Seu perfil está no ar. As mudanças que você salvar aparecem na hora.'
          : st === 'rejected' ? 'A equipe pediu alguns ajustes antes de publicar:'
          : 'A equipe tirou seu perfil do ar. Fale com a equipe para entender o motivo.'}</span>
        {st === 'rejected' && data.profile.reviewNote && <blockquote>{data.profile.reviewNote}</blockquote>}
      </div>
      {live && data.profile.slug && <Link className="button soft" href={`/consultores/${data.profile.slug}/`} target="_blank">Ver meu perfil <ExternalLink size={16}/></Link>}
    </div>

    <section className="editor-media" aria-label="Imagens do perfil">
      <div className="editor-cover">
        {form.coverUrl ? <img src={form.coverUrl} alt="Capa do perfil"/> : <span>Sua imagem de capa aparece aqui<br/><small>Formato largo, como uma paisagem (1600 × 560)</small></span>}
        <button type="button" className="button soft" onClick={() => coverInput.current?.click()} disabled={!!busy}>{busy === 'capa' ? <LoaderCircle className="auth-spin"/> : <ImagePlus size={17}/>}{form.coverUrl ? 'Trocar capa' : 'Adicionar capa'}</button>
        <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/avif" hidden onChange={e => upload('capa', e)}/>
      </div>
      <div className="editor-avatar">
        <span className="editor-avatar-img">{form.photoUrl ? <img src={form.photoUrl} alt="Sua foto de perfil"/> : <Camera aria-hidden="true"/>}</span>
        <div><strong>Foto de perfil{!data.profile.linked && ' *'}</strong><small>Rosto bem iluminado, de frente. JPG, PNG ou WebP até 8 MB.</small>
          <button type="button" className="button soft" onClick={() => photoInput.current?.click()} disabled={!!busy}>{busy === 'foto' ? <LoaderCircle className="auth-spin"/> : <Camera size={17}/>}{form.photoUrl ? 'Trocar foto' : 'Enviar foto'}</button>
        </div>
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/avif" hidden onChange={e => upload('foto', e)}/>
      </div>
    </section>

    <form className="editor-form" onSubmit={e => { e.preventDefault(); save(true); }}>
      <label className="field-label">Nome no perfil *<input value={form.name} maxLength={L.name[1]} onChange={e => set('name', e.target.value)} placeholder="Ex.: Mãe Joana de Oxum"/>{count(form.name, L.name)}</label>

      <fieldset className="editor-chips"><legend>Com o que você trabalha * <small>até {L.roles}</small></legend>
        {roleOptions.map(r => <label key={r} className={form.roles.includes(r) ? 'on' : ''}><input type="checkbox" checked={form.roles.includes(r)} onChange={() => toggle('roles', r, L.roles)}/>{r}</label>)}
      </fieldset>
      <label className="field-label">Como quer ser apresentado (opcional)<input value={form.title} maxLength={L.title[1]} onChange={e => set('title', e.target.value)} placeholder="Ex.: Mãe de santo há 25 anos, taróloga e astróloga"/><small>Se ficar em branco, mostramos o que você marcou acima.</small></label>

      <fieldset className="editor-chips"><legend>Especialidades * <small>até {L.specialties} · o cliente escolhe uma delas ao iniciar a consulta</small></legend>
        {specialtyOptions.map(s => <label key={s} className={form.specialties.includes(s) ? 'on' : ''}><input type="checkbox" checked={form.specialties.includes(s)} onChange={() => toggle('specialties', s, L.specialties)}/>{s}</label>)}
      </fieldset>

      <label className="field-label">Frase de apresentação *<input value={form.bio} maxLength={L.bio[1]} onChange={e => set('bio', e.target.value)} placeholder="Aparece no cartão da lista de consultores"/>{count(form.bio, L.bio)}</label>
      <label className="field-label">Biografia *<textarea value={form.about} rows={9} maxLength={L.about[1]} onChange={e => set('about', e.target.value)} placeholder={'Conte sua caminhada espiritual, sua tradição, há quanto tempo atende e como é a sua consulta.\n\nDeixe uma linha em branco para separar parágrafos.'}/>{count(form.about, L.about)}</label>
      <label className="field-label">Idiomas<input value={form.languages} maxLength={L.languages[1]} onChange={e => set('languages', e.target.value)} placeholder="Ex.: Português e espanhol"/></label>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {saved && <p className="auth-note" role="status">{saved}</p>}
      <div className="button-row">
        {!live && <button type="button" className="button soft" onClick={() => save(false)} disabled={!!busy}>{busy === 'save' ? <LoaderCircle className="auth-spin"/> : <Save size={17}/>}Salvar rascunho</button>}
        <button type="submit" className="button primary" disabled={!!busy || st === 'hidden'}>{busy === 'submit' ? <LoaderCircle className="auth-spin"/> : <Send size={17}/>}{live ? 'Salvar alterações' : st === 'pending' ? 'Atualizar envio' : data.profile.linked ? 'Salvar e publicar' : 'Enviar para aprovação'}</button>
      </div>
    </form>

    {data.stats && <PresencePanel stats={data.stats} own/>}
  </div>;
}
