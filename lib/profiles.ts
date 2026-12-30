// Perfis públicos dos consultores (somente no servidor). Tabela app.consultant_profiles no Postgres do Supabase.
//
// Cada conta de consultor tem no máximo um perfil. Ciclo:
//   draft (rascunho) → pending (enviado para a equipe) → approved (aparece no site)
//   A equipe também pode marcar rejected (precisa de ajustes, com observação) ou hidden (tirar do ar).
// Perfil aprovado que é editado continua no ar: as mudanças aparecem na hora.
// Contas ligadas pela variável CONSULTANT_ACCOUNTS (ex.: Pai Vinny) usam o slug fixo e são aprovadas ao enviar.
import {db, transaction, type Db, type Row} from './db';
import {BillingError} from './errors';
import {consultants as fixed, type Consultant} from './consultants';
import {roleOptions, specialtyOptions, PROFILE_LIMITS as L, type ProfileStatus} from './profile-options';

type User = {id: string; name: string; email: string; role: string};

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
export async function slugForUser(user: User, sql?: Db) {
  if (user.role !== 'consultor') return null;
  const linked = fixedSlugFor(user.email);
  if (linked) return linked;
  const q = sql ?? await db();
  const [r] = await q`select slug from app.consultant_profiles where user_id=${user.id} and status='approved'`;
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
// Lista guardada por 15s (aparece em quase todas as páginas). Qualquer mudança de perfil apaga a cópia na hora.
const cg = globalThis as typeof globalThis & {__chamaConsultants?: {at: number; list: Promise<Consultant[]>}};
const CACHE_MS = 15_000;
export const forgetConsultants = () => { cg.__chamaConsultants = undefined; };

export async function listConsultants(sql?: Db): Promise<Consultant[]> {
  if (sql) return loadConsultants(sql); // dentro de uma transação: sempre do banco
  const c = cg.__chamaConsultants;
  if (c && Date.now() - c.at < CACHE_MS) return c.list;
  const list = loadConsultants();
  cg.__chamaConsultants = {at: Date.now(), list};
  list.catch(() => { if (cg.__chamaConsultants?.list === list) forgetConsultants(); });
  return list;
}

async function loadConsultants(sql?: Db): Promise<Consultant[]> {
  let rows: Row[];
  try {
    const q = sql ?? await db();
    rows = await q`select * from app.consultant_profiles where status='approved' order by approved_at`;
  } catch (e) {
    if (sql) throw e;
    // Banco fora do ar: as páginas públicas continuam mostrando os consultores fixos da casa.
    console.error('[perfis] banco indisponível:', e instanceof Error ? e.message : e);
    rows = [];
    queueMicrotask(forgetConsultants); // não guarda a lista sem o banco: tenta de novo na próxima visita
  }
  const bySlug = new Map(rows.map(r => [String(r.slug), r]));
  const base = fixed.filter(c => !c.demo).map(c => bySlug.has(c.slug) ? toConsultant(bySlug.get(c.slug)!, c) : c);
  return [...base, ...rows.filter(r => !fixed.some(c => c.slug === r.slug)).map(r => toConsultant(r))];
}

export async function findConsultant(slug: string, sql?: Db) {
  return (await listConsultants(sql)).find(c => c.slug === slug);
}

/** Nome para históricos (consultas e pedidos antigos), mesmo que o perfil tenha saído do ar. */
export async function consultantName(slug: string, sql?: Db) {
  const f = fixed.find(c => c.slug === slug);
  if (f) return f.name;
  const q = sql ?? await db();
  const [r] = await q`select name from app.consultant_profiles where slug=${slug}`;
  return r ? String(r.name) : slug;
}

/** Vários nomes de uma vez (listas de pedidos e consultas). */
export async function consultantNames(slugs: string[], sql?: Db) {
  const names = new Map<string, string>();
  const missing = [...new Set(slugs)].filter(s => { const f = fixed.find(c => c.slug === s); if (f) names.set(s, f.name); return !f; });
  if (missing.length) {
    const q = sql ?? await db();
    for (const r of await q`select slug, name from app.consultant_profiles where slug in ${q(missing)}`) names.set(String(r.slug), String(r.name));
  }
  return (slug: string) => names.get(slug) ?? slug;
}

// ---------- Edição pelo próprio consultor ----------

export type OwnProfile = {
  slug: string | null; status: ProfileStatus; reviewNote: string | null; linked: boolean;
  name: string; title: string; roles: string[]; specialties: string[]; bio: string; about: string; languages: string;
  photoUrl: string | null; coverUrl: string | null; updatedAt: number | null;
};

async function requireConsultant(user: User, sql: Db) {
  if (user.role !== 'consultor') throw new BillingError('Área exclusiva de contas de consultor.', 403);
  // Conta da casa recriada com outro e-mail (CONSULTANT_ACCOUNTS atualizado): o perfil fixo passa para a conta nova,
  // com foto, capa e textos já cadastrados.
  const linked = fixedSlugFor(user.email);
  if (linked) {
    const [mine] = await sql`select slug from app.consultant_profiles where user_id=${user.id}`;
    if (!mine) await sql`update app.consultant_profiles set user_id=${user.id},
      status=case when status='hidden' then 'approved' else status end, review_note=null
      where slug=${linked} and user_id<>${user.id}`;
  }
}

export async function ownProfile(user: User): Promise<OwnProfile> {
  const sql = await db();
  await requireConsultant(user, sql);
  const [r] = await sql`select * from app.consultant_profiles where user_id=${user.id}`;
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

async function uniqueSlug(name: string, sql: Db) {
  const base = slugify(name);
  const taken = async (s: string) => fixed.some(c => c.slug === s) || (await sql`select 1 from app.consultant_profiles where slug=${s}`).length > 0;
  if (!await taken(base)) return base;
  for (let n = 2; ; n++) if (!await taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** Salva o perfil. submit=true envia para a equipe (ou publica direto, se for uma conta da casa). */
export async function saveProfile(user: User, input: Record<string, unknown>, submit: boolean) {
  const name = clean(input.name, L.name[1]), title = clean(input.title, L.title[1]);
  const bio = clean(input.bio, L.bio[1]), about = clean(input.about, L.about[1]), languages = clean(input.languages, L.languages[1]);
  const roles = [...new Set((Array.isArray(input.roles) ? input.roles : []).map(String))].filter(r => (roleOptions as readonly string[]).includes(r)).slice(0, L.roles);
  const specialties = [...new Set((Array.isArray(input.specialties) ? input.specialties : []).map(String))].filter(s => (specialtyOptions as readonly string[]).includes(s)).slice(0, L.specialties);

  await transaction(async tx => {
    await requireConsultant(user, tx);
    if (name.length < L.name[0]) throw new BillingError('Informe o nome que vai aparecer no perfil (mínimo 3 letras).');
    const now = Date.now(), linked = fixedSlugFor(user.email);
    const [current] = await tx`select * from app.consultant_profiles where user_id=${user.id} for update`;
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
    const rolesJson = JSON.stringify(roles), specialtiesJson = JSON.stringify(specialties);
    if (current) {
      await tx`update app.consultant_profiles set name=${name}, title=${title}, roles=${rolesJson}, specialties=${specialtiesJson},
        bio=${bio}, about=${about}, languages=${languages}, status=${status}, updated_at=${now},
        submitted_at=${submit ? now : current.submitted_at ?? null},
        approved_at=${status === 'approved' && !current.approved_at ? now : current.approved_at ?? null},
        review_note=${submit ? null : current.review_note ?? null}
        where user_id=${user.id}`;
    } else {
      const slug = linked || await uniqueSlug(name, tx);
      await tx`insert into app.consultant_profiles(user_id, slug, name, title, roles, specialties, bio, about, languages, status, created_at, updated_at, submitted_at, approved_at)
        values(${user.id}, ${slug}, ${name}, ${title}, ${rolesJson}, ${specialtiesJson}, ${bio}, ${about}, ${languages}, ${status}, ${now}, ${now},
          ${submit ? now : null}, ${status === 'approved' ? now : null})`;
    }
  });
  forgetConsultants();
  return ownProfile(user);
}

/** Grava a nova foto ou capa; devolve o endereço da imagem anterior (para apagar do armazenamento). */
export async function setProfileImage(user: User, kind: 'photo' | 'cover', url: string) {
  const sql = await db();
  await requireConsultant(user, sql);
  if (!(await sql`select 1 from app.consultant_profiles where user_id=${user.id}`).length) await saveProfile(user, {...await ownProfile(user)}, false);
  const col = kind === 'photo' ? 'photo_url' : 'cover_url';
  return transaction(async tx => {
    const [old] = await tx`select ${tx(col)} as u from app.consultant_profiles where user_id=${user.id} for update`;
    await tx`update app.consultant_profiles set ${tx(col)}=${url}, updated_at=${Date.now()} where user_id=${user.id}`;
    return old?.u ? String(old.u) : null;
  }).finally(forgetConsultants);
}

// ---------- Aprovação pela equipe ----------

/** E-mails da equipe que aprovam perfis (variável ADMIN_EMAILS, separados por vírgula). */
export function isAdmin(user: User | null) {
  if (!user) return false;
  return (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).includes(user.email.toLowerCase());
}

export async function adminProfiles() {
  const sql = await db();
  // O e-mail vem direto do cadastro do Supabase (auth.users), que fica no mesmo banco.
  const rows = await sql`select p.*, u.email from app.consultant_profiles p left join auth.users u on u.id::text = p.user_id
    order by case p.status when 'pending' then 0 when 'rejected' then 1 when 'draft' then 2 else 3 end, p.updated_at desc`;
  return rows.map(r => ({
    userId: String(r.user_id), slug: String(r.slug), email: r.email ? String(r.email) : null, status: String(r.status) as ProfileStatus,
    reviewNote: r.review_note ? String(r.review_note) : null, updatedAt: Number(r.updated_at), submittedAt: Number(r.submitted_at) || null,
    consultant: toConsultant(r),
  }));
}

export async function adminSetStatus(userId: string, action: string, note: string) {
  const next = ({approve: 'approved', reject: 'rejected', hide: 'hidden'} as Record<string, ProfileStatus>)[action];
  if (!next) throw new BillingError('Ação inválida.');
  if (next === 'rejected' && !note.trim()) throw new BillingError('Escreva o que o consultor precisa ajustar.');
  const sql = await db(), now = Date.now();
  const r = await sql`update app.consultant_profiles set status=${next}, review_note=${note.trim().slice(0, 500) || null},
    approved_at=case when ${next === 'approved'} then coalesce(approved_at, ${now}) else approved_at end
    where user_id=${userId}`;
  forgetConsultants();
  if (!r.count) throw new BillingError('Perfil não encontrado.', 404);
}

/** Tira do ar perfis cuja conta foi apagada no Supabase (roda de hora em hora e quando a equipe abre a aprovação). */
export async function hideDeletedAccounts() {
  const sql = await db();
  // Mesmo banco do Supabase: basta conferir quem não existe mais em auth.users.
  const r = await sql`update app.consultant_profiles p set status='hidden', review_note='Conta apagada'
    where p.status in ('approved','pending','draft','rejected') and not exists (select 1 from auth.users u where u.id::text = p.user_id)`;
  if (r.count) forgetConsultants();
  return r.count;
}
