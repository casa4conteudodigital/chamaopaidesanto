import {getOrder, askQuestion, answerQuestion, BillingError} from '@/lib/billing';
import {throttle} from '@/lib/auth-server';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
type Ctx = {params: Promise<{id: string}>};
export async function GET(_req: Request, {params}: Ctx) {
  try {
    const user = await requireUser();
    return json({order: await getOrder(user, (await params).id)});
  } catch (e) { return fail(e); }
}
export async function POST(req: Request, {params}: Ctx) {
  try {
    const user = await requireUser(req);
    throttle('msg:' + user.id, 60);
    const {id} = await params;
    const b = await readJson(req);
    if (b.action === 'ask') await askQuestion(user, id, String(b.text || ''));
    else if (b.action === 'answer') await answerQuestion(user, id, String(b.questionId || ''), String(b.text || ''));
    else throw new BillingError('Ação inválida.');
    return json({order: await getOrder(user, id)});
  } catch (e) { return fail(e); }
}
