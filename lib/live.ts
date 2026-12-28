// Consultas ao vivo por minuto (chat, voz e vídeo) com LiveKit.
//
// Ciclo de uma consulta:
//   requested  → o cliente chamou; o consultor tem LIVE_REQUEST_TIMEOUT_S para aceitar
//   accepted   → aceito; aguardando os dois entrarem na sala
//   active     → os dois estão conectados; a cobrança corre por minuto iniciado
//   ended | declined | cancelled | expired
//
// A cobrança é feita SOMENTE pelo servidor: cada minuto é um lançamento na carteira com chave
// única `${sessão}:${minuto}`, então nunca é cobrado duas vezes. Quem dita a presença são os
// "sinais de vida" (heartbeats) enviados pelas duas pontas e, se configurado, o webhook do LiveKit.
import {randomUUID} from 'node:crypto';
import {AccessToken, RoomServiceClient, TrackSource, WebhookReceiver} from 'livekit-server-sdk';
import {store, transaction, entry, walletTotal, BillingError, consultantSlugFor, type User} from './billing';
import {listConsultants, findConsultant, consultantName} from './profiles';
import type {PresenceStats} from './profile-options';
import {rateFor, liveModes, LIVE_MIN_START_MINUTES, LIVE_LOW_BALANCE_MINUTES, LIVE_REQUEST_TIMEOUT_S, LIVE_MAX_MINUTES, cents, type LiveMode} from './billing-config';

type Row = Record<string, unknown>;
const OPEN = ['requested', 'accepted', 'active'];
const PRESENCE_TTL = 60_000;    // painel do consultor sinaliza a cada ~20s
const BEAT_FRESH = 25_000;      // as duas pontas precisam ter sinalizado nesse intervalo para iniciar
const BEAT_LOST = 45_000;       // sem sinal por esse tempo durante a consulta: encerra
const ACCEPT_TO_START = 120_000; // aceito, mas ninguém conectou: expira sem cobrança

let ready = false;
function live() {
  const d = store();
  if (!ready) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS consultant_presence(slug TEXT PRIMARY KEY, online INTEGER NOT NULL, last_seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS live_sessions(
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, consultant TEXT NOT NULL, mode TEXT NOT NULL, topic TEXT NOT NULL,
        rate INTEGER NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, accepted_at INTEGER, started_at INTEGER,
        ended_at INTEGER, billed_minutes INTEGER NOT NULL DEFAULT 0, end_reason TEXT,
        client_seen INTEGER NOT NULL DEFAULT 0, consultant_seen INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS live_user ON live_sessions(user_id, created_at);
      CREATE INDEX IF NOT EXISTS live_consultant ON live_sessions(consultant, status);
      CREATE TABLE IF NOT EXISTS live_messages(id TEXT PRIMARY KEY, session_id TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS live_messages_session ON live_messages(session_id, created_at);
      CREATE TABLE IF NOT EXISTS presence_time(slug TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL, seconds INTEGER NOT NULL,
        PRIMARY KEY(slug, day, hour));
    `);
    ready = true;
  }
  return d;
}

// ---------- LiveKit ----------

function livekitEnv() {
  const url = process.env.LIVEKIT_URL, key = process.env.LIVEKIT_API_KEY, secret = process.env.LIVEKIT_API_SECRET;
  return url && key && secret ? {url, key, secret} : null;
}
export const livekitConfigured = () => livekitEnv() !== null;
const roomName = (id: string) => `consulta-${id}`;

function roomService() {
  const env = livekitEnv();
  return env ? new RoomServiceClient(env.url.replace(/^ws/, 'http'), env.key, env.secret) : null;
}

/** Derruba a sala no LiveKit ao encerrar (melhor esforço; a cobrança já parou no servidor). */
function closeRoom(id: string) {
  roomService()?.deleteRoom(roomName(id)).catch(() => {});
}

export async function issueToken(user: User, id: string) {
  const env = livekitEnv();
  if (!env) throw new BillingError('Chamadas de voz e vídeo indisponíveis: configure o LiveKit no servidor.', 503, 'livekit');
  const {s, side} = load(user, id);
  if (s.status !== 'accepted' && s.status !== 'active') throw new BillingError('Esta consulta não está em andamento.', 409);
  const mode = String(s.mode) as LiveMode;
  const sources = mode === 'video' ? [TrackSource.CAMERA, TrackSource.MICROPHONE] : mode === 'voz' ? [TrackSource.MICROPHONE] : [];
  const at = new AccessToken(env.key, env.secret, {identity: `${side}-${user.id}`, name: user.name.split(' ')[0], ttl: '15m'});
  at.addGrant({room: roomName(id), roomJoin: true, canSubscribe: true, canPublishData: true, canPublish: sources.length > 0, canPublishSources: sources});
  return {url: env.url, token: await at.toJwt()};
}

/** Webhook do LiveKit: participante saiu ou sala acabou → a cobrança para imediatamente. */
export async function handleLivekitWebhook(body: string, auth: string | null) {
  const env = livekitEnv();
  if (!env) return;
  const event = await new WebhookReceiver(env.key, env.secret).receive(body, auth ?? undefined);
  const id = event.room?.name?.replace(/^consulta-/, '');
  if (!id || id === event.room?.name) return;
  const s = live().prepare('SELECT * FROM live_sessions WHERE id=?').get(id) as Row | undefined;
  if (!s || !OPEN.includes(String(s.status))) return;
  if (event.event === 'room_finished') return finish(s, 'Sala encerrada');
  if (event.event === 'participant_left') {
    const who = event.participant?.identity?.startsWith('consultor-') ? 'consultant_seen' : 'client_seen';
    live().prepare(`UPDATE live_sessions SET ${who}=0 WHERE id=?`).run(id);
    tick(id);
  }
}

// ---------- Presença do consultor ----------

// Não chama tick(): é usada dentro de transações (tick também abre transações).
export function consultantState(slug: string): 'online' | 'busy' | 'offline' {
  const p = live().prepare('SELECT * FROM consultant_presence WHERE slug=?').get(slug) as Row | undefined;
  if (!p || !Number(p.online) || Number(p.last_seen) < Date.now() - PRESENCE_TTL) return 'offline';
  const busy = live().prepare(`SELECT 1 FROM live_sessions WHERE consultant=? AND status IN ('accepted','active')`).get(slug);
  return busy ? 'busy' : 'online';
}

export function setPresence(user: User, online: boolean) {
  const slug = consultantSlugFor(user);
  if (!slug) throw new BillingError('Conta de consultor ainda não vinculada a um perfil.', 403);
  const now = Date.now();
  // Soma o tempo online desde o último sinal (sinais a cada ~20s; intervalo maior que PRESENCE_TTL não conta).
  const prev = live().prepare('SELECT * FROM consultant_presence WHERE slug=?').get(slug) as Row | undefined;
  if (prev && Number(prev.online) && now - Number(prev.last_seen) <= PRESENCE_TTL) {
    const {day, hour} = localTime(now);
    live().prepare('INSERT INTO presence_time VALUES(?,?,?,?) ON CONFLICT(slug, day, hour) DO UPDATE SET seconds=seconds+excluded.seconds')
      .run(slug, day, hour, Math.round((now - Number(prev.last_seen)) / 1000));
  }
  live().prepare('INSERT INTO consultant_presence VALUES(?,?,?) ON CONFLICT(slug) DO UPDATE SET online=excluded.online, last_seen=excluded.last_seen')
    .run(slug, online ? 1 : 0, now);
  return slug;
}

// ---------- Tempo na plataforma ----------

const TZ = 'America/Sao_Paulo';
const fmt = new Intl.DateTimeFormat('en-CA', {timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'});
function localTime(t: number) {
  const p = Object.fromEntries(fmt.formatToParts(t).map(x => [x.type, x.value]));
  return {day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour)};
}
const PERIODS = [
  {label: 'Madrugada', range: '0h–6h', from: 0, to: 6}, {label: 'Manhã', range: '6h–12h', from: 6, to: 12},
  {label: 'Tarde', range: '12h–18h', from: 12, to: 18}, {label: 'Noite', range: '18h–24h', from: 18, to: 24},
];
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const joinPt = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`;

/** Quanto e quando o consultor costuma ficar online (últimos 30 dias, horário de Brasília). */
export function presenceStats(slug: string, since?: number): PresenceStats {
  const from = localTime(Date.now() - 30 * 86400_000).day;
  const rows = live().prepare('SELECT day, hour, seconds FROM presence_time WHERE slug=? AND day>=?').all(slug, from) as Row[];
  const first = live().prepare('SELECT MIN(day) AS d FROM presence_time WHERE slug=?').get(slug) as Row;
  const total = rows.reduce((a, r) => a + Number(r.seconds), 0);
  const share = (n: number) => total ? Math.round(n / total * 100) : 0;
  const periods = PERIODS.map(p => ({label: p.label, range: p.range,
    share: share(rows.filter(r => Number(r.hour) >= p.from && Number(r.hour) < p.to).reduce((a, r) => a + Number(r.seconds), 0))}));
  const byDay = WEEKDAYS.map((label, i) => ({label,
    share: share(rows.filter(r => new Date(`${r.day}T12:00:00Z`).getUTCDay() === i).reduce((a, r) => a + Number(r.seconds), 0))}));
  const weekdays = [...byDay.slice(1), byDay[0]]; // seg → dom
  const firstDay = first?.d ? Date.parse(`${first.d}T12:00:00Z`) : null;
  // Resumo: períodos e dias com presença relevante (acima de 20% / 12% do tempo).
  const topPeriods = [...periods].sort((a, b) => b.share - a.share).filter((p, i) => p.share >= 20 || (i === 0 && p.share > 0)).slice(0, 2);
  const topDays = [...weekdays].sort((a, b) => b.share - a.share).filter(d => d.share >= 12).slice(0, 3)
    .sort((a, b) => weekdays.indexOf(a) - weekdays.indexOf(b));
  const usual = total < 1800 ? null : [joinPt(topPeriods.map(p => p.label)), topDays.length && topDays.length < 7 ? joinPt(topDays.map(d => d.label)) : ''].filter(Boolean).join(' · ');
  return {
    since: since && firstDay ? Math.min(since, firstDay) : since || firstDay,
    hours30: Math.round(total / 360) / 10, activeDays30: new Set(rows.map(r => String(r.day))).size,
    periods, weekdays, usual,
  };
}

/** Disponibilidade pública de todos os consultores com valor por minuto. */
export function liveDirectory() {
  ensureTicker();
  tickAll();
  return listConsultants().filter(c => !c.demo).map(c => ({slug: c.slug, name: c.name, rate: rateFor(c.slug), state: consultantState(c.slug)}));
}

// ---------- Ciclo da consulta ----------

export function createSession(user: User, consultant: string, mode: string, topic: string) {
  ensureTicker();
  if (user.role !== 'cliente') throw new BillingError('Entre com uma conta de cliente para iniciar uma consulta.', 403);
  const person = findConsultant(consultant);
  const rate = rateFor(consultant);
  if (!person || person.demo) throw new BillingError('Este consultor não atende ao vivo.');
  if (!liveModes.some(m => m.id === mode)) throw new BillingError('Formato de consulta inválido.');
  if (!person.specialties.includes(topic)) throw new BillingError('Modalidade inválida para este consultor.');
  if (mode !== 'chat' && !livekitConfigured()) throw new BillingError('Voz e vídeo ainda não estão disponíveis. Escolha o chat.', 503);
  tickAll();
  return transaction(() => {
    const open = live().prepare(`SELECT id FROM live_sessions WHERE user_id=? AND status IN ('requested','accepted','active')`).get(user.id) as Row | undefined;
    if (open) throw new BillingError('Você já tem uma consulta em andamento.', 409, `open:${open.id}`);
    const state = consultantState(consultant);
    if (state !== 'online') throw new BillingError(state === 'busy' ? `${person.name} está em atendimento agora. Tente em alguns minutos.` : `${person.name} está offline no momento.`, 409, state);
    const need = rate * LIVE_MIN_START_MINUTES, has = walletTotal(user.id);
    if (has < need) throw new BillingError(`Para iniciar, é preciso saldo para ${LIVE_MIN_START_MINUTES} minutos (${cents(need)}). Faltam ${cents(need - has)}.`, 402, 'insufficient');
    const id = randomUUID();
    live().prepare(`INSERT INTO live_sessions(id,user_id,consultant,mode,topic,rate,status,created_at) VALUES(?,?,?,?,?,?,'requested',?)`)
      .run(id, user.id, consultant, mode, topic, rate, Date.now());
    return id;
  });
}

function load(user: User, id: string) {
  const s = live().prepare('SELECT * FROM live_sessions WHERE id=?').get(id) as Row | undefined;
  const slug = consultantSlugFor(user);
  if (!s) throw new BillingError('Consulta não encontrada.', 404);
  if (s.user_id === user.id) return {s, side: 'cliente' as const};
  if (slug && s.consultant === slug) return {s, side: 'consultor' as const};
  throw new BillingError('Consulta não encontrada.', 404);
}

function finish(s: Row, reason: string, status = 'ended') {
  const r = live().prepare(`UPDATE live_sessions SET status=?, ended_at=?, end_reason=? WHERE id=? AND status IN ('requested','accepted','active')`)
    .run(status, Date.now(), reason, String(s.id));
  if (Number(r.changes) && s.status !== 'requested') closeRoom(String(s.id));
}

/** Cobra os minutos devidos de uma consulta ativa; encerra se o saldo não cobrir o próximo minuto. */
function bill(s: Row) {
  const id = String(s.id), rate = Number(s.rate), started = Number(s.started_at);
  const due = Math.min(Math.floor((Date.now() - started) / 60_000) + 1, LIVE_MAX_MINUTES);
  const name = consultantName(String(s.consultant));
  for (let n = Number(s.billed_minutes) + 1; n <= due; n++) {
    const ok = transaction(() => {
      if (walletTotal(String(s.user_id)) < rate) return false;
      entry(String(s.user_id), -rate, 'live', `${id}:${n}`, `Consulta ao vivo com ${name}`);
      live().prepare('UPDATE live_sessions SET billed_minutes=? WHERE id=? AND billed_minutes<?').run(n, id, n);
      return true;
    });
    if (!ok) return finish(s, 'Saldo esgotado');
  }
  if (Date.now() - started >= LIVE_MAX_MINUTES * 60_000) finish(s, 'Tempo máximo atingido');
}

/** Avança o estado de uma consulta conforme o tempo e os sinais de vida. */
export function tick(id: string) {
  const s = live().prepare('SELECT * FROM live_sessions WHERE id=?').get(id) as Row | undefined;
  if (!s) return;
  const now = Date.now(), status = String(s.status);
  const clientOk = Number(s.client_seen) > now - BEAT_FRESH, consultantOk = Number(s.consultant_seen) > now - BEAT_FRESH;
  if (status === 'requested' && Number(s.created_at) < now - LIVE_REQUEST_TIMEOUT_S * 1000) return finish(s, 'O consultor não atendeu a tempo', 'expired');
  if (status === 'accepted') {
    if (clientOk && consultantOk) {
      const r = live().prepare(`UPDATE live_sessions SET status='active', started_at=? WHERE id=? AND status='accepted'`).run(now, id);
      if (Number(r.changes)) bill({...s, status: 'active', started_at: now});
    } else if (Number(s.accepted_at) < now - ACCEPT_TO_START) finish(s, 'A conexão não foi concluída', 'expired');
    return;
  }
  if (status === 'active') {
    if (Number(s.client_seen) < now - BEAT_LOST) return finish(s, 'O cliente se desconectou');
    if (Number(s.consultant_seen) < now - BEAT_LOST) return finish(s, 'O consultor se desconectou');
    bill(s);
  }
}

export function tickAll() {
  const open = live().prepare(`SELECT id FROM live_sessions WHERE status IN ('requested','accepted','active')`).all() as Row[];
  for (const r of open) tick(String(r.id));
}

/** Relógio da cobrança: roda no processo do servidor a cada 5s (além de cada requisição). */
export function ensureTicker() {
  const g = globalThis as typeof globalThis & {__chamaLiveTicker?: NodeJS.Timeout};
  if (g.__chamaLiveTicker) return;
  g.__chamaLiveTicker = setInterval(() => { try { tickAll(); } catch (e) { console.error('Cobrança ao vivo', e); } }, 5000);
  g.__chamaLiveTicker.unref?.();
}

export function respond(user: User, id: string, accept: boolean) {
  ensureTicker();
  tick(id);
  const {s, side} = load(user, id);
  if (side !== 'consultor') throw new BillingError('Apenas o consultor pode atender.', 403);
  if (s.status !== 'requested') throw new BillingError('Este chamado não está mais disponível.', 409);
  if (!accept) return finish(s, 'O consultor não pôde atender agora', 'declined');
  live().prepare(`UPDATE live_sessions SET status='accepted', accepted_at=?, consultant_seen=? WHERE id=? AND status='requested'`).run(Date.now(), Date.now(), id);
}

export function heartbeat(user: User, id: string, connected: boolean) {
  ensureTicker();
  const {s, side} = load(user, id);
  if (connected && OPEN.includes(String(s.status))) live().prepare(`UPDATE live_sessions SET ${side === 'cliente' ? 'client_seen' : 'consultant_seen'}=? WHERE id=?`).run(Date.now(), id);
  if (side === 'consultor') setPresence(user, true);
  tick(id);
}

export function endSession(user: User, id: string) {
  const {s, side} = load(user, id);
  tick(id);
  const who = side === 'cliente' ? 'pelo cliente' : 'pelo consultor';
  if (s.status === 'active') finish(s, `Encerrada ${who}`);
  else if (s.status === 'requested' || s.status === 'accepted') finish(s, `Cancelada ${who}`, 'cancelled');
}

export function postMessage(user: User, id: string, text: string) {
  const body = text.trim();
  if (!body || body.length > 2000) throw new BillingError('Mensagem vazia ou longa demais.');
  tick(id);
  const {s, side} = load(user, id);
  if (s.status !== 'accepted' && s.status !== 'active') throw new BillingError('A conversa não está aberta.', 409);
  const m = {id: randomUUID(), author: side, body, created_at: Date.now()};
  live().prepare('INSERT INTO live_messages VALUES(?,?,?,?,?)').run(m.id, id, m.author, m.body, m.created_at);
  return m;
}

export function sessionView(user: User, id: string) {
  ensureTicker();
  tick(id);
  const {s, side} = load(user, id);
  const rate = Number(s.rate), billed = Number(s.billed_minutes);
  const client = side === 'consultor' ? live().prepare('SELECT name FROM users WHERE id=?').get(String(s.user_id)) as Row | undefined : undefined;
  const balance = side === 'cliente' ? walletTotal(user.id) : undefined;
  const messages = live().prepare('SELECT id, author, body, created_at FROM live_messages WHERE session_id=? ORDER BY created_at LIMIT 500').all(id);
  return {
    id, side, status: s.status, mode: s.mode, topic: s.topic, rate,
    consultant: consultantName(String(s.consultant)), clientName: client ? String(client.name).split(' ')[0] : undefined,
    createdAt: s.created_at, acceptedAt: s.accepted_at, startedAt: s.started_at, endedAt: s.ended_at, endReason: s.end_reason,
    billedMinutes: billed, total: billed * rate, balance,
    minutesLeft: balance === undefined ? undefined : Math.floor(balance / rate),
    lowBalance: balance !== undefined && balance <= rate * LIVE_LOW_BALANCE_MINUTES,
    requestTimeout: LIVE_REQUEST_TIMEOUT_S, serverNow: Date.now(),
    livekit: livekitConfigured(), messages,
  };
}

/** Painel do consultor: estado, chamados pendentes e consultas recentes. */
export function consultantPanel(user: User) {
  ensureTicker();
  const slug = consultantSlugFor(user);
  if (!slug) throw new BillingError('Conta de consultor ainda não vinculada a um perfil.', 403, 'unlinked');
  tickAll();
  const rows = live().prepare(`SELECT s.*, u.name AS client FROM live_sessions s JOIN users u ON u.id=s.user_id WHERE s.consultant=? ORDER BY s.created_at DESC LIMIT 30`).all(slug) as Row[];
  const map = (r: Row) => ({id: r.id, status: r.status, mode: r.mode, topic: r.topic, client: String(r.client).split(' ')[0], createdAt: r.created_at, billedMinutes: r.billed_minutes, total: Number(r.billed_minutes) * Number(r.rate), endReason: r.end_reason});
  const presence = live().prepare('SELECT * FROM consultant_presence WHERE slug=?').get(slug) as Row | undefined;
  return {
    slug, rate: rateFor(slug), state: consultantState(slug),
    online: Boolean(presence && Number(presence.online) && Number(presence.last_seen) > Date.now() - PRESENCE_TTL),
    requests: rows.filter(r => r.status === 'requested').map(map),
    current: rows.filter(r => r.status === 'accepted' || r.status === 'active').map(map),
    recent: rows.filter(r => !OPEN.includes(String(r.status))).slice(0, 15).map(map),
    requestTimeout: LIVE_REQUEST_TIMEOUT_S, serverNow: Date.now(), livekit: livekitConfigured(),
  };
}

/** Consulta em aberto do cliente (para retomar a sala). */
export function openSessionFor(user: User) {
  tickAll();
  const r = live().prepare(`SELECT id FROM live_sessions WHERE user_id=? AND status IN ('requested','accepted','active')`).get(user.id) as Row | undefined;
  return r ? String(r.id) : null;
}
