// Carteira de créditos, pagamentos do PagBank e pedidos do Astral 15.
// Regra de ouro: o saldo NUNCA é um campo editável. Ele é a soma de lançamentos imutáveis
// (wallet_entries), e cada lançamento tem uma chave única (kind, ref) que impede crédito em dobro.
import {randomUUID, createHash, timingSafeEqual, verify as verifySignature, createPublicKey, type KeyObject} from 'node:crypto';
import QRCode from 'qrcode';
import {decrypt} from './auth-server';
import {db, transaction, lock, type Db, type Tx, type Row} from './db';
import {adminClient} from './supabase';
import {BillingError} from './errors';
import {findConsultant, consultantNames, slugForUser, isAdmin} from './profiles';
import {creditPackages, questionPackages, ANSWER_DEADLINE_HOURS, ORDER_VALID_DAYS, QUESTION_MAX, ANSWER_MAX, cents} from './billing-config';

export type User = {id: string; name: string; email: string; role: string};

export {BillingError} from './errors';
export {transaction, lock} from './db';

/**
 * Conta da equipe (e-mail em ADMIN_EMAILS): créditos ilimitados para consultas ao vivo e Astral 15.
 * Os atendimentos aparecem no extrato com valor zero ("cortesia da equipe"); comprar créditos continua
 * funcionando normalmente, para testar o pagamento.
 */
export const unlimitedCredits = (user: User | null) => Boolean(user && user.role === 'cliente' && isAdmin(user));
export const COURTESY = 'cortesia da equipe';

/** Trava a carteira do cliente até o fim da transação (nenhuma outra cobrança ou crédito corre em paralelo). */
export const lockWallet = (tx: Tx, userId: string) => lock(tx, `wallet:${userId}`);

/** Insere um lançamento; retorna false se (kind, ref) já existia (idempotência). */
export async function entry(sql: Db, userId: string, amount: number, kind: string, ref: string, description: string) {
  const r = await sql`insert into app.wallet_entries(id, user_id, amount, kind, ref, description, created_at)
    values(${randomUUID()}, ${userId}, ${amount}, ${kind}, ${ref}, ${description}, ${Date.now()})
    on conflict (kind, ref) do nothing`;
  return r.count > 0;
}

/** Soma dos lançamentos (sem estornar pendências). Dentro de transação, chame lockWallet antes. */
export async function walletTotal(sql: Db, userId: string) {
  const [r] = await sql`select coalesce(sum(amount), 0) as t from app.wallet_entries where user_id=${userId}`;
  return Number(r.t);
}

export async function balance(userId: string) {
  await settle();
  return walletTotal(await db(), userId);
}

/** Extrato. Os minutos de uma consulta ao vivo (um lançamento por minuto) aparecem agrupados numa linha. */
export async function statement(userId: string, limit = 50) {
  const sql = await db();
  const rows = await sql`
    select amount, kind, description, created_at from (
      select amount, kind, description, created_at from app.wallet_entries where user_id=${userId} and kind<>'live'
      union all
      select sum(amount), 'live', min(description) || ' · ' || count(*) || ' min', max(created_at)
        from app.wallet_entries where user_id=${userId} and kind='live' group by split_part(ref, ':', 1)
    ) e order by created_at desc, (case when kind='bonus' then 0 else 1 end) limit ${limit}`;
  return rows.map(r => ({amount: Number(r.amount), kind: String(r.kind), description: String(r.description), created_at: Number(r.created_at)}));
}

export async function pendingPayments(userId: string) {
  const sql = await db();
  return sql`select id, amount, bonus, status, created_at from app.payments
    where user_id=${userId} and status in ('pending','in_process') and created_at>${Date.now() - 6 * 3600000}
    order by created_at desc limit 5`;
}

// ---------- PagBank (Checkout PagBank) ----------
// Docs: https://developer.pagbank.com.br/docs/checkout-pagbank
// O PagBank não informa na URL de retorno qual pagamento foi feito; por isso o retorno leva o
// nosso próprio id (?pagamento=...) e o status é sempre consultado na API do PagBank.

const sandbox = () => (process.env.PAGBANK_ENV || 'sandbox') !== 'production';
export const isSandbox = sandbox;
// PAGBANK_API_URL só existe para testes automatizados (servidor simulado); fora de produção.
const pagbankBase = () => (process.env.NODE_ENV !== 'production' && process.env.PAGBANK_API_URL) || (sandbox() ? 'https://sandbox.api.pagseguro.com' : 'https://api.pagseguro.com');
export const simulationEnabled = () => process.env.NODE_ENV !== 'production' && process.env.PAYMENTS_SIMULATE === '1';

function pagbankToken() {
  const t = process.env.PAGBANK_TOKEN;
  if (!t) throw new BillingError('Pagamentos indisponíveis no momento: configure PAGBANK_TOKEN no servidor.', 503);
  return t;
}

async function pagbank(path: string, init: RequestInit = {}) {
  const res = await fetch(pagbankBase() + path, {
    ...init,
    headers: {Authorization: `Bearer ${pagbankToken()}`, 'Content-Type': 'application/json', Accept: 'application/json', ...init.headers},
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  logPagbank(init.method || 'GET', path, init.body, res.status, body);
  if (!res.ok) {
    console.error('PagBank', res.status, path, JSON.stringify(body).slice(0, 800));
    if (res.status === 404) throw new BillingError('Pagamento não encontrado no PagBank.', 404);
    throw new BillingError('Não foi possível falar com o PagBank. Tente novamente em instantes.', 502);
  }
  return body as Row;
}

/** Registro das chamadas ao PagBank (pedido e resposta), pedido na homologação da conta. Só fora de produção, com PAGBANK_LOG_FILE. */
function logPagbank(method: string, path: string, request: unknown, status: number, response: unknown) {
  const file = process.env.PAGBANK_LOG_FILE;
  if (!file || process.env.NODE_ENV === 'production') return;
  import('node:fs').then(fs => fs.appendFileSync(file, JSON.stringify({at: new Date().toISOString(), method, url: pagbankBase() + path, request: typeof request === 'string' ? JSON.parse(request) : request ?? null, status, response}) + '\n')).catch(() => {});
}

/** Cria o checkout do PagBank e devolve a URL da página de pagamento. */
export async function createPayment(user: User, packageId: string, origin: string) {
  const pkg = creditPackages.find(p => p.id === packageId);
  if (!pkg) throw new BillingError('Pacote de créditos inválido.');
  const id = randomUUID(), now = Date.now(), sql = await db();
  await sql`insert into app.payments(id, user_id, package_id, amount, bonus, status, created_at, updated_at, method)
    values(${id}, ${user.id}, ${pkg.id}, ${pkg.amount}, ${pkg.bonus}, 'pending', ${now}, ${now}, 'card')`;
  if (simulationEnabled()) return `/carteira/?simulacao=${id}`;
  const back = `${origin}/carteira/?pagamento=${id}`;
  const webhook = `${origin}/api/webhooks/pagbank/`;
  const checkout = await pagbank('/checkouts', {
    method: 'POST',
    headers: {'x-idempotency-key': id},
    body: JSON.stringify({
      reference_id: id,
      items: [{reference_id: pkg.id, name: `Créditos Chama o Pai ${cents(pkg.amount)}`, quantity: 1, unit_amount: pkg.amount}],
      // O Pix é pago na própria tela do site (createPixPayment); o checkout do PagBank fica só para cartão.
      payment_methods: [{type: 'CREDIT_CARD'}],
      payment_methods_configs: [{type: 'CREDIT_CARD', config_options: [{option: 'INSTALLMENTS_LIMIT', value: '1'}]}],
      customer_modifiable: true,
      soft_descriptor: 'CHAMAOPAI',
      redirect_url: back,
      return_url: back,
      ...(origin.startsWith('https://') && {notification_urls: [webhook], payment_notification_urls: [webhook]}),
    }),
  });
  const pay = (checkout.links as Row[] | undefined)?.find(l => String(l.rel).toUpperCase() === 'PAY');
  if (!pay?.href) {
    console.error('PagBank: checkout sem link de pagamento', JSON.stringify(checkout).slice(0, 500));
    throw new BillingError('Não foi possível abrir o pagamento. Tente novamente.', 502);
  }
  await sql`update app.payments set checkout_id=${String(checkout.id)} where id=${id}`;
  return String(pay.href);
}

// ---------- Pix na tela do site (API de Pedidos do PagBank) ----------
// Docs: https://developer.pagbank.com.br/reference/criar-pedido-com-qr-code-pix-v2
export const PIX_MINUTES = 30;
export type PixView = {id: string; packageId: string; text: string; image: string; expiresAt: number; amount: number; credits: number; status: string; simulation: boolean};

async function pixView(p: Row): Promise<PixView> {
  const text = String(p.pix_text || '');
  // O QR Code é desenhado aqui a partir do "copia e cola": não depende de imagem externa do PagBank.
  const image = await QRCode.toDataURL(text, {errorCorrectionLevel: 'M', margin: 1, width: 320, color: {dark: '#211037', light: '#ffffff'}});
  return {id: String(p.id), packageId: String(p.package_id), text, image, expiresAt: Number(p.pix_expires), amount: Number(p.amount), credits: Number(p.amount) + Number(p.bonus), status: String(p.status), simulation: simulationEnabled()};
}

/** CPF do cliente (obrigatório no pedido Pix do PagBank), lido do cadastro no Supabase. */
async function customerCpf(userId: string) {
  const {data} = await adminClient().from('profiles').select('cpf_encrypted').eq('id', userId).maybeSingle();
  const cpf = data?.cpf_encrypted ? decrypt(String(data.cpf_encrypted)) : null;
  if (!cpf || !/^\d{11}$/.test(cpf)) throw new BillingError('Não encontramos o CPF do seu cadastro, que o Pix exige. Fale com a equipe.', 409, 'no_cpf');
  return cpf;
}

/** Procura um campo em vários formatos possíveis da resposta (a documentação traz mais de um). */
function pixTextFrom(order: Row): string {
  for (const c of (order.charges as Row[] | undefined) || []) { const t = (c.qr_code as Row | undefined)?.text; if (t) return String(t); }
  for (const q of (order.qr_codes as Row[] | undefined) || []) if (q.text) return String(q.text);
  const q = order.qr_code as Row | Row[] | undefined;
  if (Array.isArray(q)) { for (const x of q) if (x.text) return String(x.text); } else if (q?.text) return String(q.text);
  return '';
}

/** Cria um pedido Pix no PagBank e devolve o QR Code e o "copia e cola" para mostrar no site. */
export async function createPixPayment(user: User, packageId: string, origin: string): Promise<PixView> {
  const pkg = creditPackages.find(p => p.id === packageId);
  if (!pkg) throw new BillingError('Pacote de créditos inválido.');
  // Reaproveita um Pix do mesmo pacote ainda válido (evita vários QR Codes abertos para a mesma compra).
  const sql = await db();
  const [open] = await sql`select * from app.payments where user_id=${user.id} and package_id=${pkg.id} and method='pix'
    and status='pending' and pix_expires>${Date.now() + 3 * 60000} order by created_at desc limit 1`;
  if (open?.pix_text) return pixView(open);

  const id = randomUUID(), now = Date.now(), expires = now + PIX_MINUTES * 60000;
  let orderId: string | null = null, text: string;
  if (simulationEnabled()) {
    text = `00020126SIMULACAO-CHAMA-O-PAI-${id}`;
  } else {
    const cpf = await customerCpf(user.id);
    const order = await pagbank('/orders', {
      method: 'POST',
      headers: {'x-idempotency-key': id},
      body: JSON.stringify({
        reference_id: id,
        customer: {name: user.name, email: user.email, tax_id: cpf},
        items: [{reference_id: pkg.id, name: `Créditos Chama o Pai ${cents(pkg.amount)}`, quantity: 1, unit_amount: pkg.amount}],
        charges: [{reference_id: id, description: `Créditos Chama o Pai ${cents(pkg.amount)}`, amount: {value: pkg.amount, currency: 'BRL'},
          payment_method: {type: 'PIX', pix: {expiration_date: new Date(expires).toISOString().replace(/\.\d{3}Z$/, 'Z')}}}],
        // O PagBank só aceita aviso em endereço HTTPS (no teste local o saldo é conferido pela própria tela).
        ...(origin.startsWith('https://') && {notification_urls: [`${origin}/api/webhooks/pagbank/`]}),
      }),
    });
    orderId = String(order.id || '');
    text = pixTextFrom(order);
    if (!orderId.startsWith('ORDE_') || !text) {
      console.error('PagBank: pedido Pix sem código', JSON.stringify(order).slice(0, 800));
      throw new BillingError('Não foi possível gerar o Pix agora. Tente novamente ou pague com cartão.', 502);
    }
  }
  const [row] = await sql`insert into app.payments(id, user_id, package_id, amount, bonus, status, gateway_order_id, created_at, updated_at, method, pix_text, pix_expires)
    values(${id}, ${user.id}, ${pkg.id}, ${pkg.amount}, ${pkg.bonus}, 'pending', ${orderId}, ${now}, ${now}, 'pix', ${text}, ${expires}) returning *`;
  return pixView(row);
}

/** Pix ainda aberto do usuário (para voltar ao QR Code depois de recarregar a página). */
export async function openPix(userId: string): Promise<PixView | null> {
  const sql = await db();
  const [p] = await sql`select * from app.payments where user_id=${userId} and method='pix' and status in ('pending','in_process')
    and pix_expires>${Date.now()} order by created_at desc limit 1`;
  return p?.pix_text ? pixView(p) : null;
}

/** Aplica um status (já traduzido para o nosso vocabulário) ao pedido de créditos. */
async function applyStatus(paymentId: string, status: string, orderId: string | null, paidCents?: number): Promise<string> {
  return transaction(async tx => {
    // Trava o pagamento: dois avisos do PagBank ao mesmo tempo não processam a mesma compra em paralelo.
    const [p] = await tx`select * from app.payments where id=${paymentId} for update`;
    if (!p) throw new BillingError('Pagamento não encontrado.', 404);
    const userId = String(p.user_id), amount = Number(p.amount), bonus = Number(p.bonus);
    const now = Date.now();
    if (status === 'approved' && paidCents !== undefined && paidCents !== amount) {
      // Não credita: fica marcado para revisão manual (e o webhook não fica sendo reenviado).
      console.error('PagBank: valor pago diferente do pedido. Revisar manualmente.', paymentId, paidCents, amount);
      await tx`update app.payments set status='divergent', gateway_order_id=coalesce(${orderId}, gateway_order_id), updated_at=${now} where id=${paymentId}`;
      return 'divergent';
    }
    const current = String(p.status);
    if (status === 'approved') {
      await lockWallet(tx, userId);
      await entry(tx, userId, amount, 'deposit', paymentId, `Compra de créditos · ${cents(amount)}`);
      if (bonus > 0) await entry(tx, userId, bonus, 'bonus', paymentId, `Bônus do pacote · ${cents(bonus)}`);
    } else if (status === 'refunded' || status === 'charged_back') {
      // Só estorna se o crédito chegou a ser lançado. O saldo pode ficar negativo; novas compras com saldo ficam bloqueadas.
      await lockWallet(tx, userId);
      const credited = (await tx`select 1 from app.wallet_entries where kind='deposit' and ref=${paymentId}`).length > 0;
      if (credited) {
        const label = status === 'refunded' ? 'Reembolso' : 'Contestação';
        await entry(tx, userId, -amount, 'reversal', paymentId, `${label} da compra de créditos`);
        if (bonus > 0) await entry(tx, userId, -bonus, 'reversal_bonus', paymentId, `${label}: bônus removido`);
      }
    } else if (['approved', 'refunded', 'charged_back', 'divergent'].includes(current)) {
      return current; // um evento antigo ou de outra tentativa não desfaz um pagamento concluído
    }
    await tx`update app.payments set status=${status}, gateway_order_id=coalesce(${orderId}, gateway_order_id), updated_at=${now} where id=${paymentId}`;
    return status;
  });
}

/** Traduz as cobranças (charges) de um pedido do PagBank para o nosso status. */
function statusFromOrder(order: Row): {status: string; paid?: number} {
  const charges = (order.charges as Row[] | undefined) || [];
  const s = (c: Row) => String(c.status || '').toUpperCase();
  const summary = (c: Row) => ((c.amount as Row | undefined)?.summary || {}) as Row;
  const paid = charges.find(c => s(c) === 'PAID');
  if (paid) {
    const refunded = Number(summary(paid).refunded || 0), total = Number((paid.amount as Row)?.value || 0);
    if (refunded > 0 && refunded >= total) return {status: 'refunded'};
    return {status: 'approved', paid: total};
  }
  if (charges.some(c => /CHARGEBACK|DISPUTE/.test(s(c)))) return {status: 'charged_back'};
  if (charges.some(c => s(c) === 'CANCELED' && Number(summary(c).refunded || 0) > 0)) return {status: 'refunded'};
  if (charges.some(c => s(c) === 'AUTHORIZED' || s(c) === 'IN_ANALYSIS')) return {status: 'in_process'};
  if (charges.some(c => s(c) === 'WAITING')) return {status: 'pending'};
  if (charges.length && charges.every(c => s(c) === 'DECLINED')) return {status: 'rejected'};
  if (charges.length && charges.every(c => s(c) === 'CANCELED' || s(c) === 'DECLINED')) return {status: 'cancelled'};
  return {status: 'pending'};
}

/** Consulta um pedido (ORDE_...) direto na API do PagBank e sincroniza. Nunca confia no conteúdo do webhook. */
export async function syncOrder(orderId: string) {
  if (!/^ORDE_[A-Za-z0-9-]{1,80}$/.test(orderId)) throw new BillingError('Pedido inválido.');
  const order = await pagbank(`/orders/${orderId}`);
  const ref = String(order.reference_id || '');
  const sql = await db();
  if (!(await sql`select 1 from app.payments where id=${ref}`).length) throw new BillingError('Pagamento não encontrado.', 404);
  const charges = (order.charges as Row[] | undefined) || [];
  if (charges.some(c => (c.amount as Row | undefined)?.currency && (c.amount as Row).currency !== 'BRL')) throw new BillingError('Moeda inválida.', 409);
  const {status, paid} = statusFromOrder(order);
  return applyStatus(ref, status, orderId, paid);
}

/** Procura, na resposta do checkout, os pedidos criados a partir dele (o nome do campo não é documentado). */
function ordersInCheckout(ck: Row): string[] {
  const ids = new Set<string>();
  const visit = (v: unknown, depth: number) => {
    if (depth > 3 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(x => visit(x, depth + 1)); return; }
    const o = v as Row;
    if (typeof o.id === 'string' && o.id.startsWith('ORDE_')) ids.add(o.id);
    for (const [k, x] of Object.entries(o)) if (k !== 'links' && typeof x === 'object') visit(x, depth + 1);
  };
  visit(ck, 0);
  return [...ids];
}

/** Sincroniza um pagamento nosso a partir do checkout (usado no retorno à carteira e na verificação periódica). */
export async function syncPayment(paymentId: string, onlyForUser?: string) {
  const sql = await db();
  const [p] = await sql`select * from app.payments where id=${paymentId}`;
  if (!p || (onlyForUser && p.user_id !== onlyForUser)) throw new BillingError('Pagamento não encontrado.', 404);
  if (['approved', 'refunded', 'charged_back', 'divergent'].includes(String(p.status))) return String(p.status);
  if (p.method === 'pix' && simulationEnabled()) return expireIfLate(p, String(p.status));
  if (p.gateway_order_id) return expireIfLate(p, await syncOrder(String(p.gateway_order_id)));
  if (!p.checkout_id) return String(p.status);
  await sql`update app.payments set updated_at=${Date.now()} where id=${paymentId}`;
  const ck = await pagbank(`/checkouts/${p.checkout_id}`);
  let last = String(p.status);
  for (const orderId of ordersInCheckout(ck)) {
    last = await syncOrder(orderId);
    if (last === 'approved') return last;
  }
  const ckStatus = String(ck.status || '').toUpperCase();
  if ((ckStatus === 'EXPIRED' || ckStatus === 'INACTIVE') && (last === 'pending' || last === 'in_process')) return applyStatus(paymentId, 'expired', null);
  return last;
}

/** Pix não pago depois do vencimento (com 2 minutos de folga): marca como expirado. */
async function expireIfLate(p: Row, status: string): Promise<string> {
  if (p.method === 'pix' && (status === 'pending' || status === 'cancelled') && Number(p.pix_expires) + 120000 < Date.now()) return applyStatus(String(p.id), 'expired', null);
  return status;
}

/** Atualiza pagamentos pendentes recentes do usuário (útil quando o webhook ainda não chegou). */
export async function refreshPending(userId: string) {
  if (simulationEnabled() || !process.env.PAGBANK_TOKEN) return;
  const sql = await db();
  const rows = await sql`select id from app.payments where user_id=${userId} and status in ('pending','in_process')
    and (checkout_id is not null or gateway_order_id is not null) and created_at>${Date.now() - 6 * 3600000} and updated_at<${Date.now() - 12000}
    order by created_at desc limit 3`;
  for (const r of rows) await syncPayment(String(r.id)).catch(e => console.error('Sincronização PagBank', e));
}

export async function simulateApproval(paymentId: string, userId: string) {
  if (!simulationEnabled()) throw new BillingError('Simulação desativada.', 403);
  const sql = await db();
  const [p] = await sql`select user_id from app.payments where id=${paymentId}`;
  if (!p || p.user_id !== userId) throw new BillingError('Pagamento não encontrado.', 404);
  return applyStatus(paymentId, 'approved', null);
}

// Chave pública do PagBank para conferir avisos assinados (guardada por 1 hora).
let webhookKey: {key: KeyObject; at: number} | null = null;
async function pagbankWebhookKey(fresh = false) {
  if (!fresh && webhookKey && Date.now() - webhookKey.at < 3600000) return webhookKey.key;
  const r = await pagbank('/public-keys/webhook');
  const key = createPublicKey({key: Buffer.from(String(r.public_key || ''), 'base64'), format: 'der', type: 'spki'});
  webhookKey = {key, at: Date.now()};
  return key;
}

/**
 * Confere se o aviso veio mesmo do PagBank. Aceita os dois formatos da documentação:
 * - novo: x-payload-signature (assinatura ECDSA SHA-256 do corpo bruto, conferida com a chave pública do PagBank);
 * - antigo: x-authenticity-token = SHA-256 de `${token}-${corpo bruto}`.
 * Mesmo aprovado, o aviso só dispara uma nova consulta do pedido na API: o conteúdo nunca é usado para creditar.
 */
export async function verifyWebhook(headers: Headers, rawBody: string) {
  const token = process.env.PAGBANK_WEBHOOK_TOKEN || process.env.PAGBANK_TOKEN;
  if (!token) return false;
  const given = (headers.get('x-authenticity-token') || '').trim().toLowerCase();
  if (given) {
    const expected = createHash('sha256').update(`${token}-${rawBody}`).digest();
    const got = Buffer.from(given, 'hex');
    if (got.length === expected.length && timingSafeEqual(got, expected)) return true;
  }
  const signatures = (headers.get('x-payload-signature') || '').replace(/^\[|\]$/g, '').split(',').map(x => x.trim()).filter(Boolean);
  if (signatures.length) {
    const check = (key: KeyObject) => signatures.some(sig => { try { return verifySignature('sha256', Buffer.from(rawBody), key, Buffer.from(sig, 'base64')); } catch { return false; } });
    try {
      if (check(await pagbankWebhookKey())) return true;
      return check(await pagbankWebhookKey(true)); // a chave pode ter sido trocada pelo PagBank
    } catch (e) { console.error('PagBank: não foi possível obter a chave pública do webhook', e); return false; }
  }
  return !given && process.env.NODE_ENV !== 'production';
}

// ---------- Astral 15: perguntas pagas com saldo ----------

/** Liga a conta de consultor ao perfil: CONSULTANT_ACCOUNTS="pai-vinny=email@exemplo.com,outro=..." */
export function consultantSlugFor(user: User, sql?: Db) {
  return slugForUser(user, sql);
}

const perQuestion = (o: Row) => Math.floor(Number(o.price) / Number(o.count));

const sg = globalThis as typeof globalThis & {__chamaSettleRun?: Promise<void>; __chamaSettleAt?: number};

/**
 * Estorna perguntas vencidas e pedidos expirados. Roda sob demanda (ao abrir carteira e pedidos), no máximo
 * a cada 20s: chamadas ao mesmo tempo aproveitam a mesma volta. Cada estorno tem trava e não se repete.
 */
export async function settle() {
  if (sg.__chamaSettleRun) return sg.__chamaSettleRun;
  if (Date.now() - (sg.__chamaSettleAt || 0) < 20000) return;
  sg.__chamaSettleRun = runSettle().finally(() => { sg.__chamaSettleAt = Date.now(); sg.__chamaSettleRun = undefined; });
  return sg.__chamaSettleRun;
}

async function runSettle() {
  const sql = await db(), now = Date.now();
  const late = await sql`select q.id, o.user_id, o.price, o.count, o.unlimited from app.questions q join app.question_orders o on o.id=q.order_id
    where q.status='aguardando' and q.deadline<${now}`;
  for (const q of late) await transaction(async tx => {
    await lockWallet(tx, String(q.user_id));
    const r = await tx`update app.questions set status='estornada' where id=${String(q.id)} and status='aguardando'`;
    if (r.count && !q.unlimited) await entry(tx, String(q.user_id), perQuestion(q), 'refund', `q:${q.id}`, 'Pergunta sem resposta no prazo · valor devolvido');
  });
  const expired = await sql`select * from app.question_orders where closed_at is null and expires_at<${now}`;
  for (const o of expired) await transaction(async tx => {
    await lockWallet(tx, String(o.user_id));
    const r = await tx`update app.question_orders set closed_at=${now} where id=${String(o.id)} and closed_at is null`;
    if (!r.count) return; // outro processo já fechou
    const [{n}] = await tx`select count(*) as n from app.questions where order_id=${String(o.id)}`;
    const unused = Number(o.count) - Number(n);
    if (unused > 0 && !o.unlimited) await entry(tx, String(o.user_id), unused * perQuestion(o), 'refund', `o:${o.id}`, `${unused} pergunta(s) não usada(s) · valor devolvido`);
  });
}

export async function createQuestionOrder(user: User, consultantSlug: string, count: number, topic: string) {
  if (user.role !== 'cliente') throw new BillingError('Entre com uma conta de cliente para contratar.', 403);
  const person = await findConsultant(consultantSlug);
  if (!person || person.demo || !person.questions) throw new BillingError('Este consultor não está disponível para atendimento.');
  if (!person.specialties.includes(topic)) throw new BillingError('Modalidade inválida para este consultor.');
  const pkg = questionPackages.find(p => p.count === count);
  if (!pkg) throw new BillingError('Pacote de perguntas inválido.');
  return transaction(async tx => {
    await lockWallet(tx, user.id);
    const unlimited = unlimitedCredits(user);
    const total = await walletTotal(tx, user.id);
    if (!unlimited && total < pkg.price) throw new BillingError(`Saldo insuficiente: faltam ${cents(pkg.price - total)}.`, 402, 'insufficient');
    const id = randomUUID(), now = Date.now();
    await tx`insert into app.question_orders(id, user_id, consultant, topic, count, price, created_at, expires_at, unlimited)
      values(${id}, ${user.id}, ${person.slug}, ${topic}, ${pkg.count}, ${pkg.price}, ${now}, ${now + ORDER_VALID_DAYS * 86400000}, ${unlimited})`;
    const what = `Astral 15 · ${pkg.count} ${pkg.count === 1 ? 'pergunta' : 'perguntas'} com ${person.name}`;
    await entry(tx, user.id, unlimited ? 0 : -pkg.price, 'charge', id, unlimited ? `${what} · ${COURTESY} (${cents(pkg.price)})` : what);
    return id;
  });
}

async function loadOrder(user: User, id: string, sql: Db, forUpdate = false) {
  const [o] = forUpdate ? await sql`select * from app.question_orders where id=${id} for update` : await sql`select * from app.question_orders where id=${id}`;
  const slug = await consultantSlugFor(user, sql);
  if (!o || (o.user_id !== user.id && o.consultant !== slug)) throw new BillingError('Atendimento não encontrado.', 404);
  return {o, asConsultant: o.consultant === slug && o.user_id !== user.id};
}

/** Monta a visão de vários pedidos com poucas consultas ao banco (perguntas, nomes de clientes e consultores de uma vez). */
async function views(orders: Row[], asConsultant: boolean, sql: Db) {
  if (!orders.length) return [];
  const ids = orders.map(o => String(o.id));
  const qs = await sql`select id, order_id, body, answer, status, asked_at, answered_at, deadline from app.questions where order_id in ${sql(ids)} order by asked_at`;
  const clients = new Map<string, string>();
  if (asConsultant) {
    const userIds = [...new Set(orders.map(o => String(o.user_id)))];
    for (const r of await sql`select id::text as id, name from public.profiles where id::text in ${sql(userIds)}`) clients.set(String(r.id), String(r.name));
  }
  const nameOf = await consultantNames(orders.map(o => String(o.consultant)), sql);
  return orders.map(o => {
    const mine = qs.filter(q => q.order_id === o.id).map(({order_id: _, ...q}) => q);
    const open = !o.closed_at && Number(o.expires_at) > Date.now();
    const client = clients.get(String(o.user_id));
    return {
      id: o.id, consultant: nameOf(String(o.consultant)), consultantSlug: o.consultant, topic: o.topic, count: Number(o.count), price: Number(o.price),
      createdAt: Number(o.created_at), expiresAt: Number(o.expires_at), open, remaining: open ? Number(o.count) - mine.length : 0,
      pending: mine.filter(q => q.status === 'aguardando').length, clientName: client ? client.split(' ')[0] : undefined,
      asConsultant, questions: mine,
    };
  });
}

export async function listOrders(user: User) {
  await settle();
  const sql = await db();
  const slug = await consultantSlugFor(user, sql);
  const rows = slug
    ? await sql`select * from app.question_orders where consultant=${slug} order by created_at desc limit 100`
    : await sql`select * from app.question_orders where user_id=${user.id} order by created_at desc limit 100`;
  return views([...rows], Boolean(slug), sql);
}

export async function getOrder(user: User, id: string) {
  await settle();
  const sql = await db();
  const {o, asConsultant} = await loadOrder(user, id, sql);
  return (await views([o], asConsultant, sql))[0];
}

export async function askQuestion(user: User, orderId: string, text: string) {
  const body = text.trim();
  if (body.length < 3 || body.length > QUESTION_MAX) throw new BillingError(`Escreva sua pergunta com 3 a ${QUESTION_MAX} caracteres.`);
  await settle();
  await transaction(async tx => {
    const {o, asConsultant} = await loadOrder(user, orderId, tx, true);
    if (asConsultant || o.user_id !== user.id) throw new BillingError('Apenas o cliente pode enviar perguntas.', 403);
    if (o.closed_at || Number(o.expires_at) < Date.now()) throw new BillingError('Este atendimento foi encerrado.');
    const [{n}] = await tx`select count(*) as n from app.questions where order_id=${orderId}`;
    if (Number(n) >= Number(o.count)) throw new BillingError('Você já usou todas as perguntas deste pacote.');
    const now = Date.now();
    await tx`insert into app.questions(id, order_id, body, status, asked_at, deadline)
      values(${randomUUID()}, ${orderId}, ${body}, 'aguardando', ${now}, ${now + ANSWER_DEADLINE_HOURS * 3600000})`;
  });
}

export async function answerQuestion(user: User, orderId: string, questionId: string, text: string) {
  const body = text.trim();
  if (body.length < 3 || body.length > ANSWER_MAX) throw new BillingError(`Escreva a resposta com 3 a ${ANSWER_MAX} caracteres.`);
  await settle();
  await transaction(async tx => {
    const {asConsultant} = await loadOrder(user, orderId, tx);
    if (!asConsultant) throw new BillingError('Apenas o consultor pode responder.', 403);
    const r = await tx`update app.questions set answer=${body}, status='respondida', answered_at=${Date.now()}
      where id=${questionId} and order_id=${orderId} and status='aguardando'`;
    if (!r.count) throw new BillingError('Esta pergunta não aceita mais resposta (já respondida ou com prazo vencido).');
  });
}
