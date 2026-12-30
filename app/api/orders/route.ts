import {listOrders, createQuestionOrder, consultantSlugFor} from '@/lib/billing';
import {throttle} from '@/lib/auth-server';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await requireUser();
    return json({orders: await listOrders(user), consultant: await consultantSlugFor(user), role: user.role});
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    throttle('order:' + user.id, 20);
    const b = await readJson(req);
    return json({id: await createQuestionOrder(user, String(b.consultant), Number(b.count), String(b.topic))});
  } catch (e) { return fail(e); }
}
