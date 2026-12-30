// Somente desenvolvimento (PAYMENTS_SIMULATE=1 e fora de produção): aprova um pagamento sem o PagBank.
import {simulateApproval} from '@/lib/billing';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const {id} = await readJson(req);
    return json({status: await simulateApproval(String(id), user.id)});
  } catch (e) { return fail(e); }
}
