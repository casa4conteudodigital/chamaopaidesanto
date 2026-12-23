import {currentUser, throttle} from '@/lib/auth-server';
import {liveDirectory, createSession, openSessionFor} from '@/lib/live';
import type {User} from '@/lib/billing';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
// Disponibilidade dos consultores (pública) e a consulta em aberto de quem está logado.
export async function GET() {
  try {
    const user = await currentUser() as User | null;
    return json({consultants: liveDirectory(), open: user?.role === 'cliente' ? openSessionFor(user) : null});
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    throttle('live:' + user.id, 20);
    const b = await readJson(req);
    return json({id: createSession(user, String(b.consultant), String(b.mode), String(b.topic))});
  } catch (e) { return fail(e); }
}
