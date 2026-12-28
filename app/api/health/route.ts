// Verificação de saúde usada pela hospedagem: responde 200 só se o banco local estiver acessível.
import {db} from '@/lib/auth-server';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export function GET() {
  try {
    db().prepare('SELECT 1').get();
    return Response.json({ok: true}, {headers: {'Cache-Control': 'no-store'}});
  } catch {
    return Response.json({ok: false}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}
