// Perfil público do consultor logado: ler e salvar (rascunho ou enviar para aprovação).
import {requireUser, readJson, fail, json} from '@/lib/api';
import {ownProfile, saveProfile} from '@/lib/profiles';
import {presenceStats} from '@/lib/live';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';

const view = async (user: Awaited<ReturnType<typeof requireUser>>) => {
  const profile = await ownProfile(user);
  return {profile, stats: profile.slug ? await presenceStats(profile.slug) : null};
};

export async function GET() {
  try { return json(await view(await requireUser())); } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const b = await readJson(req);
    await saveProfile(user, b, b.submit === true);
    return json(await view(user));
  } catch (e) { return fail(e); }
}
