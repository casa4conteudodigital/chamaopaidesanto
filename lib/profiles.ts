// Perfis públicos dos consultores (somente no servidor).
//
// Cada conta de consultor tem no máximo um perfil. Ciclo:
//   draft (rascunho) → pending (enviado para a equipe) → approved (aparece no site)
//   A equipe também pode marcar rejected (precisa de ajustes, com observação) ou hidden (tirar do ar).
// Perfil aprovado que é editado continua no ar: as mudanças aparecem na hora.
// Contas ligadas pela variável CONSULTANT_ACCOUNTS (ex.: Pai Vinny) usam o slug fixo e são aprovadas ao enviar.
import {db} from './auth-server';
import {BillingError} from './errors';
import {consultants as fixed, type Consultant} from './consultants';
import {roleOptions, specialtyOptions, PROFILE_LIMITS as L, type ProfileStatus} from './profile-options';

type Row = Record<string, unknown>;
type User = {id: string; name: string; email: string; role: string};

let ready = false;
function table() {
  const d = db();
  if (!ready) {
    d.exec(`CREATE TABLE IF NOT EXISTS consultant_profiles(
      user_id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
      roles TEXT NOT NULL DEFAULT '[]', specialties TEXT NOT NULL DEFAULT '[]', bio TEXT NOT NULL DEFAULT '',
      about TEXT NOT NULL DEFAULT '', languages TEXT NOT NULL DEFAULT '', photo_url TEXT, cover_url TEXT,
      status TEXT NOT NULL DEFAULT 'draft', review_note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      submitted_at INTEGER, approved_at INTEGER);
      CREATE INDEX IF NOT EXISTS consultant_profiles_status ON consultant_profiles(status, approved_at);`);
    ready = true;
  }
  return d;
}

const tones = ['violet', 'rose', 'gold'];
const toneFor = (s: string) => tones[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % tones.length];
const initialsOf = (name: string) => name.split(/\s+/).filter(w => w.length > 2 || /^[A-ZÀ-Ú]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || name.slice(0, 2).toUpperCase();
const list = (v: unknown) => { try { const a = JSON.parse(String(v)); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };

/** Slug fixo de contas ligadas pela variável CONSULTANT_ACCOUNTS (slug=email,slug=email). */
export function fixedSlugFor(email: string) {
  const hit = (process.env.CONSULTANT_ACCOUNTS || '').split(',').map(s => s.trim().split('='))
    .find(([, e]) => e?.trim().toLowerCase() === email.toLowerCase());
  return hit?.[0]?.trim() || null;
}

/** Slug público de um consultor logado (só depois de aprovado), ou null. */
export function slugForUser(user: User) {
  if (user.role !== 'consultor') return null;
  const linked = fixedSlugFor(user.email);
  if (linked) return linked;
  const r = table().prepare(`SELECT slug FROM consultant_profiles WHERE user_id=? AND status='approved'`).get(user.id) as Row | undefined;
  return r ? String(r.slug) : null;
}

function toConsultant(r: Row, base?: Consultant): Consultant {
  const roles = list(r.roles), specialties = list(r.specialties);
  const name = String(r.name || base?.name || '');
  const title = String(r.title || '') || roles.join(', ');
  return {
    ...(base || {demo: false, tone: toneFor(String(r.slug))}),
    slug: String(r.slug), name, initials: base?.initials || initialsOf(name),
    role: title || base?.role || '',
    image: String(r.photo_url || '') || base?.image, profileImage: String(r.photo_url || '') || base?.profileImage,
    coverImage: String(r.cover_url || '') || base?.coverImage,
    specialties: specialties.length ? specialties : base?.specialties || [],
    bio: String(r.bio || '') || base?.bio || '',
    about: String(r.about || '') ? String(r.about).split(/\n\s*\n/).map(s => s.trim()).filter(Boolean) : base?.about || [],
    languages: String(r.languages || '') || base?.languages || 'Português',
    since: Number(r.approved_at || r.created_at) || base?.since,
  } as Consultant;
}

/** Todos os consultores visíveis no site: os fixos da casa (com as edições aprovadas) e os aprovados pela equipe. */
export function listConsultants(): Consultant[] {
  const rows = table().prepare(`SELECT * FROM consultant_profiles WHERE status='approved' ORDER BY approved_at`).all() as Row[];
  const bySlug = new Map(rows.map(r => [String(r.slug), r]));
  const base = fixed.filter(c => !c.demo).map(c => bySlug.has(c.slug) ? toConsultant(bySlug.get(c.slug)!, c) : c);
  return [...base, ...rows.filter(r => !fixed.some(c => c.slug === r.slug)).map(r => toConsultant(r))];
}

export const findConsultant = (slug: string) => listConsultants().find(c => c.slug === slug);

/** Nome para históricos (consultas e pedidos antigos), mesmo que o perfil tenha saído do ar. */
export function consultantName(slug: string) {
  const f = fixed.find(c => c.slug === slug);
  if (f) return f.name;
  const r = table().prepare('SELECT name FROM consultant_profiles WHERE slug=?').get(slug) as Row | undefined;
  return r ? String(r.name) : slug;
}

// ---------- Edição pelo próprio consultor ----------

export type OwnProfile = {
  slug: string | null; status: ProfileStatus; reviewNote: string | null; linked: boolean;
  name: string; title: string; roles: string[]; specialties: string[]; bio: string; about: string; languages: string;
  photoUrl: string | null; coverUrl: string | null; updatedAt: number | null;
};

function requireConsultant(user: User) {
  if (user.role !== 'consultor') throw new BillingError('Área exclusiva de contas de consultor.', 403);
  // Conta da casa recriada com outro e-mail (CONSULTANT_ACCOUNTS atualizado): o perfil fixo passa para a conta nova,
  // com foto, capa e textos já cadastrados.
  const linked = fixedSlugFor(user.email);
  if (linked) {
    const d = table();
    const mine = d.prepare('SELECT slug FROM consultant_profiles WHERE user_id=?').get(user.id) as Row | undefined;
    if (!mine) d.prepare(`UPDATE consultant_profiles SET user_id=?, status=CASE WHEN status='hidden' THEN 'approved' ELSE status END, review_note=NULL WHERE slug=? AND user_id<>?`).run(user.id, linked, user.id);
  }
}

export function ownProfile(user: User): OwnProfile {
  requireConsultant(user);
  const r = table().prepare('SELECT * FROM consultant_profiles WHERE user_id=?').get(user.id) as Row | undefined;
  const linked = fixedSlugFor(user.email);
  const base = linked ? fixed.find(c => c.slug === linked) : undefined;
  if (!r) return {
    slug: linked, status: linked ? 'approved' : 'draft', reviewNote: null, linked: Boolean(linked),
    name: base?.name || user.name, title: base?.role || '', roles: [], specialties: base?.specialties || [],
    bio: base?.bio || '', about: base?.about.join('\n\n') || '', languages: base?.languages || 'Português',
    photoUrl: null, coverUrl: null, updatedAt: null,
  };
  return {
    slug: String(r.slug), status: String(r.status) as ProfileStatus, reviewNote: r.review_note ? String(r.review_note) : null, linked: Boolean(linked),
    name: String(r.name), title: String(r.title), roles: list(r.roles), specialties: list(r.specialties), bio: String(r.bio),
    about: String(r.about), languages: String(r.languages), photoUrl: r.photo_url ? String(r.photo_url) : null,
    coverUrl: r.cover_url ? String(r.cover_url) : null, updatedAt: Number(r.updated_at),
  };
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'consultor';

function uniqueSlug(name: string) {
  const base = slugify(name);
  const taken = (s: string) => fixed.some(c => c.slug === s) || Boolean(table().prepare('SELECT 1 FROM consultant_profiles WHERE slug=?').get(s));
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** Salva o perfil. submit=true envia para a equipe (ou publica direto, se for uma conta da casa). */
export function saveProfile(user: User, input: Record<string, unknown>, submit: boolean) {
  requireConsultant(user);
  const name = clean(input.name, L.name[1]), title = clean(input.title, L.title[1]);
  const bio = clean(input.bio, L.bio[1]), about = clean(input.about, L.about[1]), languages = clean(input.languages, L.languages[1]);
  const roles = [...new Set((Array.isArray(input.roles) ? input.roles : []).map(String))].filter(r => (roleOptions as readonly string[]).includes(r)).slice(0, L.roles);
  const specialties = [...new Set((Array.isArray(input.specialties) ? input.specialties : []).map(String))].filter(s => (specialtyOptions as readonly string[]).includes(s)).slice(0, L.specialties);
  if (name.length < L.name[0]) throw new BillingError('Informe o nome que vai aparecer no perfil (mínimo 3 letras).');

  const d = table(), now = Date.now(), linked = fixedSlugFor(user.email);
  const current = d.prepare('SELECT * FROM consultant_profiles WHERE user_id=?').get(user.id) as Row | undefined;
  if (submit) {
    const missing = [
      !roles.length && !title && 'com o que você trabalha',
      !specialties.length && 'ao menos uma especialidade',
      bio.length < L.bio[0] && `uma frase de apresentação (mínimo ${L.bio[0]} caracteres)`,
      about.length < L.about[0] && `a biografia (mínimo ${L.about[0]} caracteres)`,
      !current?.photo_url && !linked && 'a foto de perfil',
    ].filter(Boolean);
    if (missing.length) throw new BillingError(`Para enviar, falta: ${missing.join(', ')}.`);
  }

  const prev = current ? String(current.status) as ProfileStatus : 'draft';
  // Perfil aprovado continua aprovado ao ser editado; oculto pela equipe continua oculto.
  const status: ProfileStatus = linked ? (submit || prev === 'approved' ? 'approved' : prev)
    : prev === 'approved' || prev === 'hidden' ? prev : submit ? 'pending' : prev === 'pending' ? 'pending' : 'draft';
  const fields = [name, title, JSON.stringify(roles), JSON.stringify(specialties), bio, about, languages, status];
  if (current) {
    d.prepare(`UPDATE consultant_profiles SET name=?, title=?, roles=?, specialties=?, bio=?, about=?, languages=?, status=?, updated_at=?,
      submitted_at=CASE WHEN ? THEN ? ELSE submitted_at END, approved_at=CASE WHEN ?='approved' AND approved_at IS NULL THEN ? ELSE approved_at END,
      review_note=CASE WHEN ? THEN NULL ELSE review_note END WHERE user_id=?`)
      .run(...fields, now, submit ? 1 : 0, now, status, now, submit ? 1 : 0, user.id);
  } else {
    d.prepare(`INSERT INTO consultant_profiles(user_id, slug, name, title, roles, specialties, bio, about, languages, status, created_at, updated_at, submitted_at, approved_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(user.id, linked || uniqueSlug(name), ...fields, now, now, submit ? now : null, status === 'approved' ? now : null);
  }
  return ownProfile(user);
}

/** Grava a nova foto ou capa; devolve o endereço da imagem anterior (para apagar do armazenamento). */
export function setProfileImage(user: User, kind: 'photo' | 'cover', url: string) {
  requireConsultant(user);
  const d = table();
  if (!d.prepare('SELECT 1 FROM consultant_profiles WHERE user_id=?').get(user.id)) saveProfile(user, {...ownProfile(user)}, false);
  const col = kind === 'photo' ? 'photo_url' : 'cover_url';
  const old = d.prepare(`SELECT ${col} AS u FROM consultant_profiles WHERE user_id=?`).get(user.id) as Row;
  d.prepare(`UPDATE consultant_profiles SET ${col}=?, updated_at=? WHERE user_id=?`).run(url, Date.now(), user.id);
  return old?.u ? String(old.u) : null;
}

// ---------- Aprovação pela equipe ----------

/** E-mails da equipe que aprovam perfis (variável ADMIN_EMAILS, separados por vírgula). */
export function isAdmin(user: User | null) {
  if (!user) return false;
  return (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).includes(user.email.toLowerCase());
}

export function adminProfiles() {
  const rows = table().prepare(`SELECT p.*, u.email FROM consultant_profiles p LEFT JOIN users u ON u.id=p.user_id
    ORDER BY CASE p.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END, p.updated_at DESC`).all() as Row[];
  return rows.map(r => ({
    userId: String(r.user_id), slug: String(r.slug), email: r.email ? String(r.email) : null, status: String(r.status) as ProfileStatus,
    reviewNote: r.review_note ? String(r.review_note) : null, updatedAt: Number(r.updated_at), submittedAt: Number(r.submitted_at) || null,
    consultant: toConsultant(r),
  }));
}

export function adminSetStatus(userId: string, action: string, note: string) {
  const d = table(), now = Date.now();
  const r = d.prepare('SELECT status FROM consultant_profiles WHERE user_id=?').get(userId) as Row | undefined;
  if (!r) throw new BillingError('Perfil não encontrado.', 404);
  const next = ({approve: 'approved', reject: 'rejected', hide: 'hidden'} as Record<string, ProfileStatus>)[action];
  if (!next) throw new BillingError('Ação inválida.');
  if (next === 'rejected' && !note.trim()) throw new BillingError('Escreva o que o consultor precisa ajustar.');
  d.prepare(`UPDATE consultant_profiles SET status=?, review_note=?, approved_at=CASE WHEN ?='approved' THEN COALESCE(approved_at, ?) ELSE approved_at END WHERE user_id=?`)
    .run(next, note.trim().slice(0, 500) || null, next, now, userId);
}

/** Tira do ar perfis cuja conta foi apagada no Supabase (roda de hora em hora e quando a equipe abre a aprovação). */
export async function hideDeletedAccounts() {
  const {adminClient, supabaseConfigured} = await import('./supabase');
  if (!supabaseConfigured()) return 0;
  const rows = table().prepare(`SELECT user_id FROM consultant_profiles WHERE status IN ('approved','pending','draft','rejected')`).all() as Row[];
  let hidden = 0;
  for (const r of rows) {
    const {data, error} = await adminClient().auth.admin.getUserById(String(r.user_id));
    if (!data?.user && error && /not.?found|404/i.test(`${error.status} ${error.message} ${(error as {code?: string}).code}`)) {
      table().prepare(`UPDATE consultant_profiles SET status='hidden', review_note='Conta apagada' WHERE user_id=?`).run(String(r.user_id));
      hidden++;
    }
  }
  return hidden;
}
