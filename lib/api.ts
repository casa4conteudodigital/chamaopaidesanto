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

export async function readJson(req: Request) {
  if (Number(req.headers.get('content-length')) > 16000) throw new BillingError('Dados muito extensos.', 413);
  return await req.json().catch(() => ({})) as Record<string, unknown>;
}

export function fail(e: unknown) {
  if (e instanceof BillingError) return NextResponse.json({error: e.message, code: e.code}, {status: e.status});
  if (e instanceof Error && /Origem|tentativas|AUTH_SECRET/.test(e.message)) return NextResponse.json({error: e.message}, {status: 400});
  console.error(e);
  return NextResponse.json({error: 'Não foi possível concluir agora. Tente novamente.'}, {status: 500});
}

export const json = (data: unknown) => NextResponse.json(data, {headers: {'Cache-Control': 'no-store'}});
export const appOrigin = (req: Request) => process.env.APP_ORIGIN || new URL(req.url).origin;
