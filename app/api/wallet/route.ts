import {balance, statement, pendingPayments, simulationEnabled, refreshPending, isSandbox} from '@/lib/billing';
import {creditPackages} from '@/lib/billing-config';
import {requireUser, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await requireUser();
    await refreshPending(user.id); // confere no PagBank pagamentos ainda pendentes (sem depender só do webhook)
    return json({balance: balance(user.id), entries: statement(user.id), pending: pendingPayments(user.id).length, packages: creditPackages, simulation: simulationEnabled(), sandbox: isSandbox() && !simulationEnabled()});
  } catch (e) { return fail(e); }
}
