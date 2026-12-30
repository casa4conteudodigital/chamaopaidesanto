'use client';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {MessageCircle, Send, Clock, CheckCheck, RotateCcw, LoaderCircle, Wallet, ArrowRight, ArrowLeft, Inbox, Sparkles} from 'lucide-react';
import {useAuth, loginUrl} from './auth';
import {api, NEXT_KEY} from './wallet';
import {cents, questionPackages, QUESTION_MAX, ANSWER_MAX, ANSWER_DEADLINE_HOURS} from '@/lib/billing-config';

type Question = {id: string; body: string; answer: string | null; status: 'aguardando' | 'respondida' | 'estornada'; asked_at: number; answered_at: number | null; deadline: number};
type Order = {id: string; consultant: string; consultantSlug: string; topic: string; count: number; price: number; createdAt: number; expiresAt: number; open: boolean; remaining: number; pending: number; clientName?: string; asConsultant: boolean; questions: Question[]};

const when = (t: number) => new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(t);

/** Etapa final do Astral 15: paga o pacote com o saldo da carteira. */
export function QuestionCheckout({consultant, count, topic}: {consultant: string; count: number; topic: string}) {
  const {user, ready} = useAuth();
  const [balance, setBalance] = useState<number | null>(null), [unlimited, setUnlimited] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const price = questionPackages.find(p => p.count === count)?.price ?? 0;
  useEffect(() => { if (user?.role === 'cliente') api<{balance: number; unlimited?: boolean}>('/api/wallet/?resumo=1').then(d => { setBalance(d.balance); setUnlimited(Boolean(d.unlimited)); }).catch(() => setBalance(0)); }, [user]);

  async function pay() {
    setBusy(true); setError('');
    try { const {id} = await api<{id: string}>('/api/orders/', {consultant, count, topic}); location.assign(`/atendimentos/${id}/`); }
    catch (e) { setError((e as Error).message); setBusy(false); api<{balance: number}>('/api/wallet/?resumo=1').then(d => setBalance(d.balance)).catch(() => {}); }
  }
  function topUp() { sessionStorage.setItem(NEXT_KEY, location.pathname); location.assign('/carteira/'); }

  if (!ready) return null;
  if (!user) return <div className="checkout-box"><p>Entre na sua conta para pagar com seus créditos.</p><button className="button primary full" onClick={() => location.assign(loginUrl())}>Entrar para continuar <ArrowRight size={17}/></button></div>;
  if (user.role !== 'cliente') return <div className="editorial-note">Você entrou como consultor. Para contratar, use uma conta de cliente.</div>;
  const enough = unlimited || (balance !== null && balance >= price);
  return <div className="checkout-box">
    <div className="checkout-line"><span><Wallet size={18} aria-hidden="true"/>Seu saldo</span><strong>{unlimited ? 'Ilimitado' : balance === null ? '…' : cents(balance)}</strong></div>
    <div className="checkout-line"><span>Valor do pacote</span><strong>{cents(price)}</strong></div>
    {unlimited && <div className="checkout-line total"><span>Conta da equipe</span><strong>Sem cobrança</strong></div>}
    {balance !== null && !unlimited && <div className="checkout-line total"><span>Saldo após a compra</span><strong className={enough ? '' : 'neg'}>{cents(balance - price)}</strong></div>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    {balance !== null && !enough
      ? <button className="button gold full" onClick={topUp}><Wallet size={18}/>Adicionar créditos ({cents(price - balance)} faltando)</button>
      : <button className="button primary full" onClick={pay} disabled={busy || balance === null}>{busy ? <><LoaderCircle className="auth-spin" size={18}/>Confirmando…</> : <><Sparkles size={18}/>{unlimited ? 'Confirmar (cortesia da equipe)' : `Pagar ${cents(price)} com saldo`}</>}</button>}
    <p className="caption">Depois do pagamento você escreve suas perguntas no chat. Cada uma tem resposta em até {ANSWER_DEADLINE_HOURS} horas; se o prazo passar, o valor volta automaticamente para o seu saldo.</p>
  </div>;
}

export function OrdersList() {
  const {user, ready} = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null), [consultant, setConsultant] = useState<string | null>(null), [error, setError] = useState('');
  useEffect(() => { if (user) api<{orders: Order[]; consultant: string | null}>('/api/orders/').then(d => { setOrders(d.orders); setConsultant(d.consultant); }).catch(e => setError(e.message)); }, [user]);
  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><Inbox size={34} aria-hidden="true"/><h2>Entre para ver seus atendimentos</h2><button className="button primary" onClick={() => location.assign(loginUrl())}>Entrar</button></div>;
  if (user.role === 'consultor' && !consultant && orders) return <div className="wallet-empty"><Inbox size={34} aria-hidden="true"/><h2>Perfil de consultor ainda não vinculado</h2><p>Peça à equipe para ligar sua conta ao seu perfil público. Depois disso, os pedidos aparecem aqui.</p></div>;
  if (error) return <p className="auth-error" role="alert">{error}</p>;
  if (!orders) return <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;
  if (!orders.length) return <div className="wallet-empty"><Inbox size={34} aria-hidden="true"/><h2>{consultant ? 'Nenhum pedido ainda' : 'Você ainda não tem atendimentos'}</h2>{!consultant && <><p>Faça sua primeira pergunta no Astral 15.</p><Link className="button primary" href="/astral-15/">Ir para o Astral 15 <ArrowRight size={17}/></Link></>}</div>;
  return <ul className="orders-list">{orders.map(o => <li key={o.id}><Link href={`/atendimentos/${o.id}/`} className="order-card">
    <span className="order-avatar" aria-hidden="true"><MessageCircle size={20}/></span>
    <span className="order-main"><strong>{o.asConsultant ? `${o.clientName || 'Cliente'} · ${o.topic}` : `${o.consultant} · ${o.topic}`}</strong>
      <small>Astral 15 · {o.count} {o.count === 1 ? 'pergunta' : 'perguntas'} · {when(o.createdAt)}</small></span>
    <span className="order-tags">
      {o.pending > 0 && <span className="order-tag wait">{o.pending} aguardando resposta</span>}
      {o.remaining > 0 && !o.asConsultant && <span className="order-tag">{o.remaining} para perguntar</span>}
      {!o.open && o.pending === 0 && <span className="order-tag done">Encerrado</span>}
    </span>
    <ArrowRight size={18} aria-hidden="true" className="order-arrow"/>
  </Link></li>)}</ul>;
}

export function OrderChat({id}: {id: string}) {
  const {user, ready} = useAuth();
  const [order, setOrder] = useState<Order | null>(null), [error, setError] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const bodyRef = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api<{order: Order}>(`/api/orders/${id}/`).then(d => setOrder(d.order)).catch(e => setError(e.message)), [id]);
  useEffect(() => { if (user) load(); }, [user, load]);
  // Atualização simples por consulta periódica (a fase de chat ao vivo usará LiveKit).
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000);
    return () => clearInterval(t);
  }, [user, load]);
  const total = order?.questions.length ?? 0;
  // Rola só a área das mensagens (não a página) até a mais recente.
  useEffect(() => { const el = bodyRef.current; if (el) el.scrollTop = el.scrollHeight; }, [total]);

  async function send(e: FormEvent, payload: Record<string, string>, after: () => void) {
    e.preventDefault(); setBusy(true); setError('');
    try { const d = await api<{order: Order}>(`/api/orders/${id}/`, payload); setOrder(d.order); after(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (!ready) return null;
  if (!user) return <div className="wallet-empty"><h2>Entre para ver este atendimento</h2><button className="button primary" onClick={() => location.assign(loginUrl())}>Entrar</button></div>;
  if (!order) return error ? <div className="wallet-empty"><h2>{error}</h2><Link className="button soft" href="/atendimentos/">Ver meus atendimentos</Link></div> : <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;
  const per = Math.floor(order.price / order.count);

  return <div className="qchat">
    <header className="qchat-head">
      <Link href="/atendimentos/" className="icon-button" aria-label="Voltar aos atendimentos"><ArrowLeft size={20}/></Link>
      <span className="order-avatar" aria-hidden="true"><MessageCircle size={20}/></span>
      <div><strong>{order.asConsultant ? `${order.clientName || 'Cliente'} · ${order.topic}` : order.consultant}</strong>
        <small>{order.asConsultant ? `Astral 15 · ${order.count} perguntas` : `${order.topic} · Astral 15`} · {order.open ? `válido até ${when(order.expiresAt)}` : 'encerrado'}</small></div>
      <span className="qchat-count" aria-label={`${Math.min(total, order.count)} de ${order.count} perguntas usadas`}>{Math.min(total, order.count)}/{order.count}</span>
    </header>

    <div className="qchat-body" aria-live="polite" ref={bodyRef}>
      <p className="qchat-system"><Sparkles size={14} aria-hidden="true"/>Pacote pago: {cents(order.price)}. {order.asConsultant ? `Responda cada pergunta em até ${ANSWER_DEADLINE_HOURS}h; depois disso o valor volta ao cliente.` : `Cada pergunta tem resposta em até ${ANSWER_DEADLINE_HOURS}h ou o valor (${cents(per)}) volta ao seu saldo.`}</p>
      {order.questions.map(q => <div key={q.id} className="qchat-pair">
        <div className={`bubble ${order.asConsultant ? 'theirs' : 'mine'}`}><p>{q.body}</p><small>{when(q.asked_at)}</small></div>
        {q.status === 'respondida' && <div className={`bubble ${order.asConsultant ? 'mine' : 'theirs'} answer`}><p>{q.answer}</p><small><CheckCheck size={13} aria-hidden="true"/>{when(q.answered_at!)}</small></div>}
        {q.status === 'aguardando' && (order.asConsultant
          ? <form className="qchat-answer" onSubmit={e => send(e, {action: 'answer', questionId: q.id, text: drafts[q.id] || ''}, () => setDrafts(d => ({...d, [q.id]: ''})))}>
              <label className="sr-only" htmlFor={`a-${q.id}`}>Sua resposta</label>
              <textarea id={`a-${q.id}`} value={drafts[q.id] || ''} onChange={e => setDrafts(d => ({...d, [q.id]: e.target.value}))} maxLength={ANSWER_MAX} rows={4} placeholder="Escreva sua resposta…" required minLength={3}/>
              <div><small><Clock size={13} aria-hidden="true"/>Prazo: {when(q.deadline)}</small><button className="button primary" disabled={busy}><Send size={16}/>Responder</button></div>
            </form>
          : <p className="qchat-status"><Clock size={14} aria-hidden="true"/>Aguardando resposta · prazo até {when(q.deadline)}</p>)}
        {q.status === 'estornada' && <p className="qchat-status refund"><RotateCcw size={14} aria-hidden="true"/>Sem resposta no prazo · {cents(per)} {order.asConsultant ? 'devolvido ao cliente' : 'devolvido ao seu saldo'}</p>}
      </div>)}
      {total === 0 && !order.asConsultant && <p className="qchat-empty">Escreva abaixo sua primeira pergunta. Conte o contexto que achar importante.</p>}
      {total === 0 && order.asConsultant && <p className="qchat-empty">O cliente ainda não enviou perguntas.</p>}
    </div>

    {error && <p className="auth-error" role="alert">{error}</p>}
    {!order.asConsultant && (order.open && order.remaining > 0
      ? <form className="qchat-composer" onSubmit={e => send(e, {action: 'ask', text}, () => setText(''))}>
          <label className="sr-only" htmlFor="pergunta">Sua pergunta</label>
          <textarea id="pergunta" value={text} onChange={e => setText(e.target.value)} maxLength={QUESTION_MAX} rows={3} required minLength={3} placeholder={`Pergunta ${total + 1} de ${order.count}…`}
            onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit(); }}/>
          <div><small>{text.length}/{QUESTION_MAX} · {order.remaining} {order.remaining === 1 ? 'pergunta restante' : 'perguntas restantes'}</small><button className="button primary" disabled={busy || text.trim().length < 3}>{busy ? <LoaderCircle className="auth-spin" size={16}/> : <Send size={16}/>}Enviar</button></div>
        </form>
      : <div className="qchat-done"><p>{order.open ? 'Você usou todas as perguntas deste pacote.' : 'Este atendimento foi encerrado.'}</p><Link className="button soft" href="/astral-15/">Fazer novas perguntas</Link></div>)}
  </div>;
}
