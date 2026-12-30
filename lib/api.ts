// Utilidades comuns das rotas de API autenticadas.
import {NextResponse} from 'next/server';
import {currentUser, checkOrigin} from './auth-server';
import {BillingError, type User} from './billing';

export async function requireUser(req?: Request) {
  if (req && req.method !== 'GET') checkOrigin(req);
  const user = await currentUser() as User | null;
  if (!user) throw new BillingError('Entre na sua conta para continuar.', 401);
  return user;
}

/**
 * Lê o corpo do pedido com limite de tamanho real (não só o cabeçalho content-length, que quem envia controla).
 * Passou do limite: para de ler e responde 413, sem encher a memória do servidor.
 */
export async function readBody(req: Request, max: number): Promise<Buffer> {
  if (Number(req.headers.get('content-length')) > max) throw new BillingError('Dados muito extensos.', 413);
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); throw new BillingError('Dados muito extensos.', 413); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export async function readJson(req: Request, max = 16000) {
  const raw = await readBody(req, max);
  try { const v = JSON.parse(raw.toString('utf8') || '{}'); return (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>; }
  catch { return {}; }
}

export function fail(e: unknown) {
  if (e instanceof BillingError) return NextResponse.json({error: e.message, code: e.code}, {status: e.status});
  if (e instanceof Error && /Origem|tentativas|AUTH_SECRET/.test(e.message)) return NextResponse.json({error: e.message}, {status: 400});
  console.error(e);
  return NextResponse.json({error: 'Não foi possível concluir agora. Tente novamente.'}, {status: 500});
}

export const json = (data: unknown) => NextResponse.json(data, {headers: {'Cache-Control': 'no-store'}});
export const appOrigin = (req: Request) => process.env.APP_ORIGIN || new URL(req.url).origin;
