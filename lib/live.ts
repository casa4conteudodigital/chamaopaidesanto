// Consultas ao vivo por minuto (chat, voz e vídeo) com LiveKit. Dados no Postgres do Supabase (esquema app).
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
// Cada avanço de uma consulta (tick) roda numa transação com a linha da consulta travada:
// dois avanços da mesma consulta nunca acontecem ao mesmo tempo, mesmo com vários servidores.
import {randomUUID} from 'node:crypto';
import {AccessToken, RoomServiceClient, TrackSource, WebhookReceiver} from 'livekit-server-sdk';
import {db, transaction, lock, type Db, type Tx, type Row} from './db';
import {entry, walletTotal, lockWallet, BillingError, consultantSlugFor, unlimitedCredits, COURTESY, type User} from './billing';
import {listConsultants, findConsultant, consultantName} from './profiles';
import type {PresenceStats} from './profile-options';
import {rateFor, liveModes, LIVE_MIN_START_MINUTES, LIVE_LOW_BALANCE_MINUTES, LIVE_REQUEST_TIMEOUT_S, LIVE_MAX_MINUTES, cents, type LiveMode} from './billing-config';

const OPEN = ['requested', 'accepted', 'active'];
const PRESENCE_TTL = 60_000;    // painel do consultor sinaliza a cada ~20s
const BEAT_FRESH = 25_000;      // as duas pontas precisam ter sinalizado nesse intervalo para iniciar
const BEAT_LOST = 45_000;       // sem sinal por esse tempo durante a consulta: encerra
const ACCEPT_TO_START = 120_000; // aceito, mas ninguém conectou: expira sem cobrança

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
  const {s, side} = await load(user, id, await db());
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
  if (event.event === 'room_finished') {
    await withSession(id, async (tx, s) => { if (OPEN.includes(String(s.status))) return finish(tx, s, 'Sala encerrada'); });
    return;
  }
  if (event.event === 'participant_left') {
    const who = event.participant?.identity?.startsWith('consultor-') ? 'consultant_seen' : 'client_seen';
    const sql = await db();
    await sql`update app.live_sessions set ${sql(who)}=0 where id=${id} and status in ('requested','accepted','active')`;
    await tick(id);
  }
}

// ---------- Presença do consultor ----------

export async function consultantState(slug: string, sql?: Db): Promise<'online' | 'busy' | 'offline'> {
  const q = sql ?? await db();
  const [p] = await q`select online, last_seen,
    exists(select 1 from app.live_sessions where consultant=${slug} and status in ('accepted','active')) as busy
    from app.consultant_presence where slug=${slug}`;
  if (!p || !Number(p.online) || Number(p.last_seen) < Date.now() - PRESENCE_TTL) return 'offline';
  return p.busy ? 'busy' : 'online';
}

export async function setPresence(user: User, online: boolean) {
  const sql = await db();
  const slug = await consultantSlugFor(user, sql);
  if (!slug) throw new BillingError('Conta de consultor ainda não vinculada a um perfil.', 403);
  await transaction(async tx => {
    await lock(tx, `presence:${slug}`);
    const now = Date.now();
    // Soma o tempo online desde o último sinal (sinais a cada ~20s; intervalo maior que PRESENCE_TTL não conta).
    const [prev] = await tx`select * from app.consultant_presence where slug=${slug}`;
    if (prev && Number(prev.online) && now - Number(prev.last_seen) <= PRESENCE_TTL) {
      const {day, hour} = localTime(now);
      const seconds = Math.round((now - Number(prev.last_seen)) / 1000);
      await tx`insert into app.presence_time(slug, day, hour, seconds) values(${slug}, ${day}, ${hour}, ${seconds})
        on conflict (slug, day, hour) do update set seconds = app.presence_time.seconds + excluded.seconds`;
    }
    await tx`insert into app.consultant_presence(slug, online, last_seen) values(${slug}, ${online ? 1 : 0}, ${now})
      on conflict (slug) do update set online=excluded.online, last_seen=excluded.last_seen`;
  });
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
export async function presenceStats(slug: string, since?: number): Promise<PresenceStats> {
  const sql = await db();
  const from = localTime(Date.now() - 30 * 86400_000).day;
  const rows = await sql`select day, hour, seconds from app.presence_time where slug=${slug} and day>=${from}`;
  const [first] = await sql`select min(day) as d from app.presence_time where slug=${slug}`;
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
export async function liveDirectory() {
  ensureTicker();
  await tickAll();
  const sql = await db();
  const people = (await listConsultants()).filter(c => !c.demo);
  if (!people.length) return [];
  const slugs = people.map(c => c.slug);
  const presence = await sql`select p.slug, p.online, p.last_seen,
    exists(select 1 from app.live_sessions s where s.consultant=p.slug and s.status in ('accepted','active')) as busy
    from app.consultant_presence p where p.slug in ${sql(slugs)}`;
  const bySlug = new Map(presence.map(p => [String(p.slug), p]));
  const stateOf = (slug: string) => {
    const p = bySlug.get(slug);
    if (!p || !Number(p.online) || Number(p.last_seen) < Date.now() - PRESENCE_TTL) return 'offline' as const;
    return p.busy ? 'busy' as const : 'online' as const;
  };
  return people.map(c => ({slug: c.slug, name: c.name, rate: rateFor(c.slug), state: stateOf(c.slug)}));
}

// ---------- Ciclo da consulta ----------

export async function createSession(user: User, consultant: string, mode: string, topic: string) {
  ensureTicker();
  if (user.role !== 'cliente') throw new BillingError('Entre com uma conta de cliente para iniciar uma consulta.', 403);
  const person = await findConsultant(consultant);
  const rate = rateFor(consultant);
  if (!person || person.demo) throw new BillingError('Este consultor não atende ao vivo.');
  if (!liveModes.some(m => m.id === mode)) throw new BillingError('Formato de consulta inválido.');
  if (!person.specialties.includes(topic)) throw new BillingError('Modalidade inválida para este consultor.');
  if (mode !== 'chat' && !livekitConfigured()) throw new BillingError('Voz e vídeo ainda não estão disponíveis. Escolha o chat.', 503);
  await tickAll();
  return transaction(async tx => {
    // Trava o cliente e o consultor: dois chamados simultâneos não passam juntos pela checagem.
    await lockWallet(tx, user.id);
    await lock(tx, `consultant:${consultant}`);
    const [open] = await tx`select id from app.live_sessions where user_id=${user.id} and status in ('requested','accepted','active')`;
    if (open) throw new BillingError('Você já tem uma consulta em andamento.', 409, `open:${open.id}`);
    const state = await consultantState(consultant, tx);
    if (state !== 'online') throw new BillingError(state === 'busy' ? `${person.name} está em atendimento agora. Tente em alguns minutos.` : `${person.name} está offline no momento.`, 409, state);
    const unlimited = unlimitedCredits(user);
    const need = rate * LIVE_MIN_START_MINUTES, has = await walletTotal(tx, user.id);
    if (!unlimited && has < need) throw new BillingError(`Para iniciar, é preciso saldo para ${LIVE_MIN_START_MINUTES} minutos (${cents(need)}). Faltam ${cents(need - has)}.`, 402, 'insufficient');
    const id = randomUUID();
    await tx`insert into app.live_sessions(id, user_id, consultant, mode, topic, rate, status, created_at, unlimited)
      values(${id}, ${user.id}, ${consultant}, ${mode}, ${topic}, ${rate}, 'requested', ${Date.now()}, ${unlimited})`;
    return id;
  });
}

async function load(user: User, id: string, sql: Db) {
  const [s] = await sql`select * from app.live_sessions where id=${id}`;
  if (!s) throw new BillingError('Consulta não encontrada.', 404);
  if (s.user_id === user.id) return {s, side: 'cliente' as const};
  const slug = await consultantSlugFor(user, sql);
  if (slug && s.consultant === slug) return {s, side: 'consultor' as const};
  throw new BillingError('Consulta não encontrada.', 404);
}

// Salas a derrubar no LiveKit depois que a transação gravar o encerramento.
type Effects = {close: string[]};

async function finish(tx: Tx, s: Row, reason: string, status = 'ended', fx?: Effects) {
  const r = await tx`update app.live_sessions set status=${status}, ended_at=${Date.now()}, end_reason=${reason}
    where id=${String(s.id)} and status in ('requested','accepted','active')`;
  if (r.count && s.status !== 'requested') fx ? fx.close.push(String(s.id)) : closeRoom(String(s.id));
}

/** Roda fn com a consulta travada (uma transação por vez para a mesma consulta). */
async function withSession(id: string, fn: (tx: Tx, s: Row, fx: Effects) => Promise<unknown>) {
  const fx: Effects = {close: []};
  await transaction(async tx => {
    const [s] = await tx`select * from app.live_sessions where id=${id} for update`;
    if (s) await fn(tx, s, fx);
  });
  fx.close.forEach(closeRoom);
}

/** Cobra os minutos devidos de uma consulta ativa; encerra se o saldo não cobrir o próximo minuto. */
async function bill(tx: Tx, s: Row, fx: Effects) {
  const id = String(s.id), rate = Number(s.rate), started = Number(s.started_at), userId = String(s.user_id);
  const due = Math.min(Math.floor((Date.now() - started) / 60_000) + 1, LIVE_MAX_MINUTES);
  const before = Number(s.billed_minutes);
  let billed = before;
  if (billed < due) {
    await lockWallet(tx, userId);
    const name = await consultantName(String(s.consultant), tx);
    let available = await walletTotal(tx, userId);
    let broke = false;
    const free = Boolean(s.unlimited); // conta da equipe: registra os minutos sem cobrar
    for (let n = billed + 1; n <= due; n++) {
      if (!free && available < rate) { broke = true; break; }
      if (await entry(tx, userId, free ? 0 : -rate, 'live', `${id}:${n}`, free ? `Consulta ao vivo com ${name} · ${COURTESY}` : `Consulta ao vivo com ${name}`) && !free) available -= rate;
      billed = n;
    }
    if (billed > before) await tx`update app.live_sessions set billed_minutes=${billed} where id=${id}`;
    if (broke) return finish(tx, s, 'Saldo esgotado', 'ended', fx);
  }
  if (Date.now() - started >= LIVE_MAX_MINUTES * 60_000) await finish(tx, s, 'Tempo máximo atingido', 'ended', fx);
}

/** Avança o estado de uma consulta conforme o tempo e os sinais de vida. */
export async function tick(id: string) {
  await withSession(id, async (tx, s, fx) => {
    const now = Date.now(), status = String(s.status);
    const clientOk = Number(s.client_seen) > now - BEAT_FRESH, consultantOk = Number(s.consultant_seen) > now - BEAT_FRESH;
    if (status === 'requested' && Number(s.created_at) < now - LIVE_REQUEST_TIMEOUT_S * 1000) return finish(tx, s, 'O consultor não atendeu a tempo', 'expired', fx);
    if (status === 'accepted') {
      if (clientOk && consultantOk) {
        await tx`update app.live_sessions set status='active', started_at=${now} where id=${id}`;
        return bill(tx, {...s, status: 'active', started_at: now}, fx);
      }
      if (Number(s.accepted_at) < now - ACCEPT_TO_START) return finish(tx, s, 'A conexão não foi concluída', 'expired', fx);
      return;
    }
    if (status === 'active') {
      if (Number(s.client_seen) < now - BEAT_LOST) return finish(tx, s, 'O cliente se desconectou', 'ended', fx);
      if (Number(s.consultant_seen) < now - BEAT_LOST) return finish(tx, s, 'O consultor se desconectou', 'ended', fx);
      return bill(tx, s, fx);
    }
  });
}

const tg = globalThis as typeof globalThis & {__chamaLiveTicker?: NodeJS.Timeout; __chamaTickRun?: Promise<void>; __chamaTickAt?: number};

async function runTickAll() {
  const sql = await db();
  const open = await sql`select id from app.live_sessions where status in ('requested','accepted','active')`;
  // Um erro numa consulta não pode travar a cobrança das outras.
  for (const r of open) await tick(String(r.id)).catch(e => console.error('Cobrança ao vivo', r.id, e instanceof Error ? e.message : e));
}

/**
 * Avança todas as consultas abertas. Chamadas ao mesmo tempo aproveitam a mesma volta, e uma volta
 * terminada há menos de `fresh` ms é reaproveitada (as telas consultam a cada poucos segundos).
 * Cada ação numa consulta (aceitar, sinal de vida, mensagem, encerrar) também avança aquela consulta na hora.
 */
export async function tickAll(fresh = 2000) {
  if (tg.__chamaTickRun) return tg.__chamaTickRun;
  if (fresh && Date.now() - (tg.__chamaTickAt || 0) < fresh) return;
  tg.__chamaTickRun = runTickAll().finally(() => { tg.__chamaTickAt = Date.now(); tg.__chamaTickRun = undefined; });
  return tg.__chamaTickRun;
}

/** Relógio da cobrança: roda no processo do servidor a cada 5s (além das telas abertas). */
export function ensureTicker() {
  if (tg.__chamaLiveTicker) return;
  tg.__chamaLiveTicker = setInterval(() => { tickAll(0).catch(e => console.error('Cobrança ao vivo', e)); }, 5000);
  tg.__chamaLiveTicker.unref?.();
}

export async function respond(user: User, id: string, accept: boolean) {
  ensureTicker();
  await tick(id);
  const {side} = await load(user, id, await db());
  if (side !== 'consultor') throw new BillingError('Apenas o consultor pode atender.', 403);
  await withSession(id, async (tx, s, fx) => {
    if (s.status !== 'requested') throw new BillingError('Este chamado não está mais disponível.', 409);
    if (!accept) return finish(tx, s, 'O consultor não pôde atender agora', 'declined', fx);
    const now = Date.now();
    await tx`update app.live_sessions set status='accepted', accepted_at=${now}, consultant_seen=${now} where id=${id} and status='requested'`;
  });
}

export async function heartbeat(user: User, id: string, connected: boolean) {
  ensureTicker();
  const sql = await db();
  const {s, side} = await load(user, id, sql);
  const col = side === 'cliente' ? 'client_seen' : 'consultant_seen';
  if (connected && OPEN.includes(String(s.status))) await sql`update app.live_sessions set ${sql(col)}=${Date.now()} where id=${id}`;
  if (side === 'consultor') await setPresence(user, true);
  await tick(id);
}

export async function endSession(user: User, id: string) {
  const {side} = await load(user, id, await db());
  await tick(id);
  const who = side === 'cliente' ? 'pelo cliente' : 'pelo consultor';
  await withSession(id, async (tx, s, fx) => {
    if (s.status === 'active') return finish(tx, s, `Encerrada ${who}`, 'ended', fx);
    if (s.status === 'requested' || s.status === 'accepted') return finish(tx, s, `Cancelada ${who}`, 'cancelled', fx);
  });
}

export async function postMessage(user: User, id: string, text: string) {
  const body = text.trim();
  if (!body || body.length > 2000) throw new BillingError('Mensagem vazia ou longa demais.');
  await tick(id);
  const sql = await db();
  const {s, side} = await load(user, id, sql);
  if (s.status !== 'accepted' && s.status !== 'active') throw new BillingError('A conversa não está aberta.', 409);
  const m = {id: randomUUID(), author: side, body, created_at: Date.now()};
  await sql`insert into app.live_messages(id, session_id, author, body, created_at) values(${m.id}, ${id}, ${m.author}, ${m.body}, ${m.created_at})`;
  return m;
}

export async function sessionView(user: User, id: string) {
  ensureTicker();
  await tick(id);
  const sql = await db();
  const {s, side} = await load(user, id, sql);
  const rate = Number(s.rate), billed = Number(s.billed_minutes);
  const [client] = side === 'consultor' ? await sql`select name from public.profiles where id::text=${String(s.user_id)}` : [];
  const unlimited = Boolean(s.unlimited);
  const balance = side === 'cliente' && !unlimited ? await walletTotal(sql, user.id) : undefined;
  const messages = (await sql`select id, author, body, created_at from app.live_messages where session_id=${id} order by created_at limit 500`)
    .map(m => ({...m, created_at: Number(m.created_at)}));
  return {
    id, side, status: s.status, mode: s.mode, topic: s.topic, rate,
    consultant: await consultantName(String(s.consultant), sql), clientName: client ? String(client.name).split(' ')[0] : undefined,
    createdAt: Number(s.created_at), acceptedAt: s.accepted_at == null ? null : Number(s.accepted_at),
    startedAt: s.started_at == null ? null : Number(s.started_at), endedAt: s.ended_at == null ? null : Number(s.ended_at), endReason: s.end_reason,
    billedMinutes: billed, total: unlimited ? 0 : billed * rate, balance, unlimited,
    minutesLeft: balance === undefined ? undefined : Math.floor(balance / rate),
    lowBalance: balance !== undefined && balance <= rate * LIVE_LOW_BALANCE_MINUTES,
    requestTimeout: LIVE_REQUEST_TIMEOUT_S, serverNow: Date.now(),
    livekit: livekitConfigured(), messages,
  };
}

/** Painel do consultor: estado, chamados pendentes e consultas recentes. */
export async function consultantPanel(user: User) {
  ensureTicker();
  const sql = await db();
  const slug = await consultantSlugFor(user, sql);
  if (!slug) throw new BillingError('Conta de consultor ainda não vinculada a um perfil.', 403, 'unlinked');
  await tickAll();
  const rows = await sql`select s.*, coalesce(u.name, 'Cliente') as client from app.live_sessions s
    left join public.profiles u on u.id::text = s.user_id
    where s.consultant=${slug} order by s.created_at desc limit 30`;
  const map = (r: Row) => ({id: r.id, status: r.status, mode: r.mode, topic: r.topic, client: String(r.client).split(' ')[0] + (r.unlimited ? ' (equipe)' : ''), unlimited: Boolean(r.unlimited), createdAt: Number(r.created_at), billedMinutes: Number(r.billed_minutes), total: r.unlimited ? 0 : Number(r.billed_minutes) * Number(r.rate), endReason: r.end_reason});
  const [presence] = await sql`select * from app.consultant_presence where slug=${slug}`;
  return {
    slug, rate: rateFor(slug), state: await consultantState(slug, sql),
    online: Boolean(presence && Number(presence.online) && Number(presence.last_seen) > Date.now() - PRESENCE_TTL),
    requests: rows.filter(r => r.status === 'requested').map(map),
    current: rows.filter(r => r.status === 'accepted' || r.status === 'active').map(map),
    recent: rows.filter(r => !OPEN.includes(String(r.status))).slice(0, 15).map(map),
    requestTimeout: LIVE_REQUEST_TIMEOUT_S, serverNow: Date.now(), livekit: livekitConfigured(),
  };
}

/** Consulta em aberto do cliente (para retomar a sala). */
export async function openSessionFor(user: User) {
  await tickAll();
  const sql = await db();
  const [r] = await sql`select id from app.live_sessions where user_id=${user.id} and status in ('requested','accepted','active')`;
  return r ? String(r.id) : null;
}
