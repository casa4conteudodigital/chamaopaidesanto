-- Dados do site (carteira, pagamentos, Astral 15, consultas ao vivo e perfis de consultores).
--
-- Ficam no esquema "app", que NÃO é exposto pela API pública do Supabase (só "public" é).
-- Quem lê e grava é apenas o servidor do site, pela conexão direta (DATABASE_URL).
-- O próprio site também cria estas tabelas ao ligar; rodar este arquivo no SQL Editor é opcional e seguro
-- (tudo usa "if not exists").
--
-- Datas e horas são guardadas em milissegundos desde 1970 (bigint), como no restante do código.
-- Valores em dinheiro são centavos (bigint).

create schema if not exists app;
revoke all on schema app from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on schema app from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on schema app from authenticated'; end if;
end $$;

-- Carteira: o saldo é sempre a soma dos lançamentos. (kind, ref) único impede crédito ou cobrança em dobro.
create table if not exists app.wallet_entries (
  id          text primary key,
  user_id     text   not null,
  amount      bigint not null,
  kind        text   not null,
  ref         text   not null,
  description text   not null,
  created_at  bigint not null,
  unique (kind, ref)
);
create index if not exists wallet_user on app.wallet_entries (user_id, created_at);

-- Compras de créditos (Pix na tela ou checkout de cartão do PagBank).
create table if not exists app.payments (
  id               text primary key,
  user_id          text   not null,
  package_id       text   not null,
  amount           bigint not null,
  bonus            bigint not null,
  status           text   not null,
  gateway_order_id text,
  checkout_id      text,
  created_at       bigint not null,
  updated_at       bigint not null,
  method           text   not null default 'checkout',
  pix_text         text,
  pix_expires      bigint
);
create index if not exists payments_user on app.payments (user_id, status, created_at);

-- Astral 15: pacotes de perguntas e perguntas.
create table if not exists app.question_orders (
  id         text primary key,
  user_id    text    not null,
  consultant text    not null,
  topic      text    not null,
  count      integer not null,
  price      bigint  not null,
  created_at bigint  not null,
  expires_at bigint  not null,
  closed_at  bigint
);
create index if not exists orders_user on app.question_orders (user_id, created_at);
create index if not exists orders_consultant on app.question_orders (consultant, created_at);

create table if not exists app.questions (
  id          text primary key,
  order_id    text   not null references app.question_orders (id) on delete cascade,
  body        text   not null,
  answer      text,
  status      text   not null,
  asked_at    bigint not null,
  answered_at bigint,
  deadline    bigint not null
);
create index if not exists questions_order on app.questions (order_id, asked_at);
create index if not exists questions_waiting on app.questions (deadline) where status = 'aguardando';

-- Consultas ao vivo.
create table if not exists app.consultant_presence (
  slug      text primary key,
  online    integer not null,
  last_seen bigint  not null
);

create table if not exists app.live_sessions (
  id              text primary key,
  user_id         text    not null,
  consultant      text    not null,
  mode            text    not null,
  topic           text    not null,
  rate            bigint  not null,
  status          text    not null,
  created_at      bigint  not null,
  accepted_at     bigint,
  started_at      bigint,
  ended_at        bigint,
  billed_minutes  integer not null default 0,
  end_reason      text,
  client_seen     bigint  not null default 0,
  consultant_seen bigint  not null default 0
);
create index if not exists live_user on app.live_sessions (user_id, created_at);
create index if not exists live_consultant on app.live_sessions (consultant, status);
create index if not exists live_open on app.live_sessions (status) where status in ('requested', 'accepted', 'active');

create table if not exists app.live_messages (
  id         text primary key,
  session_id text   not null references app.live_sessions (id) on delete cascade,
  author     text   not null,
  body       text   not null,
  created_at bigint not null
);
create index if not exists live_messages_session on app.live_messages (session_id, created_at);

-- Tempo online dos consultores por dia e hora (horário de Brasília).
create table if not exists app.presence_time (
  slug    text    not null,
  day     text    not null,
  hour    integer not null,
  seconds bigint  not null,
  primary key (slug, day, hour)
);

-- Perfis públicos dos consultores (aprovados pela equipe).
create table if not exists app.consultant_profiles (
  user_id      text primary key,
  slug         text   not null unique,
  name         text   not null,
  title        text   not null default '',
  roles        text   not null default '[]',
  specialties  text   not null default '[]',
  bio          text   not null default '',
  about        text   not null default '',
  languages    text   not null default '',
  photo_url    text,
  cover_url    text,
  status       text   not null default 'draft',
  review_note  text,
  created_at   bigint not null,
  updated_at   bigint not null,
  submitted_at bigint,
  approved_at  bigint
);
create index if not exists consultant_profiles_status on app.consultant_profiles (status, approved_at);

-- Pedidos ainda abertos (conferência de vencidos para estorno).
create index if not exists orders_open on app.question_orders (expires_at) where closed_at is null;

-- Segunda camada de proteção: RLS ligado e sem regras = nenhuma linha visível para os papéis da API pública
-- (anon/authenticated), mesmo que alguém um dia exponha o esquema "app" por engano.
-- O servidor do site entra como dono das tabelas e não é afetado.
alter table app.wallet_entries      enable row level security;
alter table app.payments            enable row level security;
alter table app.question_orders     enable row level security;
alter table app.questions           enable row level security;
alter table app.consultant_presence enable row level security;
alter table app.live_sessions       enable row level security;
alter table app.live_messages       enable row level security;
alter table app.presence_time       enable row level security;
alter table app.consultant_profiles enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on all tables in schema app from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on all tables in schema app from authenticated'; end if;
end $$;

-- Conta da equipe (ADMIN_EMAILS): consultas e perguntas sem cobrança, para testes e acompanhamento.
-- A marca fica gravada em cada atendimento: ele nunca cobra nem devolve valores à carteira.
alter table app.live_sessions   add column if not exists unlimited boolean not null default false;
alter table app.question_orders add column if not exists unlimited boolean not null default false;
