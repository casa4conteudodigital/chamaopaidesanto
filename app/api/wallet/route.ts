import {balance, statement, pendingPayments, simulationEnabled, refreshPending, isSandbox, openPix, unlimitedCredits} from '@/lib/billing';
import {creditPackages} from '@/lib/billing-config';
import {requireUser, fail, json} from '@/lib/api';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    // Resumo rápido para o menu da conta e o cabeçalho: só saldo e pagamentos pendentes, sem consultar o PagBank.
    if (new URL(req.url).searchParams.get('resumo')) return json({balance: await balance(user.id), pending: (await pendingPayments(user.id)).length, unlimited: unlimitedCredits(user)});
    await refreshPending(user.id); // confere no PagBank pagamentos ainda pendentes (sem depender só do webhook)
    return json({unlimited: unlimitedCredits(user), balance: await balance(user.id), entries: await statement(user.id), pending: (await pendingPayments(user.id)).length, pix: await openPix(user.id), packages: creditPackages, simulation: simulationEnabled(), sandbox: isSandbox() && !simulationEnabled()});
  } catch (e) { return fail(e); }
}
