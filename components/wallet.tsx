'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {Wallet as WalletIcon, QrCode, CreditCard, ArrowDownLeft, ArrowUpRight, Gift, ShieldCheck, LoaderCircle, CheckCircle2, Clock, XCircle, FlaskConical, Sparkles} from 'lucide-react';
import {useAuth, loginUrl} from './auth';
import {cents, type CreditPackage} from '@/lib/billing-config';
import {PixPayment, type PixView} from './pix-payment';
import {refreshWalletSummary} from './account-nav';

type Entry = {amount: number; kind: string; description: string; created_at: number};
type WalletData = {unlimited?: boolean; balance: number; entries: Entry[]; pending: number; pix: PixView | null; packages: CreditPackage[]; simulation: boolean; sandbox: boolean};
type Notice = {tone: 'ok' | 'wait' | 'error'; text: string} | null;
export const NEXT_KEY = 'chama-after-topup';

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Não foi possível concluir agora.'), {code: d.code, status: r.status});
  return d as T;
}

const dateTime = (t: number) => new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(t);

export function Wallet() {
  const {user, ready} = useAuth();
  const [data, setData] = useState<WalletData | null>(null);
  const [busy, setBusy] = useState(''), [notice, setNotice] = useState<Notice>(null), [simId, setSimId] = useState(''), [next, setNext] = useState('');

  const load = useCallback(() => api<WalletData>('/api/wallet/').then(setData).catch(e => setNotice({tone: 'error', text: e.message})), []);

  useEffect(() => {
    if (!user) return;
    const q = new URLSearchParams(location.search);
    const paymentId = q.get('pagamento');
    setNext(sessionStorage.getItem(NEXT_KEY) || '');
    if (q.get('simulacao')) setSimId(q.get('simulacao')!);
    if (paymentId) {
      setNotice({tone: 'wait', text: 'Confirmando seu pagamento com o PagBank…'});
      api<{status: string}>('/api/payments/sync/', {id: paymentId})
        .then(({status: s}) => setNotice(s === 'approved' ? {tone: 'ok', text: 'Pagamento aprovado! Seus créditos já estão no saldo.'} : s === 'rejected' || s === 'cancelled' ? {tone: 'error', text: 'O pagamento não foi aprovado. Nenhum valor foi cobrado; tente outra forma de pagamento.'} : s === 'divergent' ? {tone: 'error', text: 'Recebemos o pagamento, mas o valor não confere com o pacote. A equipe vai revisar e entrar em contato.'} : s === 'expired' ? {tone: 'error', text: 'O link de pagamento expirou sem pagamento. Nenhum valor foi cobrado.'} : {tone: 'wait', text: 'Pagamento em processamento. Pelo Pix costuma levar poucos instantes; o saldo atualiza sozinho.'}))
        .catch(() => setNotice({tone: 'wait', text: 'Recebemos seu retorno. Assim que o PagBank confirmar, o saldo é atualizado.'}))
        .finally(() => { load(); history.replaceState(null, '', '/carteira/'); });
    } else load();
  }, [user, load]);

  // Enquanto houver pagamento pendente (ex.: Pix aguardando), atualiza o saldo periodicamente.
  useEffect(() => {
    if (!data?.pending) return;
    const visible = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(visible, 15000);
    document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', visible); };
  }, [data?.pending, load]);

  const [pix, setPix] = useState<PixView | null>(null);
  // Pix: abre o QR Code na própria página. Cartão: vai para a página segura do PagBank.
  async function buy(packageId: string, method: 'pix' | 'card') {
    setBusy(`${method}:${packageId}`); setNotice(null);
    try {
      if (method === 'pix') { const r = await api<{pix: PixView}>('/api/payments/', {packageId, method}); setPix(r.pix); setBusy(''); return; }
      const {url} = await api<{url: string}>('/api/payments/', {packageId, method}); location.assign(url);
    } catch (e) { setNotice({tone: 'error', text: (e as Error).message}); setBusy(''); }
  }
  const pixPaid = useCallback(() => {
    setNotice({tone: 'ok', text: 'Pagamento por Pix confirmado! Seus créditos já estão no saldo.'});
    load(); refreshWalletSummary();
  }, [load]);
  async function simulate() {
    setBusy('sim');
    try { await api('/api/payments/simulate/', {id: simId}); setSimId(''); setNotice({tone: 'ok', text: 'Pagamento simulado aprovado. Créditos adicionados.'}); history.replaceState(null, '', '/carteira/'); await load(); }
    catch (e) { setNotice({tone: 'error', text: (e as Error).message}); }
    finally { setBusy(''); }
  }

  if (!ready) return <div className="wallet-loading"><LoaderCircle className="auth-spin" aria-hidden="true"/>Carregando…</div>;
  if (!user) return <div className="wallet-empty"><WalletIcon size={34} aria-hidden="true"/><h2>Entre para ver sua carteira</h2><p>Os créditos ficam guardados na sua conta e podem ser usados no Astral 15.</p><a className="button primary" href="/login/?next=/carteira/" onClick={e => { e.preventDefault(); location.assign(loginUrl()); }}>Entrar ou criar conta</a></div>;
  if (user.role !== 'cliente') return <div className="wallet-empty"><WalletIcon size={34} aria-hidden="true"/><h2>Carteira de clientes</h2><p>Contas de consultor não compram créditos. Acompanhe seus atendimentos pela área do consultor.</p><Link className="button primary" href="/atendimentos/">Ver atendimentos</Link></div>;

  const Icon = notice?.tone === 'ok' ? CheckCircle2 : notice?.tone === 'wait' ? Clock : XCircle;
  return <div className="wallet">
    {notice && <p className={`wallet-notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}><Icon size={20} aria-hidden="true"/>{notice.text}</p>}
    {data?.sandbox && <details className="wallet-notice wait wallet-sandbox"><summary><FlaskConical size={20} aria-hidden="true"/><span><strong>Ambiente de testes (sandbox do PagBank).</strong> Nenhum valor é cobrado de verdade.</span></summary>
      <p>Cartão aprovado: <code>4539 6206 5992 2097</code> (Visa) · validade 12/2030 · CVV 123. Cartão recusado: <code>4929 2918 9838 0766</code>.</p>
      <p>No Pix de teste, valores até R$ 100 são aprovados na hora; entre R$ 100 e R$ 200, em cerca de 5 minutos.</p>
    </details>}
    {simId && data?.simulation && <div className="wallet-notice wait wallet-sim"><FlaskConical size={20} aria-hidden="true"/><span><strong>Modo de teste local.</strong> Nenhum pagamento real foi criado.</span><button className="button gold" onClick={simulate} disabled={busy === 'sim'}>{busy === 'sim' ? 'Aprovando…' : 'Simular pagamento aprovado'}</button></div>}

    {pix && <PixPayment key={pix.id} pix={pix} onPaid={pixPaid} onClose={() => { setPix(null); load(); }} onRetry={() => { const pkg = pix.packageId; setPix(null); buy(pkg, 'pix'); }}/>}
    {!pix && data?.pix && <div className="wallet-notice wait wallet-pix-open"><QrCode size={20} aria-hidden="true"/><span>Você tem um <strong>Pix de {cents(data.pix.amount)}</strong> aguardando pagamento.</span><button className="button primary" onClick={() => setPix(data.pix)}>Ver QR Code</button></div>}

    <section className="wallet-hero" aria-labelledby="saldo">
      <div className="wallet-hero-glow" aria-hidden="true"/>
      <span className="eyebrow">SEU SALDO</span>
      <p id="saldo" className="wallet-balance" aria-live="polite">{data ? cents(data.balance) : '—'}</p>
      <p className="wallet-hero-text">{data?.unlimited
        ? <><strong>Conta da equipe: créditos ilimitados.</strong> Consultas ao vivo e Astral 15 não descontam do saldo. O valor acima mostra só os créditos comprados, para você testar o pagamento.</>
        : 'Use seus créditos nas consultas ao vivo e no Astral 15.'}</p>
      {data && data.pending > 0 && <span className="wallet-pending"><Clock size={15} aria-hidden="true"/>Pagamento em processamento</span>}
      {next && data && data.balance > 0 && <Link className="button gold" href={next} onClick={() => sessionStorage.removeItem(NEXT_KEY)}>Continuar meu pedido <ArrowUpRight size={17}/></Link>}
    </section>

    <section aria-labelledby="comprar">
      <div className="wallet-heading"><h2 id="comprar">Adicionar créditos</h2><span><ShieldCheck size={16} aria-hidden="true"/>Pix na hora ou cartão pelo PagBank</span></div>
      <div className="wallet-packages">
        {(data?.packages || []).map((p, i) => <article key={p.id} className={`wallet-package${i === 1 ? ' featured' : ''}`}>
          <span className="eyebrow">{p.label}</span>
          <strong className="wallet-package-value">{cents(p.amount)}</strong>
          {p.bonus > 0 ? <span className="wallet-bonus"><Gift size={15} aria-hidden="true"/>+ {cents(p.bonus)} de bônus</span> : <span className="wallet-bonus muted">Sem bônus</span>}
          <p>Você recebe <strong>{cents(p.amount + p.bonus)}</strong> em créditos.</p>
          <div className="wallet-pay">
            <button className={`button full ${i === 1 ? 'gold' : 'primary'}`} onClick={() => buy(p.id, 'pix')} disabled={!!busy}>
              {busy === `pix:${p.id}` ? <><LoaderCircle className="auth-spin" size={17} aria-hidden="true"/>Gerando Pix…</> : <><QrCode size={17} aria-hidden="true"/>Pagar com Pix</>}
            </button>
            <button className="button soft full" onClick={() => buy(p.id, 'card')} disabled={!!busy}>
              {busy === `card:${p.id}` ? <><LoaderCircle className="auth-spin" size={17} aria-hidden="true"/>Abrindo…</> : <><CreditCard size={17} aria-hidden="true"/>Cartão de crédito</>}
            </button>
          </div>
        </article>)}
      </div>
      <p className="caption wallet-legal">No Pix, o QR Code aparece aqui mesmo e o saldo cai assim que o pagamento é confirmado. No cartão, você é levado ao ambiente seguro do PagBank. Créditos não usados podem ser reembolsados em até 7 dias após a compra: fale com a equipe.</p>
    </section>

    <section aria-labelledby="extrato" className="wallet-statement">
      <div className="wallet-heading"><h2 id="extrato">Extrato</h2></div>
      {!data ? <p className="caption">Carregando…</p> : data.entries.length === 0 ? <p className="caption">Nenhuma movimentação ainda.</p> :
        <ul>{data.entries.map((e, i) => <li key={i}>
          <span className={`wallet-entry-icon ${e.amount >= 0 ? 'in' : 'out'}`} aria-hidden="true">{e.kind === 'bonus' ? <Sparkles size={16}/> : e.amount >= 0 ? <ArrowDownLeft size={16}/> : <ArrowUpRight size={16}/>}</span>
          <span><strong>{e.description}</strong><small>{dateTime(e.created_at)}</small></span>
          <span className={`wallet-amount ${e.amount >= 0 ? 'in' : 'out'}`}>{e.amount >= 0 ? '+ ' : '− '}{cents(Math.abs(e.amount))}</span>
        </li>)}</ul>}
    </section>
  </div>;
}
