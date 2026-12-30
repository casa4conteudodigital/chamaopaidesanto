// Envio da foto de perfil (?tipo=foto) ou da capa (?tipo=capa). Corpo: o arquivo da imagem.
import {requireUser, fail, json, readBody} from '@/lib/api';
import {BillingError} from '@/lib/errors';
import {ownProfile, setProfileImage} from '@/lib/profiles';
import {storeProfileImage, removeProfileImage} from '@/lib/profile-images';
import {PROFILE_LIMITS} from '@/lib/profile-options';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    if (user.role !== 'consultor') throw new BillingError('Área exclusiva de contas de consultor.', 403);
    const tipo = new URL(req.url).searchParams.get('tipo');
    const kind = tipo === 'foto' ? 'photo' : tipo === 'capa' ? 'cover' : null;
    if (!kind) throw new BillingError('Tipo de imagem inválido.');
    const body = await readBody(req, PROFILE_LIMITS.imageBytes).catch(e => { throw e instanceof BillingError && e.status === 413 ? new BillingError('Imagem grande demais. Envie até 8 MB.', 413) : e; });
    const url = await storeProfileImage(user.id, kind, body);
    const old = await setProfileImage(user, kind, url);
    if (old && old !== url) await removeProfileImage(old);
    return json({profile: await ownProfile(user)});
  } catch (e) { return fail(e); }
}
