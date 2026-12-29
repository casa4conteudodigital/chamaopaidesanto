import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {authClient,adminClient,supabaseConfigured} from './supabase';

// Banco local (SQLite) da carteira, pedidos e consultas ao vivo.
// As CONTAS ficam no Supabase; aqui guardamos só uma cópia do nome/e-mail para as telas internas.
let database:DatabaseSync;
export function db(){if(!database){const dir=process.env.AUTH_DATA_DIR||path.join(process.cwd(),'data');mkdirSync(dir,{recursive:true,mode:0o700});database=new DatabaseSync(path.join(dir,'accounts.sqlite'));database.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT,email TEXT UNIQUE,cpf_hash TEXT UNIQUE,cpf_encrypted TEXT,birth TEXT,gender TEXT,role TEXT,password TEXT,consent TEXT);`);}return database;}

export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
/** Chave usada para criptografar o CPF e gerar o hash que impede CPF duplicado. */
export function secret(){const key=process.env.AUTH_SECRET;if(!key||key.length<32)throw new Error('Cadastro indisponível: configure AUTH_SECRET no servidor.');return createHash('sha256').update(key).digest();}
export function encrypt(value:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret(),iv);return [iv.toString('hex'),Buffer.concat([cipher.update(value,'utf8'),cipher.final()]).toString('hex'),cipher.getAuthTag().toString('hex')].join(':');}
/** Abre um valor cifrado por encrypt(). Devolve null se não for possível (ex.: conta da equipe sem CPF). */
export function decrypt(value:string){try{const [iv,data,tag]=value.split(':');if(!iv||!data||!tag)return null;const d=createDecipheriv('aes-256-gcm',secret(),Buffer.from(iv,'hex'));d.setAuthTag(Buffer.from(tag,'hex'));return Buffer.concat([d.update(Buffer.from(data,'hex')),d.final()]).toString('utf8');}catch{return null;}}
export const cpfHash=(cpf:string)=>digest(secret().toString('hex')+cpf);
export function validCpf(s:string){if(!/^\d{11}$/.test(s)||/^(\d)\1+$/.test(s))return false;for(let n=9;n<11;n++){let sum=0;for(let i=0;i<n;i++)sum+=Number(s[i])*(n+1-i);let digit=(sum*10)%11;if(digit===10)digit=0;if(digit!==Number(s[n]))return false;}return true;}
export function ageOf(birth:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(birth))return -1;const d=new Date(birth+'T12:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==birth)return -1;const now=new Date();return now.getUTCFullYear()-d.getUTCFullYear()-(now.toISOString().slice(5,10)<birth.slice(5)?1:0);}

export type SessionUser={id:string;name:string;email:string;role:string};

/** Usuário logado (sessão do Supabase com e-mail confirmado + perfil), ou null. */
export async function currentUser():Promise<SessionUser|null>{
  if(!supabaseConfigured())return null;
  const {data:{user}}=await (await authClient()).auth.getUser();
  if(!user?.email||!user.email_confirmed_at)return null;
  const {data:p}=await adminClient().from('profiles').select('name,role').eq('id',user.id).maybeSingle();
  if(!p)return null;
  const u={id:user.id,name:String(p.name),email:user.email,role:String(p.role)};
  mirror(u);
  return u;
}

// Mantém o nome do cliente disponível para o painel do consultor e os atendimentos (tabelas locais).
function mirror(u:SessionUser){try{db().prepare('DELETE FROM users WHERE email=? AND id<>?').run(u.email,u.id);db().prepare('INSERT INTO users(id,name,email,role) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,role=excluded.role').run(u.id,u.name,u.email,u.role);}catch{}}

// Proteção contra formulários enviados de outros sites: o navegador informa a origem da página que enviou.
// Aceita o endereço de APP_ORIGIN (sem diferença por barra final ou maiúsculas) e o próprio endereço pelo qual o site foi acessado.
export function checkOrigin(req:Request){
  const origin=(req.headers.get('origin')||'').toLowerCase();
  const norm=(u:string)=>u.trim().replace(/\/+$/,'').toLowerCase();
  const allowed=new Set<string>();
  if(process.env.APP_ORIGIN)allowed.add(norm(process.env.APP_ORIGIN));
  const host=req.headers.get('x-forwarded-host')||req.headers.get('host');
  if(host){const proto=(req.headers.get('x-forwarded-proto')||new URL(req.url).protocol.replace(':','')).split(',')[0].trim();allowed.add(norm(`${proto}://${host.split(',')[0].trim()}`));}
  else allowed.add(norm(new URL(req.url).origin));
  if(!origin||!allowed.has(origin))throw new Error('Origem da solicitação inválida.');
}

// Limite de tentativas em memória (por instância do servidor). O Supabase aplica os próprios limites de envio de e-mail e login.
const g=globalThis as unknown as {__attempts?:Map<string,{count:number;expires:number}>};
const attempts=g.__attempts??=new Map();
export function throttle(key:string,limit=10){
  const now=Date.now(),k=digest(key);
  if(attempts.size>5000)for(const [a,v] of attempts)if(v.expires<now)attempts.delete(a);
  const cur=attempts.get(k);const next=cur&&cur.expires>now?{count:cur.count+1,expires:cur.expires}:{count:1,expires:now+15*60000};
  attempts.set(k,next);
  if(next.count>limit)throw new Error('Muitas tentativas. Aguarde 15 minutos.');
}
