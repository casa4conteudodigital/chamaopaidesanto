// Clientes do Supabase usados apenas no servidor (rotas de API).
// O navegador nunca recebe as chaves: o login passa sempre por /api/auth/.
import {createServerClient} from '@supabase/ssr';
import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {cookies} from 'next/headers';

const url = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
// Aceita a chave "anon" antiga ou a nova "publishable" (sb_publishable_...).
const publicKey = () => process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
// Aceita a "service_role" antiga ou a nova "secret" (sb_secret_...). Nunca exponha no navegador.
const secretKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export const supabaseConfigured = () => Boolean(url() && publicKey() && secretKey());

export class AuthUnavailable extends Error {
  constructor() { super('Contas indisponíveis no momento: o Supabase não está configurado no servidor.'); }
}

/** Cliente com a sessão do visitante, lida e gravada nos cookies da resposta. Crie um por requisição. */
export async function authClient(): Promise<SupabaseClient> {
  if (!supabaseConfigured()) throw new AuthUnavailable();
  const store = await cookies();
  return createServerClient(url(), publicKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: list => {
        // Em rotas de API é sempre possível gravar; o try evita erro se for chamado durante a renderização.
        // httpOnly: o cookie da sessão não pode ser lido por scripts da página (o navegador não usa o Supabase direto).
        // secure: só trafega por HTTPS quando o site está publicado em https.
        const secure = (process.env.APP_ORIGIN || '').startsWith('https://');
        try { for (const {name, value, options} of list) store.set(name, value, {...options, httpOnly: true, secure, sameSite: 'lax', path: '/'}); } catch {}
      },
    },
  });
}

let admin: SupabaseClient | undefined;
/** Cliente administrativo (chave secreta): lê e grava a tabela profiles, que não tem acesso público. */
export function adminClient(): SupabaseClient {
  if (!supabaseConfigured()) throw new AuthUnavailable();
  admin ??= createClient(url(), secretKey(), {auth: {persistSession: false, autoRefreshToken: false}});
  return admin;
}
