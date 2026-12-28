// Foto de perfil e capa dos consultores (somente no servidor).
// A imagem é conferida, girada conforme a câmera, recortada no tamanho certo e salva em WebP, sem os dados
// escondidos do arquivo original (como a localização GPS). Fica no bucket público "perfis" do Supabase Storage.
import {randomBytes} from 'node:crypto';
import sharp from 'sharp';
import {adminClient} from './supabase';
import {BillingError} from './errors';
import {PROFILE_LIMITS} from './profile-options';

const BUCKET = 'perfis';
const SIZES = {photo: {width: 640, height: 640}, cover: {width: 1600, height: 560}} as const;
let bucketReady = false;

export async function storeProfileImage(userId: string, kind: 'photo' | 'cover', input: Buffer) {
  if (!input.length) throw new BillingError('Escolha uma imagem.');
  if (input.length > PROFILE_LIMITS.imageBytes) throw new BillingError('Imagem grande demais. Envie até 8 MB.', 413);
  let out: Buffer;
  try {
    const meta = await sharp(input, {limitInputPixels: 50_000_000}).metadata();
    if (!meta.format || !['jpeg', 'png', 'webp', 'avif', 'heif', 'gif'].includes(meta.format)) throw new Error('formato');
    const {width, height} = SIZES[kind];
    if ((meta.width || 0) < width / 3 || (meta.height || 0) < height / 3) throw new BillingError(`Imagem pequena demais. Use pelo menos ${Math.round(width / 3)} × ${Math.round(height / 3)} pixels.`);
    out = await sharp(input, {limitInputPixels: 50_000_000}).rotate()
      .resize(width, height, {fit: 'cover', position: kind === 'photo' ? 'attention' : 'centre'})
      .webp({quality: 82}).toBuffer();
  } catch (e) {
    if (e instanceof BillingError) throw e;
    throw new BillingError('Não conseguimos ler esta imagem. Envie uma foto em JPG, PNG ou WebP.');
  }

  const storage = adminClient().storage;
  if (!bucketReady) {
    await storage.createBucket(BUCKET, {public: true, fileSizeLimit: '2MB', allowedMimeTypes: ['image/webp']}).catch(() => {});
    bucketReady = true;
  }
  const path = `${userId}/${kind}-${Date.now()}-${randomBytes(4).toString('hex')}.webp`;
  const {error} = await storage.from(BUCKET).upload(path, out, {contentType: 'image/webp', cacheControl: '31536000'});
  if (error) throw new BillingError('Não foi possível salvar a imagem agora. Tente novamente.', 502);
  return storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Apaga uma imagem antiga do bucket (melhor esforço). */
export async function removeProfileImage(url: string | null) {
  const path = url?.split(`/object/public/${BUCKET}/`)[1];
  if (path) await adminClient().storage.from(BUCKET).remove([decodeURIComponent(path)]).catch(() => {});
}
