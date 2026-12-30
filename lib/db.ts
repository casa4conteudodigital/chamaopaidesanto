// Conexão do servidor com o banco Postgres do Supabase (esquema "app").
//
// Usa a string de conexão DATABASE_URL (Supabase → Connect → "Session pooler").
// Todas as tabelas ficam no esquema "app", que a API pública do Supabase não expõe:
// só o servidor do site lê e grava. Ao ligar, o site cria as tabelas que faltarem
// (supabase/migrations/20261230000000_app_data.sql).
import postgres from 'postgres';
import {readFileSync} from 'node:fs';
import path from 'node:path';

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;
/** Conexão comum ou a de uma transação em andamento: as funções aceitam as duas. */
export type Db = Sql | Tx;
export type Row = Record<string, unknown>;

const SCHEMA_FILE = '20261230000000_app_data.sql';

// Números grandes (bigint e somas) chegam como texto pelo protocolo; aqui viram number.
// Datas em milissegundos e centavos cabem com folga no number do JavaScript.
const asNumber = (to: number) => ({to, from: [to], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x)});

type Store = {sql?: Sql; ready?: Promise<void>};
const g = globalThis as typeof globalThis & {__chamaDb?: Store};
const store = g.__chamaDb ??= {};

export class DatabaseUnavailable extends Error {
  constructor() { super('Banco de dados indisponível: configure DATABASE_URL no servidor.'); }
}

export const databaseConfigured = () => Boolean(process.env.DATABASE_URL);

function connect(): Sql {
  if (store.sql) return store.sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseUnavailable();
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  store.sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL || 5),
    idle_timeout: 30,
    connect_timeout: 15,
    prepare: false,               // compatível com o pooler do Supabase (modo transação ou sessão)
    ssl: local ? false : 'require',
    onnotice: () => {},           // avisos do "create ... if not exists" não interessam
    types: {int8: asNumber(20), numeric: asNumber(1700)},
    connection: {application_name: 'chama-o-pai'},
  }) as unknown as Sql;
  return store.sql;
}

function schemaSql() {
  const candidates = [path.join(process.cwd(), 'supabase', 'migrations', SCHEMA_FILE)];
  for (const file of candidates) { try { return readFileSync(file, 'utf8'); } catch {} }
  throw new Error(`Arquivo do esquema do banco não encontrado (${SCHEMA_FILE}).`);
}

/** Conexão pronta para uso (cria as tabelas na primeira vez). */
export async function db(): Promise<Sql> {
  const sql = connect();
  store.ready ??= sql.unsafe(schemaSql()).simple().then(() => undefined).catch(e => { store.ready = undefined; throw e; });
  await store.ready;
  return sql;
}

/** Executa várias operações como uma só: ou tudo é gravado, ou nada é. */
export async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = await db();
  return sql.begin(fn) as Promise<T>;
}

/**
 * Trava por chave até o fim da transação (ex.: a carteira de um cliente).
 * Garante que duas compras simultâneas não usem o mesmo saldo.
 */
export async function lock(tx: Tx, key: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/** Fecha as conexões (usado em testes e scripts). */
export async function closeDb() {
  const sql = store.sql;
  store.sql = undefined; store.ready = undefined;
  await sql?.end({timeout: 5});
}
