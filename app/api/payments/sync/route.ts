// Chamado pela carteira ao voltar do PagBank (?pagamento=ID), para o saldo aparecer sem esperar o webhook.
import {syncPayment} from '@/lib/billing';
import {throttle} from '@/lib/auth-server';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    throttle('sync:' + user.id, 40);
    const {id} = await readJson(req);
    return json({status: await syncPayment(String(id), user.id)});
  } catch (e) { return fail(e); }
}
