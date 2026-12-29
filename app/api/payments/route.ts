import {createPayment, createPixPayment} from '@/lib/billing';
import {throttle} from '@/lib/auth-server';
import {requireUser, readJson, fail, json, appOrigin} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    throttle('pay:' + user.id, 15);
    const {packageId, method} = await readJson(req);
    // Pix: QR Code e "copia e cola" mostrados no próprio site. Cartão: página segura do PagBank.
    if (method === 'pix') return json({pix: await createPixPayment(user, String(packageId), appOrigin(req))});
    return json({url: await createPayment(user, String(packageId), appOrigin(req))});
  } catch (e) { return fail(e); }
}
