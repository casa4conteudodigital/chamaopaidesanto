// Webhook do LiveKit (opcional, recomendado): encerra a cobrança assim que alguém sai da sala.
// Configure no LiveKit (Cloud: Settings > Webhooks) a URL https://SEU-DOMINIO/api/webhooks/livekit/
// A assinatura é validada com LIVEKIT_API_KEY/LIVEKIT_API_SECRET.
import {NextResponse} from 'next/server';
import {handleLivekitWebhook} from '@/lib/live';
import {readBody} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const raw = await readBody(req, 64000).then(b => b.toString('utf8')).catch(() => null);
  if (raw === null) return NextResponse.json({error: 'payload grande demais'}, {status: 413});
  try {
    await handleLivekitWebhook(raw, req.headers.get('authorization'));
    return NextResponse.json({ok: true});
  } catch (e) {
    console.error('Webhook LiveKit', e instanceof Error ? e.message : e);
    return NextResponse.json({error: 'assinatura inválida'}, {status: 401});
  }
}
