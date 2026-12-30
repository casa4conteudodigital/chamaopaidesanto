// Aprovação dos perfis de consultores pela equipe (e-mails em ADMIN_EMAILS).
import {requireUser, readJson, fail, json} from '@/lib/api';
import {BillingError} from '@/lib/errors';
import {isAdmin, adminProfiles, adminSetStatus, hideDeletedAccounts} from '@/lib/profiles';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';

async function admin(req?: Request) {
  const user = await requireUser(req);
  if (!isAdmin(user)) throw new BillingError('Área restrita à equipe.', 403);
  return user;
}

export async function GET() {
  try { await admin(); await hideDeletedAccounts().catch(() => 0); return json({profiles: await adminProfiles()}); } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  try {
    await admin(req);
    const b = await readJson(req);
    await adminSetStatus(String(b.userId || ''), String(b.action || ''), String(b.note || ''));
    return json({profiles: await adminProfiles()});
  } catch (e) { return fail(e); }
}
