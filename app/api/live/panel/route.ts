// Painel do consultor: ficar online/offline e ver chamados.
import {consultantPanel, setPresence} from '@/lib/live';
import {requireUser, readJson, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(consultantPanel(await requireUser())); } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const {online} = await readJson(req);
    setPresence(user, online === true);
    return json(consultantPanel(user));
  } catch (e) { return fail(e); }
}
