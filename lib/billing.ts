// Carteira de créditos, pagamentos do PagBank e pedidos do Astral 15.
// Regra de ouro: o saldo NUNCA é um campo editável. Ele é a soma de lançamentos imutáveis
// (wallet_entries), e cada lançamento tem uma chave única (kind, ref) que impede crédito em dobro.
import {randomUUID, createHash, timingSafeEqual, verify as verifySignature, createPublicKey, type KeyObject} from 'node:crypto';
import QRCode from 'qrcode';
import {db, decrypt} from './auth-server';
import {adminClient} from './supabase';
import {BillingError} from './errors';
import {findConsultant, consultantName, slugForUser} from './profiles';
import {creditPackages, questionPackages, ANSWER_DEADLINE_HOURS, ORDER_VALID_DAYS, QUESTION_MAX, ANSWER_MAX, cents} from './billing-config';

export type User = {id: string; name: string; email: string; role: string};
type Row = Record<string, unknown>;

let ready = false;
export function store() {
  const d = db();
  if (!ready) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS wallet_entries(
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL,
        ref TEXT NOT NULL, description TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(kind, ref));
      CREATE INDEX IF NOT EXISTS wallet_user ON wallet_entries(user_id, created_at);
      CREATE TABLE IF NOT EXISTS payments(
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, package_id TEXT NOT NULL, amount INTEGER NOT NULL,
        bonus INTEGER NOT NULL, status TEXT NOT NULL, gateway_order_id TEXT, checkout_id TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS question_orders(
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, consultant TEXT NOT NULL, topic TEXT NOT NULL,
        count INTEGER NOT NULL, price INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        closed_at INTEGER);
      CREATE INDEX IF NOT EXISTS orders_user ON question_orders(user_id, created_at);
      CREATE INDEX IF NOT EXISTS orders_consultant ON question_orders(consultant, created_at);
      CREATE TABLE IF NOT EXISTS questions(
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL, body TEXT NOT NULL, answer TEXT, status TEXT NOT NULL,
        asked_at INTEGER NOT NULL, answered_at INTEGER, deadline INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS questions_order ON questions(order_id, asked_at);
    `);
    // Migração: bancos criados na versão com Mercado Pago usavam outros nomes de coluna.
    const cols = (d.prepare('PRAGMA table_info(payments)').all() as Row[]).map(c => String(c.name));
    if (cols.includes('mp_payment_id')) d.exec('ALTER TABLE payments RENAME COLUMN mp_payment_id TO gateway_order_id');
    if (cols.includes('preference_id')) d.exec('ALTER TABLE payments RENAME COLUMN preference_id TO checkout_id');
    // Pix na tela do site: forma de pagamento, código "copia e cola" e validade do QR Code.
    const now = (d.prepare('PRAGMA table_info(payments)').all() as Row[]).map(c => String(c.name));
    if (!now.includes('method')) d.exec("ALTER TABLE payments ADD COLUMN method TEXT NOT NULL DEFAULT 'checkout'");
    if (!now.includes('pix_text')) d.exec('ALTER TABLE payments ADD COLUMN pix_text TEXT');
    if (!now.includes('pix_expires')) d.exec('ALTER TABLE payments ADD COLUMN pix_expires INTEGER');
    ready = true;
  }
  return d;
}

export {BillingError} from './errors';

export function transaction<T>(fn: () => T): T {
  const d = store();
  d.exec('BEGIN IMMEDIATE');
  try { const r = fn(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; }
}

/** Insere um lançamento; retorna false se (kind, ref) já existia (idempotência). */
export function entry(userId: string, amount: number, kind: string, ref: string, description: string) {
  const r = store().prepare('INSERT OR IGNORE INTO wallet_entries VALUES(?,?,?,?,?,?,?)')
    .run(randomUUID(), userId, amount, kind, ref, description, Date.now());
  return Number(r.changes) > 0;
}

export function balance(userId: string) {
  settle();
  const r = store().prepare('SELECT COALESCE(SUM(amount),0) AS total FROM wallet_entries WHERE user_id=?').get(userId) as Row;
  return Number(r.total);
}

export function walletTotal(userId: string) {
  return Number((store().prepare('SELECT COALESCE(SUM(amount),0) AS t FROM wallet_entries WHERE user_id=?').get(userId) as Row).t);
}

/** Extrato. Os minutos de uma consulta ao vivo (um lançamento por minuto) aparecem agrupados numa linha. */
export function statement(userId: string, limit = 50) {
  return store().prepare(`
    SELECT amount, kind, description, created_at FROM (
      SELECT amount, kind, description, created_at, rowid AS r FROM wallet_entries WHERE user_id=? AND kind<>'live'
      UNION ALL
      SELECT SUM(amount), 'live', MIN(description) || ' · ' || COUNT(*) || ' min', MAX(created_at), MAX(rowid)
        FROM wallet_entries WHERE user_id=? AND kind='live' GROUP BY substr(ref, 1, instr(ref, ':') - 1)
    ) ORDER BY created_at DESC, r DESC LIMIT ?`)
    .all(userId, userId, limit) as {amount: number; kind: string; description: string; created_at: number}[];
}

export function pendingPayments(userId: string) {
  return store().prepare("SELECT id, amount, bonus, status, created_at FROM payments WHERE user_id=? AND status IN ('pending','in_process') AND created_at>? ORDER BY created_at DESC LIMIT 5")
    .all(userId, Date.now() - 6 * 3600000) as Row[];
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
  const id = randomUUID(), now = Date.now();
  store().prepare('INSERT INTO payments(id,user_id,package_id,amount,bonus,status,gateway_order_id,checkout_id,created_at,updated_at,method) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id, user.id, pkg.id, pkg.amount, pkg.bonus, 'pending', null, null, now, now, 'card');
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
  store().prepare('UPDATE payments SET checkout_id=? WHERE id=?').run(String(checkout.id), id);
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
  const open = store().prepare("SELECT * FROM payments WHERE user_id=? AND package_id=? AND method='pix' AND status='pending' AND pix_expires>? ORDER BY created_at DESC LIMIT 1")
    .get(user.id, pkg.id, Date.now() + 3 * 60000) as Row | undefined;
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
  store().prepare('INSERT INTO payments(id,user_id,package_id,amount,bonus,status,gateway_order_id,checkout_id,created_at,updated_at,method,pix_text,pix_expires) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, user.id, pkg.id, pkg.amount, pkg.bonus, 'pending', orderId, null, now, now, 'pix', text, expires);
  return pixView(store().prepare('SELECT * FROM payments WHERE id=?').get(id) as Row);
}

/** Pix ainda aberto do usuário (para voltar ao QR Code depois de recarregar a página). */
export async function openPix(userId: string): Promise<PixView | null> {
  const p = store().prepare("SELECT * FROM payments WHERE user_id=? AND method='pix' AND status IN ('pending','in_process') AND pix_expires>? ORDER BY created_at DESC LIMIT 1").get(userId, Date.now()) as Row | undefined;
  return p?.pix_text ? pixView(p) : null;
}

/** Aplica um status (já traduzido para o nosso vocabulário) ao pedido de créditos. */
function applyStatus(paymentId: string, status: string, orderId: string | null, paidCents?: number) {
  return transaction(() => {
    const p = store().prepare('SELECT * FROM payments WHERE id=?').get(paymentId) as Row | undefined;
    if (!p) throw new BillingError('Pagamento não encontrado.', 404);
    const userId = String(p.user_id), amount = Number(p.amount), bonus = Number(p.bonus);
    if (status === 'approved' && paidCents !== undefined && paidCents !== amount) {
      // Não credita: fica marcado para revisão manual (e o webhook não fica sendo reenviado).
      console.error('PagBank: valor pago diferente do pedido. Revisar manualmente.', paymentId, paidCents, amount);
      store().prepare("UPDATE payments SET status='divergent', gateway_order_id=COALESCE(?,gateway_order_id), updated_at=? WHERE id=?").run(orderId, Date.now(), paymentId);
      return 'divergent';
    }
    const current = String(p.status);
    if (status === 'approved') {
      entry(userId, amount, 'deposit', paymentId, `Compra de créditos · ${cents(amount)}`);
      if (bonus > 0) entry(userId, bonus, 'bonus', paymentId, `Bônus do pacote · ${cents(bonus)}`);
    } else if (status === 'refunded' || status === 'charged_back') {
      // Só estorna se o crédito chegou a ser lançado. O saldo pode ficar negativo; novas compras com saldo ficam bloqueadas.
      const credited = store().prepare("SELECT 1 FROM wallet_entries WHERE kind='deposit' AND ref=?").get(paymentId);
      if (credited) {
        const label = status === 'refunded' ? 'Reembolso' : 'Contestação';
        entry(userId, -amount, 'reversal', paymentId, `${label} da compra de créditos`);
        if (bonus > 0) entry(userId, -bonus, 'reversal_bonus', paymentId, `${label}: bônus removido`);
      }
    } else if (['approved', 'refunded', 'charged_back', 'divergent'].includes(current)) {
      return current; // um evento antigo ou de outra tentativa não desfaz um pagamento concluído
    }
    store().prepare('UPDATE payments SET status=?, gateway_order_id=COALESCE(?,gateway_order_id), updated_at=? WHERE id=?').run(status, orderId, Date.now(), paymentId);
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
  if (!store().prepare('SELECT 1 FROM payments WHERE id=?').get(ref)) throw new BillingError('Pagamento não encontrado.', 404);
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
  const p = store().prepare('SELECT * FROM payments WHERE id=?').get(paymentId) as Row | undefined;
  if (!p || (onlyForUser && p.user_id !== onlyForUser)) throw new BillingError('Pagamento não encontrado.', 404);
  if (['approved', 'refunded', 'charged_back', 'divergent'].includes(String(p.status))) return String(p.status);
  if (p.method === 'pix' && simulationEnabled()) return expireIfLate(p, String(p.status));
  if (p.gateway_order_id) return expireIfLate(p, await syncOrder(String(p.gateway_order_id)));
  if (!p.checkout_id) return String(p.status);
  store().prepare('UPDATE payments SET updated_at=? WHERE id=?').run(Date.now(), paymentId);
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
function expireIfLate(p: Row, status: string) {
  if (p.method === 'pix' && (status === 'pending' || status === 'cancelled') && Number(p.pix_expires) + 120000 < Date.now()) return applyStatus(String(p.id), 'expired', null);
  return status;
}

/** Atualiza pagamentos pendentes recentes do usuário (útil quando o webhook ainda não chegou). */
export async function refreshPending(userId: string) {
  if (simulationEnabled() || !process.env.PAGBANK_TOKEN) return;
  const rows = store().prepare("SELECT id FROM payments WHERE user_id=? AND status IN ('pending','in_process') AND (checkout_id IS NOT NULL OR gateway_order_id IS NOT NULL) AND created_at>? AND updated_at<? ORDER BY created_at DESC LIMIT 3")
    .all(userId, Date.now() - 6 * 3600000, Date.now() - 12000) as Row[];
  for (const r of rows) await syncPayment(String(r.id)).catch(e => console.error('Sincronização PagBank', e));
}

export function simulateApproval(paymentId: string, userId: string) {
  if (!simulationEnabled()) throw new BillingError('Simulação desativada.', 403);
  const p = store().prepare('SELECT user_id FROM payments WHERE id=?').get(paymentId) as Row | undefined;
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
export function consultantSlugFor(user: User) {
  return slugForUser(user);
}

const perQuestion = (o: Row) => Math.floor(Number(o.price) / Number(o.count));

/** Estorna perguntas vencidas e pedidos expirados. Roda sob demanda (sem cron). */
export function settle() {
  const d = store(), now = Date.now();
  const late = d.prepare(`SELECT q.id, q.order_id, o.user_id, o.price, o.count FROM questions q JOIN question_orders o ON o.id=q.order_id
    WHERE q.status='aguardando' AND q.deadline<?`).all(now) as Row[];
  for (const q of late) transaction(() => {
    const r = d.prepare("UPDATE questions SET status='estornada' WHERE id=? AND status='aguardando'").run(String(q.id));
    if (Number(r.changes)) entry(String(q.user_id), perQuestion(q), 'refund', `q:${q.id}`, 'Pergunta sem resposta no prazo · valor devolvido');
  });
  const expired = d.prepare('SELECT * FROM question_orders WHERE closed_at IS NULL AND expires_at<?').all(now) as Row[];
  for (const o of expired) transaction(() => {
    const asked = Number((d.prepare('SELECT COUNT(*) AS n FROM questions WHERE order_id=?').get(String(o.id)) as Row).n);
    const unused = Number(o.count) - asked;
    if (unused > 0) entry(String(o.user_id), unused * perQuestion(o), 'refund', `o:${o.id}`, `${unused} pergunta(s) não usada(s) · valor devolvido`);
    d.prepare('UPDATE question_orders SET closed_at=? WHERE id=?').run(now, String(o.id));
  });
}

export function createQuestionOrder(user: User, consultantSlug: string, count: number, topic: string) {
  if (user.role !== 'cliente') throw new BillingError('Entre com uma conta de cliente para contratar.', 403);
  const person = findConsultant(consultantSlug);
  if (!person || person.demo || !person.questions) throw new BillingError('Este consultor não está disponível para atendimento.');
  if (!person.specialties.includes(topic)) throw new BillingError('Modalidade inválida para este consultor.');
  const pkg = questionPackages.find(p => p.count === count);
  if (!pkg) throw new BillingError('Pacote de perguntas inválido.');
  return transaction(() => {
    const total = Number((store().prepare('SELECT COALESCE(SUM(amount),0) AS t FROM wallet_entries WHERE user_id=?').get(user.id) as Row).t);
    if (total < pkg.price) throw new BillingError(`Saldo insuficiente: faltam ${cents(pkg.price - total)}.`, 402, 'insufficient');
    const id = randomUUID(), now = Date.now();
    store().prepare('INSERT INTO question_orders VALUES(?,?,?,?,?,?,?,?,?)').run(id, user.id, person.slug, topic, pkg.count, pkg.price, now, now + ORDER_VALID_DAYS * 86400000, null);
    entry(user.id, -pkg.price, 'charge', id, `Astral 15 · ${pkg.count} ${pkg.count === 1 ? 'pergunta' : 'perguntas'} com ${person.name}`);
    return id;
  });
}

function loadOrder(user: User, id: string) {
  const o = store().prepare('SELECT * FROM question_orders WHERE id=?').get(id) as Row | undefined;
  const slug = consultantSlugFor(user);
  if (!o || (o.user_id !== user.id && o.consultant !== slug)) throw new BillingError('Atendimento não encontrado.', 404);
  return {o, asConsultant: o.consultant === slug && o.user_id !== user.id};
}

function view(o: Row, asConsultant: boolean) {
  const qs = store().prepare('SELECT id, body, answer, status, asked_at, answered_at, deadline FROM questions WHERE order_id=? ORDER BY asked_at').all(String(o.id)) as Row[];
  const client = asConsultant ? store().prepare('SELECT name FROM users WHERE id=?').get(String(o.user_id)) as Row | undefined : undefined;
  const open = !o.closed_at && Number(o.expires_at) > Date.now();
  return {
    id: o.id, consultant: consultantName(String(o.consultant)), consultantSlug: o.consultant, topic: o.topic, count: o.count, price: o.price,
    createdAt: o.created_at, expiresAt: o.expires_at, open, remaining: open ? Number(o.count) - qs.length : 0,
    pending: qs.filter(q => q.status === 'aguardando').length, clientName: client ? String(client.name).split(' ')[0] : undefined,
    asConsultant, questions: qs,
  };
}

export function listOrders(user: User) {
  settle();
  const slug = consultantSlugFor(user);
  const rows = (slug
    ? store().prepare('SELECT * FROM question_orders WHERE consultant=? ORDER BY created_at DESC LIMIT 100').all(slug)
    : store().prepare('SELECT * FROM question_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user.id)) as Row[];
  return rows.map(o => view(o, Boolean(slug)));
}

export function getOrder(user: User, id: string) {
  settle();
  const {o, asConsultant} = loadOrder(user, id);
  return view(o, asConsultant);
}

export function askQuestion(user: User, orderId: string, text: string) {
  const body = text.trim();
  if (body.length < 3 || body.length > QUESTION_MAX) throw new BillingError(`Escreva sua pergunta com 3 a ${QUESTION_MAX} caracteres.`);
  settle();
  return transaction(() => {
    const {o, asConsultant} = loadOrder(user, orderId);
    if (asConsultant || o.user_id !== user.id) throw new BillingError('Apenas o cliente pode enviar perguntas.', 403);
    if (o.closed_at || Number(o.expires_at) < Date.now()) throw new BillingError('Este atendimento foi encerrado.');
    const asked = Number((store().prepare('SELECT COUNT(*) AS n FROM questions WHERE order_id=?').get(orderId) as Row).n);
    if (asked >= Number(o.count)) throw new BillingError('Você já usou todas as perguntas deste pacote.');
    const now = Date.now();
    store().prepare('INSERT INTO questions VALUES(?,?,?,?,?,?,?,?)').run(randomUUID(), orderId, body, null, 'aguardando', now, null, now + ANSWER_DEADLINE_HOURS * 3600000);
  });
}

export function answerQuestion(user: User, orderId: string, questionId: string, text: string) {
  const body = text.trim();
  if (body.length < 3 || body.length > ANSWER_MAX) throw new BillingError(`Escreva a resposta com 3 a ${ANSWER_MAX} caracteres.`);
  settle();
  return transaction(() => {
    const {asConsultant} = loadOrder(user, orderId);
    if (!asConsultant) throw new BillingError('Apenas o consultor pode responder.', 403);
    const r = store().prepare("UPDATE questions SET answer=?, status='respondida', answered_at=? WHERE id=? AND order_id=? AND status='aguardando'")
      .run(body, Date.now(), questionId, orderId);
    if (!Number(r.changes)) throw new BillingError('Esta pergunta não aceita mais resposta (já respondida ou com prazo vencido).');
  });
}
