-- Perfis das contas do Chama o Pai (cada linha pertence a um usuário do Supabase Auth).
-- O CPF nunca é guardado em texto puro: cpf_hash impede duplicidade e cpf_encrypted é AES-256-GCM (chave AUTH_SECRET).
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 3 and 120),
  role          text not null check (role in ('cliente', 'consultor')),
  cpf_hash      text not null unique,
  cpf_encrypted text not null,
  birth         date not null,
  gender        text not null check (gender in ('Masculino', 'Feminino', 'Outro', 'Prefiro não informar')),
  consent_at    timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

-- Sem políticas de RLS de propósito: nem o navegador nem usuários logados acessam a tabela diretamente.
-- Somente o servidor do site, com a chave secreta (service_role), lê e grava.
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
