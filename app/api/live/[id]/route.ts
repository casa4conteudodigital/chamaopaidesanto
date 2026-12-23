import {throttle} from '@/lib/auth-server';
import {sessionView, heartbeat, postMessage, endSession, respond, issueToken} from '@/lib/live';
import {BillingError} from '@/lib/billing';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
type Ctx = {params: Promise<{id: string}>};
export async function GET(_req: Request, {params}: Ctx) {
  try { const user = await requireUser(); return json({session: sessionView(user, (await params).id)}); }
  catch (e) { return fail(e); }
}
export async function POST(req: Request, {params}: Ctx) {
  try {
    const user = await requireUser(req);
    const {id} = await params;
    const b = await readJson(req);
    switch (b.action) {
      case 'heartbeat': heartbeat(user, id, b.connected === true); break;
      case 'message': throttle('livemsg:' + user.id, 120); return json({message: postMessage(user, id, String(b.text || ''))});
      case 'token': return json(await issueToken(user, id));
      case 'end': endSession(user, id); break;
      case 'accept': respond(user, id, true); break;
      case 'decline': respond(user, id, false); break;
      default: throw new BillingError('Ação inválida.');
    }
    return json({session: sessionView(user, id)});
  } catch (e) { return fail(e); }
}
