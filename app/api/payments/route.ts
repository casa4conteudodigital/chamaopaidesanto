import {createPayment} from '@/lib/billing';
import {throttle} from '@/lib/auth-server';
import {requireUser, readJson, fail, json, appOrigin} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    throttle('pay:' + user.id, 15);
    const {packageId} = await readJson(req);
    return json({url: await createPayment(user, String(packageId), appOrigin(req))});
  } catch (e) { return fail(e); }
}
