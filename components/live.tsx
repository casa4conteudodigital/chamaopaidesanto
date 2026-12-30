'use client';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {Room, RoomEvent, Track, ConnectionState, type RemoteTrack} from 'livekit-client';
import {Mic, MicOff, Video as VideoIcon, VideoOff, PhoneOff, Send, Wallet, LoaderCircle, MessageCircle, Phone, Clock, Check, X, Radio, ArrowRight, AlertTriangle} from 'lucide-react';
import {useAuth, loginUrl} from './auth';
import {api, NEXT_KEY} from './wallet';
import {cents, liveModes, LIVE_MIN_START_MINUTES, type LiveMode} from '@/lib/billing-config';

type Message = {id: string; author: 'cliente' | 'consultor'; body: string; created_at: number};
type Session = {
  id: string; side: 'cliente' | 'consultor'; status: 'requested' | 'accepted' | 'active' | 'ended' | 'declined' | 'cancelled' | 'expired';
  mode: LiveMode; topic: string; rate: number; consultant: string; clientName?: string; createdAt: number; startedAt: number | null;
  endedAt: number | null; endReason: string | null; billedMinutes: number; total: number; balance?: number; minutesLeft?: number; unlimited?: boolean;
  lowBalance: boolean; requestTimeout: number; serverNow: number; livekit: boolean; messages: Message[];
};
type Directory = {consultants: {slug: string; name: string; rate: number; state: 'online' | 'busy' | 'offline'}[]; open: string | null};

const stateLabel = {online: 'Online agora', busy: 'Em atendimento', offline: 'Offline'} as const;
const modeIcon = {chat: MessageCircle, voz: Phone, video: VideoIcon} as const;
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export function StatusDot({state}: {state: 'online' | 'busy' | 'offline'}) {
  return <span className={`live-dot ${state}`}><i aria-hidden="true"/>{stateLabel[state]}</span>;
}

/** Disponibilidade ao vivo dos consultores (atualiza a cada 15s). */
export function useLiveDirectory() {
  const [dir, setDir] = useState<Directory | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api<Directory>('/api/live/').then(d => alive && setDir(d)).catch(() => {});
    // Só atualiza com a aba à vista; ao voltar para a aba, atualiza na hora.
    const visible = () => { if (document.visibilityState === 'visible') load(); };
    load(); const t = setInterval(visible, 15000);
    document.addEventListener('visibilitychange', visible);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', visible); };
  }, []);
  return dir;
}

/** Etapa final da consulta por minuto: confere disponibilidade e saldo e inicia a chamada. */
export function LiveCheckout({consultant, mode, topic, whatsappHref}: {consultant: string; mode: LiveMode; topic: string; whatsappHref?: string}) {
  const {user, ready} = useAuth();
  const dir = useLiveDirectory();
  const [balance, setBalance] = useState<number | null>(null), [unlimited, setUnlimited] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (user?.role === 'cliente') api<{balance: number; unlimited?: boolean}>('/api/wallet/?resumo=1').then(d => { setBalance(d.balance); setUnlimited(Boolean(d.unlimited)); }).catch(() => setBalance(0)); }, [user]);
  const info = dir?.consultants.find(c => c.slug === consultant);

  async function start() {
    setBusy(true); setError('');
    try { const {id} = await api<{id: string}>('/api/live/', {consultant, mode, topic}); location.assign(`/sala/${id}/`); }
    catch (e) {
      const err = e as Error & {code?: string};
      if (err.code?.startsWith('open:')) { location.assign(`/sala/${err.code.slice(5)}/`); return; }
      setError(err.message); setBusy(false);
    }
  }
  function topUp() { sessionStorage.setItem(NEXT_KEY, location.pathname); location.assign('/carteira/'); }

  if (!ready || !dir) return <div className="checkout-box"><LoaderCircle className="auth-spin" aria-hidden="true"/></div>;
  if (!info) return <div className="editorial-note">Este consultor ainda não atende ao vivo pelo site.{whatsappHref && <> <a className="inline-link" href={whatsappHref} target="_blank" rel="noopener noreferrer">Falar pelo WhatsApp</a></>}</div>;
  if (!user) return <div className="checkout-box"><div className="checkout-line"><span>Valor</span><strong>{cents(info.rate)} / min</strong></div><StatusDot state={info.state}/><button className="button primary full" onClick={() => location.assign(loginUrl())}>Entrar para continuar <ArrowRight size={17}/></button></div>;
  if (user.role !== 'cliente') return <div className="editorial-note">Você entrou como consultor. Para contratar, use uma conta de cliente.</div>;
  if (dir.open) return <div className="checkout-box"><p>Você já tem uma consulta em andamento.</p><Link className="button primary full" href={`/sala/${dir.open}/`}>Voltar para a sala <ArrowRight size={17}/></Link></div>;

  const need = info.rate * LIVE_MIN_START_MINUTES, enough = unlimited || (balance !== null && balance >= need);
  return <div className="checkout-box">
    <div className="checkout-line"><span>{info.name}</span><StatusDot state={info.state}/></div>
    <div className="checkout-line"><span>Valor por minuto</span><strong>{cents(info.rate)}</strong></div>
    <div className="checkout-line"><span><Wallet size={18} aria-hidden="true"/>Seu saldo</span><strong>{unlimited ? 'Ilimitado' : balance === null ? '…' : cents(balance)}</strong></div>
    {unlimited
      ? <div className="checkout-line total"><span>Conta da equipe</span><strong>Sem cobrança</strong></div>
      : balance !== null && <div className="checkout-line total"><span>Tempo disponível</span><strong>{Math.floor(balance / info.rate)} min</strong></div>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    {info.state !== 'online'
      ? <><p className="live-note">{info.state === 'busy' ? `${info.name} está em atendimento. A disponibilidade atualiza sozinha aqui.` : `${info.name} está offline agora. Você pode combinar um horário pelo WhatsApp.`}</p>
          {whatsappHref && info.state === 'offline' && <a className="button soft full" href={whatsappHref} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/>Combinar horário</a>}</>
      : balance !== null && !enough
        ? <button className="button gold full" onClick={topUp}><Wallet size={18}/>Adicionar créditos (mínimo de {LIVE_MIN_START_MINUTES} min: {cents(need)})</button>
        : <button className="button primary full live-call" onClick={start} disabled={busy || balance === null}>{busy ? <><LoaderCircle className="auth-spin" size={18}/>Chamando…</> : <><Radio size={18}/>Iniciar consulta agora</>}</button>}
    <p className="caption">A cobrança começa só quando vocês dois estiverem conectados e é feita por minuto iniciado. Você pode encerrar quando quiser; se o saldo acabar, a consulta termina automaticamente.</p>
  </div>;
}

/** Sala da consulta ao vivo, para cliente e consultor. */
export function LiveRoom({id}: {id: string}) {
  const {user, ready} = useAuth();
  const [s, setS] = useState<Session | null>(null), [error, setError] = useState(''), [mediaError, setMediaError] = useState('');
  const [messages, setMessages] = useState<Message[]>([]), [text, setText] = useState(''), [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false), [otherHere, setOtherHere] = useState(false), [mic, setMic] = useState(true), [cam, setCam] = useState(true);
  const [now, setNow] = useState(Date.now()), [offset, setOffset] = useState(0);
  const roomRef = useRef<Room | null>(null), remoteVideo = useRef<HTMLVideoElement>(null), localVideo = useRef<HTMLVideoElement>(null), audioBox = useRef<HTMLDivElement>(null), chatEnd = useRef<HTMLDivElement>(null);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  const merge = useCallback((list: Message[]) => setMessages(prev => {
    const map = new Map(prev.map(m => [m.id, m])); list.forEach(m => map.set(m.id, m));
    return [...map.values()].sort((a, b) => a.created_at - b.created_at);
  }), []);
  const apply = useCallback((v: Session) => { setS(v); setOffset(v.serverNow - Date.now()); merge(v.messages); }, [merge]);

  const open = s && (s.status === 'requested' || s.status === 'accepted' || s.status === 'active');
  const inCall = s && (s.status === 'accepted' || s.status === 'active');

  // Primeira carga
  useEffect(() => { if (user) api<{session: Session}>(`/api/live/${id}/`).then(d => apply(d.session)).catch(e => setError(e.message)); }, [user, id, apply]);

  // Sinal de vida + atualização do estado (mais rápido enquanto chama/conecta)
  const connectedRef = useRef(false); connectedRef.current = connected;
  useEffect(() => {
    if (!user || !open) return;
    const fast = s?.status !== 'active';
    const beat = () => {
      const ok = s!.mode === 'chat' ? document.visibilityState === 'visible' || connectedRef.current : connectedRef.current;
      api<{session: Session}>(`/api/live/${id}/`, {action: 'heartbeat', connected: s!.status === 'requested' ? true : ok}).then(d => apply(d.session)).catch(() => {});
    };
    beat(); const t = setInterval(beat, fast ? 3000 : 8000);
    return () => clearInterval(t);
  }, [user, id, open, s?.status, s?.mode, apply]); // eslint-disable-line react-hooks/exhaustive-deps

  // Relógio da tela
  useEffect(() => { if (!open) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [open]);

  // Conexão com o LiveKit (chat usa só os dados; voz/vídeo publicam áudio e câmera)
  useEffect(() => {
    if (!inCall || !s?.livekit || roomRef.current) return;
    let cancelled = false;
    const room = new Room({adaptiveStream: true, dynacast: true});
    roomRef.current = room;
    const sync = () => { setConnected(room.state === ConnectionState.Connected); setOtherHere(room.remoteParticipants.size > 0); };
    room.on(RoomEvent.ConnectionStateChanged, sync).on(RoomEvent.ParticipantConnected, sync).on(RoomEvent.ParticipantDisconnected, sync)
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Video && remoteVideo.current) { track.attach(remoteVideo.current); setHasRemoteVideo(true); }
        if (track.kind === Track.Kind.Audio) audioBox.current?.appendChild(track.attach());
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => { track.detach().forEach(el => { if (el !== remoteVideo.current) el.remove(); }); if (track.kind === Track.Kind.Video) setHasRemoteVideo(false); })
      .on(RoomEvent.DataReceived, (payload: Uint8Array) => {
        try { const d = JSON.parse(new TextDecoder().decode(payload)); if (d.type === 'msg' && d.message?.id) merge([d.message]); } catch {}
      });
    (async () => {
      try {
        const {url, token} = await api<{url: string; token: string}>(`/api/live/${id}/`, {action: 'token'});
        if (cancelled) return;
        await room.connect(url, token);
        sync();
        if (s.mode !== 'chat') {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            if (s.mode === 'video') {
              await room.localParticipant.setCameraEnabled(true);
              const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
              if (pub?.track && localVideo.current) pub.track.attach(localVideo.current);
            }
          } catch { setMediaError(s.mode === 'video' ? 'Permita o acesso à câmera e ao microfone no navegador para ser visto e ouvido.' : 'Permita o acesso ao microfone no navegador para ser ouvido.'); }
        }
      } catch (e) { if (!cancelled) setMediaError((e as Error).message || 'Não foi possível conectar à chamada.'); }
    })();
    return () => { cancelled = true; };
  }, [inCall, s?.livekit, s?.mode, id, merge]); // eslint-disable-line react-hooks/exhaustive-deps

  // Encerrou: desconecta
  useEffect(() => { if (s && !open && roomRef.current) { roomRef.current.disconnect(); roomRef.current = null; setConnected(false); } }, [s, open]);
  useEffect(() => () => { roomRef.current?.disconnect(); }, []);
  useEffect(() => { chatEnd.current?.parentElement?.scrollTo({top: 1e9}); }, [messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim(); if (!body) return;
    setSending(true);
    try {
      const {message} = await api<{message: Message}>(`/api/live/${id}/`, {action: 'message', text: body});
      merge([message]); setText('');
      roomRef.current?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({type: 'msg', message})), {reliable: true}).catch(() => {});
    } catch (err) { setError((err as Error).message); }
    finally { setSending(false); }
  }
  async function act(action: 'end' | 'accept' | 'decline') {
    try { const d = await api<{session: Session}>(`/api/live/${id}/`, {action}); apply(d.session); } catch (e) { setError((e as Error).message); }
  }
  async function toggleMic() { const r = roomRef.current; if (!r) return; await r.localParticipant.setMicrophoneEnabled(!mic).catch(() => {}); setMic(!mic); }
  async function toggleCam() { const r = roomRef.current; if (!r) return; await r.localParticipant.setCameraEnabled(!cam).catch(() => {}); setCam(!cam); }

  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><h2>Entre para acessar a consulta</h2><button className="button primary" onClick={() => location.assign(loginUrl())}>Entrar</button></div>;
  if (!s) return error ? <div className="wallet-empty"><h2>{error}</h2><Link className="button soft" href="/">Voltar ao início</Link></div> : <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;

  const other = s.side === 'cliente' ? s.consultant : (s.clientName || 'Cliente');
  const initials = other.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const serverNow = now + offset;
  const ModeIcon = modeIcon[s.mode];

  // Chamando / aguardando o consultor
  if (s.status === 'requested') {
    const left = s.requestTimeout * 1000 - (serverNow - s.createdAt);
    return <div className="live-wait">
      <div className="live-pulse" aria-hidden="true"><span/><span/><span/><b>{initials}</b></div>
      {s.side === 'cliente'
        ? <><h1>Chamando <em>{s.consultant}</em></h1><p>Assim que for aceito, a consulta abre aqui. Nada é cobrado até vocês dois estarem conectados.</p></>
        : <><h1><em>{other}</em> quer conversar</h1><p>{s.topic} · {liveModes.find(m => m.id === s.mode)?.label}</p></>}
      <span className="live-countdown" aria-live="polite"><Clock size={15} aria-hidden="true"/>{mmss(left)}</span>
      {s.side === 'cliente'
        ? <button className="button soft" onClick={() => act('end')}>Cancelar chamada</button>
        : <div className="button-row"><button className="button gold" onClick={() => act('accept')}><Check size={18}/>Atender</button><button className="button soft" onClick={() => act('decline')}><X size={18}/>Recusar</button></div>}
    </div>;
  }

  // Encerrada (ou recusada/expirada/cancelada)
  if (!open) {
    const minutes = s.billedMinutes;
    return <div className="live-wait live-ended">
      <span className="live-ended-icon" aria-hidden="true"><ModeIcon size={26}/></span>
      <h1>{s.status === 'ended' ? <>Consulta <em>encerrada</em></> : s.status === 'declined' ? <>Não foi possível <em>atender agora</em></> : s.status === 'expired' ? <>Chamada <em>não atendida</em></> : <>Chamada <em>cancelada</em></>}</h1>
      <p>{s.endReason}{s.status !== 'ended' && s.side === 'cliente' ? '. Nada foi cobrado.' : '.'}</p>
      {s.status === 'ended' && <dl className="live-summary"><div><dt>Duração cobrada</dt><dd>{minutes} min</dd></div><div><dt>Valor por minuto</dt><dd>{cents(s.rate)}</dd></div><div><dt>{s.side === 'cliente' ? 'Total' : 'Total da consulta'}</dt><dd>{s.unlimited ? 'Cortesia da equipe' : cents(s.total)}</dd></div>{s.balance !== undefined && <div><dt>Seu saldo</dt><dd>{cents(s.balance)}</dd></div>}</dl>}
      <div className="button-row">{s.side === 'cliente' ? <><Link className="button primary" href="/consultas/">Nova consulta</Link><Link className="button soft" href="/carteira/">Ver extrato</Link></> : <Link className="button primary" href="/painel/">Voltar ao painel</Link>}</div>
    </div>;
  }

  // Em consulta
  const elapsed = s.startedAt ? serverNow - s.startedAt : 0;
  const media = s.mode !== 'chat';
  return <div className={`live-room mode-${s.mode}`}>
    <header className="live-bar">
      <span className="order-avatar" aria-hidden="true">{initials}</span>
      <div><strong>{other}</strong><small>{s.topic} · {liveModes.find(m => m.id === s.mode)?.label}</small></div>
      <div className="live-meter" aria-live="off">
        {s.status === 'active' ? <><span className="live-rec" aria-hidden="true"/><strong>{mmss(elapsed)}</strong><small>{s.billedMinutes} min · {s.unlimited ? 'cortesia da equipe' : cents(s.total)}</small></> : <><LoaderCircle className="auth-spin" size={16} aria-hidden="true"/><small>Conectando…</small></>}
      </div>
    </header>
    {s.side === 'cliente' && s.lowBalance && <p className="wallet-notice wait live-low" role="status"><AlertTriangle size={18} aria-hidden="true"/><span>Seu saldo cobre cerca de {s.minutesLeft} min. <a className="inline-link" href="/carteira/" target="_blank" rel="noopener">Adicionar créditos</a> sem sair da consulta.</span></p>}
    {mediaError && <p className="wallet-notice error" role="alert"><AlertTriangle size={18} aria-hidden="true"/>{mediaError}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}

    <div className="live-body">
      {media && <section className="live-stage" aria-label="Chamada">
        <video ref={remoteVideo} className={`live-remote${hasRemoteVideo && s.mode === 'video' ? ' on' : ''}`} autoPlay playsInline/>
        {!(hasRemoteVideo && s.mode === 'video') && <div className="live-avatar"><div className={`live-pulse small${otherHere ? ' here' : ''}`} aria-hidden="true"><span/><span/><b>{initials}</b></div><p>{otherHere ? (s.mode === 'voz' ? 'Em chamada de voz' : 'Câmera desligada') : `Aguardando ${other}…`}</p></div>}
        {s.mode === 'video' && <video ref={localVideo} className={`live-local${cam ? '' : ' off'}`} autoPlay playsInline muted aria-label="Sua câmera"/>}
        <div ref={audioBox} hidden/>
        <div className="live-controls">
          <button type="button" className={`live-ctl${mic ? '' : ' off'}`} onClick={toggleMic} aria-pressed={!mic} aria-label={mic ? 'Desligar microfone' : 'Ligar microfone'}>{mic ? <Mic size={20}/> : <MicOff size={20}/>}</button>
          {s.mode === 'video' && <button type="button" className={`live-ctl${cam ? '' : ' off'}`} onClick={toggleCam} aria-pressed={!cam} aria-label={cam ? 'Desligar câmera' : 'Ligar câmera'}>{cam ? <VideoIcon size={20}/> : <VideoOff size={20}/>}</button>}
          <button type="button" className="live-ctl end" onClick={() => act('end')} aria-label="Encerrar consulta"><PhoneOff size={20}/></button>
        </div>
      </section>}

      <section className="live-chat" aria-label="Chat">
        <div className="live-messages" aria-live="polite">
          {messages.length === 0 && <p className="qchat-empty">{s.status === 'active' ? 'Escreva uma mensagem para começar.' : `Aguardando ${other} entrar…`}</p>}
          {messages.map(m => <div key={m.id} className={`bubble ${m.author === s.side ? 'mine' : 'theirs'}`}><p>{m.body}</p><small>{new Intl.DateTimeFormat('pt-BR', {hour: '2-digit', minute: '2-digit'}).format(m.created_at)}</small></div>)}
          <div ref={chatEnd}/>
        </div>
        <form className="live-composer" onSubmit={send}>
          <label className="sr-only" htmlFor="live-msg">Mensagem</label>
          <input id="live-msg" value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="Escreva uma mensagem…" autoComplete="off"/>
          <button className="icon-button live-send" disabled={sending || !text.trim()} aria-label="Enviar mensagem">{sending ? <LoaderCircle className="auth-spin" size={18}/> : <Send size={18}/>}</button>
          {!media && <button type="button" className="button soft live-end-chat" onClick={() => act('end')}><PhoneOff size={16}/><span>Encerrar</span></button>}
        </form>
      </section>
    </div>
  </div>;
}

type Panel = {slug: string; rate: number; state: 'online' | 'busy' | 'offline'; online: boolean; requests: PanelItem[]; current: PanelItem[]; recent: PanelItem[]; requestTimeout: number; serverNow: number; livekit: boolean};
type PanelItem = {id: string; status: string; mode: LiveMode; topic: string; client: string; createdAt: number; billedMinutes: number; total: number; endReason: string | null};

/** Painel do consultor: disponibilidade e chamados chegando. */
export function ConsultantPanel() {
  const {user, ready} = useAuth();
  const [p, setP] = useState<Panel | null>(null), [error, setError] = useState(''), [now, setNow] = useState(Date.now()), [offset, setOffset] = useState(0);
  const seen = useRef(new Set<string>()), audio = useRef<AudioContext | null>(null);
  const apply = useCallback((d: Panel) => { setP(d); setOffset(d.serverNow - Date.now()); }, []);

  // Som discreto quando chega um chamado novo (só depois de o consultor interagir com a página).
  const chime = useCallback(() => {
    const ctx = audio.current; if (!ctx) return;
    [660, 880].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, ctx.currentTime + i * .18); g.gain.exponentialRampToValueAtTime(.12, ctx.currentTime + i * .18 + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + i * .18 + .35); o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * .18); o.stop(ctx.currentTime + i * .18 + .4); });
  }, []);

  useEffect(() => {
    if (user?.role !== 'consultor') return;
    const load = () => api<Panel>('/api/live/panel/').then(d => {
      apply(d);
      const fresh = d.requests.filter(r => !seen.current.has(r.id));
      fresh.forEach(r => seen.current.add(r.id));
      if (fresh.length) { chime(); document.title = '● Novo chamado · Chama o Pai'; }
      else if (!d.requests.length) document.title = 'Painel do consultor | Chama o Pai';
    }).catch(e => setError(e.message));
    load(); const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [user, apply, chime]);

  // Enquanto online, renova a presença a cada 20s (fechar a página deixa o consultor offline em ~1 min).
  useEffect(() => {
    if (!p?.online) return;
    const t = setInterval(() => api('/api/live/panel/', {online: true}).catch(() => {}), 20000);
    return () => clearInterval(t);
  }, [p?.online]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  async function toggle() {
    if (!audio.current) try { audio.current = new AudioContext(); } catch {}
    try { apply(await api<Panel>('/api/live/panel/', {online: !p?.online})); } catch (e) { setError((e as Error).message); }
  }
  async function respond(id: string, action: 'accept' | 'decline') {
    try { await api(`/api/live/${id}/`, {action}); if (action === 'accept') location.assign(`/sala/${id}/`); else apply(await api<Panel>('/api/live/panel/')); }
    catch (e) { setError((e as Error).message); }
  }

  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><h2>Entre como consultor</h2><button className="button primary" onClick={() => location.assign('/login/?perfil=consultor&next=/painel/')}>Entrar</button></div>;
  if (user.role !== 'consultor') return <div className="wallet-empty"><h2>Área exclusiva de consultores</h2><p>Para conversar com um consultor, escolha uma consulta.</p><Link className="button primary" href="/consultas/">Ver consultas</Link></div>;
  if (error && !p) return <div className="wallet-empty"><h2>Seu perfil ainda não está publicado</h2><p>Para receber consultas, crie seu perfil público e envie para a equipe aprovar. Depois da aprovação, você pode ficar online aqui.</p><Link className="button primary" href="/painel/perfil/">Criar meu perfil</Link></div>;
  if (!p) return <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;

  const serverNow = now + offset;
  const when = (t: number) => new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(t);
  return <div className="panel">
    <section className={`panel-status${p.online ? ' on' : ''}`}>
      <div><span className="eyebrow">SUA DISPONIBILIDADE</span><h2>{p.online ? <>Você está <em>online</em></> : <>Você está <em>offline</em></>}</h2>
        <p>{p.online ? 'Clientes podem chamar você agora. Mantenha esta página aberta para receber os chamados.' : 'Fique online para receber consultas ao vivo por chat, voz ou vídeo.'}</p>
        <small>Seu valor: {cents(p.rate)} por minuto{!p.livekit && ' · voz e vídeo aguardam a configuração do LiveKit'}</small></div>
      <button type="button" role="switch" aria-checked={p.online} className="panel-switch" onClick={toggle}><span/><b>{p.online ? 'Online' : 'Offline'}</b></button>
    </section>
    <p className="panel-links"><Link href="/painel/perfil/">Editar meu perfil público</Link> · <Link href={`/consultores/${p.slug}/`}>Ver como os clientes veem</Link></p>
    {error && <p className="auth-error" role="alert">{error}</p>}

    {p.current.map(c => <Link key={c.id} href={`/sala/${c.id}/`} className="panel-current"><Radio size={20} aria-hidden="true"/><span><strong>Consulta em andamento com {c.client}</strong><small>{c.topic} · {liveModes.find(m => m.id === c.mode)?.label}</small></span><ArrowRight size={18} aria-hidden="true"/></Link>)}

    <section aria-labelledby="chamados">
      <div className="wallet-heading"><h2 id="chamados">Chamados</h2>{p.requests.length > 0 && <span className="order-tag wait">{p.requests.length} aguardando</span>}</div>
      {p.requests.length === 0 ? <p className="panel-empty">{p.online ? 'Nenhum chamado agora. Você será avisado com um som.' : 'Fique online para receber chamados.'}</p>
        : <ul className="panel-requests">{p.requests.map(r => { const Icon = modeIcon[r.mode]; const left = p.requestTimeout * 1000 - (serverNow - r.createdAt); return <li key={r.id}>
            <span className="order-avatar" aria-hidden="true"><Icon size={20}/></span>
            <span><strong>{r.client} quer uma consulta por {liveModes.find(m => m.id === r.mode)?.label.toLowerCase()}</strong><small>{r.topic} · expira em {mmss(left)}</small></span>
            <span className="button-row"><button className="button gold" onClick={() => respond(r.id, 'accept')}><Check size={17}/>Atender</button><button className="button soft" onClick={() => respond(r.id, 'decline')}>Recusar</button></span>
          </li>; })}</ul>}
    </section>

    <section aria-labelledby="recentes" className="wallet-statement">
      <div className="wallet-heading"><h2 id="recentes">Consultas recentes</h2><Link className="inline-link" href="/atendimentos/">Perguntas do Astral 15</Link></div>
      {p.recent.length === 0 ? <p className="caption">Nenhuma consulta ainda.</p> : <ul>{p.recent.map(r => { const Icon = modeIcon[r.mode]; return <li key={r.id}>
        <span className="wallet-entry-icon out" aria-hidden="true"><Icon size={16}/></span>
        <span><strong>{r.client} · {r.topic}</strong><small>{when(r.createdAt)} · {r.status === 'ended' ? `${r.billedMinutes} min` : r.endReason}</small></span>
        <span className="wallet-amount">{r.status === 'ended' ? cents(r.total) : '—'}</span>
      </li>; })}</ul>}
    </section>
  </div>;
}
