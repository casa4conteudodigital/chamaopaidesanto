// Notificações do PagBank. A URL é enviada automaticamente em cada checkout
// (notification_urls e payment_notification_urls): https://SEU-DOMINIO/api/webhooks/pagbank/
// A autenticidade é validada pelo cabeçalho x-authenticity-token e o status é sempre
// reconsultado na API do PagBank antes de creditar qualquer valor.
import {NextResponse} from 'next/server';
import {syncOrder, syncPayment, verifyWebhook, BillingError} from '@/lib/billing';
import {readBody} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  // corpo bruto: o hash precisa dele exatamente como chegou
  const raw = await readBody(req, 200000).then(b => b.toString('utf8')).catch(() => null);
  if (raw === null) return NextResponse.json({error: 'payload grande demais'}, {status: 413});
  if (!(await verifyWebhook(req.headers, raw))) return NextResponse.json({error: 'assinatura inválida'}, {status: 401});
  let body: {id?: string; reference_id?: string} = {};
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ok: true}); }
  const id = String(body.id || '');
  try {
    if (id.startsWith('ORDE_')) await syncOrder(id);                                        // evento de pagamento
    else if (id.startsWith('CHEC_') && body.reference_id) await syncPayment(String(body.reference_id)); // evento do checkout (ex.: expirado)
    return NextResponse.json({ok: true});
  } catch (e) {
    // 404 = pedido que não é nosso (ex.: venda feita por outro canal na mesma conta): confirma para não haver reenvio.
    if (e instanceof BillingError && e.status === 404) return NextResponse.json({ok: true});
    console.error('Webhook PagBank', e);
    return NextResponse.json({error: 'falha temporária'}, {status: 500});
  }
}
