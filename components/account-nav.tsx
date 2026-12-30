'use client';
// Navegação de quem está logado: menu "Minha conta" no cabeçalho, barra de atalhos e saldo da carteira.
// Nada disso aparece para quem ainda não entrou no site.
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {UserRound,Wallet,Inbox,MessageCircle,Sparkles,Radio,IdCard,ShieldCheck,LogOut,ChevronDown,LoaderCircle,type LucideIcon} from 'lucide-react';
import {useAuth} from './auth';
import {cents} from '@/lib/billing-config';

type User={name:string;email:string;role:string;admin?:boolean};
export type AccountLinkItem={href:string;label:string;short:string;icon:LucideIcon;text:string;wallet?:boolean};

/** Atalhos de cada tipo de conta (a mesma lista vale para o menu, a barra e a página da conta). */
export function accountLinks(user:User):AccountLinkItem[]{
  const list:AccountLinkItem[]=user.role==='consultor'?[
    {href:'/conta/',label:'Minha conta',short:'Conta',icon:UserRound,text:'Seus dados e sua senha.'},
    {href:'/painel/',label:'Painel ao vivo',short:'Painel ao vivo',icon:Radio,text:'Fique online e receba chamados.'},
    {href:'/painel/perfil/',label:'Meu perfil público',short:'Meu perfil',icon:IdCard,text:'Foto, capa, biografia e especialidades.'},
    {href:'/atendimentos/',label:'Perguntas do Astral 15',short:'Perguntas',icon:Inbox,text:'Responda os clientes dentro do prazo.'},
  ]:[
    {href:'/conta/',label:'Minha conta',short:'Conta',icon:UserRound,text:'Seus dados e sua senha.'},
    {href:'/carteira/',label:'Minha carteira',short:'Carteira',icon:Wallet,text:'Saldo, créditos e extrato.',wallet:true},
    {href:'/atendimentos/',label:'Meus atendimentos',short:'Atendimentos',icon:Inbox,text:'Perguntas, respostas e prazos.'},
    {href:'/consultas/',label:'Consultas ao vivo',short:'Consultas',icon:MessageCircle,text:'Chat, voz ou vídeo com um consultor.'},
    {href:'/astral-15/',label:'Astral 15',short:'Astral 15',icon:Sparkles,text:'Pergunta rápida com resposta em até 24h.'},
  ];
  if(user.admin)list.push({href:'/admin/consultores/',label:'Aprovar consultores',short:'Administração',icon:ShieldCheck,text:'Revise e publique os perfis.'});
  return list;
}

export const firstName=(name:string)=>name.trim().split(/\s+/)[0]||name;
const isCurrent=(path:string,href:string)=>href==='/conta/'?path==='/conta/':path.startsWith(href)&&!(href==='/painel/'&&path.startsWith('/painel/perfil'));

export async function logout(){
  const r=await fetch('/api/auth/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});
  if(r.ok)location.assign('/');
}

// ---------- Saldo da carteira (compartilhado entre o menu, a barra e a página da conta) ----------
export type WalletSummary={balance:number;pending:number;unlimited?:boolean}|null;
/** Saldo para mostrar: a conta da equipe tem créditos ilimitados. */
export const balanceText=(s:NonNullable<WalletSummary>)=>s.unlimited?'Ilimitado':cents(s.balance);
let summary:WalletSummary=null,loadedAt=0,loading:Promise<void>|null=null,failed=false;
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(f=>f());
function loadSummary(force=false){
  if(loading||(!force&&Date.now()-loadedAt<30_000&&summary))return;
  loading=fetch('/api/wallet/?resumo=1',{cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error();summary=await r.json();failed=false;loadedAt=Date.now();})
    .catch(()=>{failed=true;}).finally(()=>{loading=null;emit();});
}
/** Força a atualização do saldo no cabeçalho (ex.: depois de um pagamento aprovado). */
export const refreshWalletSummary=()=>loadSummary(true);
/** Saldo do cliente logado. Atualiza ao trocar de página (no máximo a cada 30 segundos). */
export function useWalletSummary(enabled:boolean){
  const path=usePathname();
  const snap=useSyncExternalStore(useCallback((f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};},[]),()=>summary,()=>null);
  useEffect(()=>{if(enabled)loadSummary(path.startsWith('/carteira'));},[enabled,path]);
  return {summary:enabled?snap:null,failed:enabled&&failed&&!snap,reload:()=>loadSummary(true)};
}

function BalanceChip({summary}:{summary:WalletSummary}){
  return <span className="acct-balance" aria-label={summary?`Saldo ${balanceText(summary)}`:'Carregando saldo'}>{summary?balanceText(summary):<LoaderCircle className="auth-spin" size={13} aria-hidden="true"/>}</span>;
}

/** Botão "Minha conta" do cabeçalho: abre um menu com saldo, atalhos e "Sair da conta". */
export function AccountMenu(){
  const {user,ready}=useAuth();const path=usePathname();
  const [open,setOpen]=useState(false),[leaving,setLeaving]=useState(false);
  const ref=useRef<HTMLDivElement>(null);
  const client=user?.role==='cliente';
  const {summary}=useWalletSummary(!!user&&client);
  useEffect(()=>setOpen(false),[path]);
  useEffect(()=>{
    if(!open)return;
    const click=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);(ref.current?.querySelector('.acct-trigger') as HTMLElement|null)?.focus();}};
    document.addEventListener('mousedown',click);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('mousedown',click);document.removeEventListener('keydown',key);};
  },[open]);
  if(!ready)return <span className="account-link acct-placeholder" aria-hidden="true">Minha conta</span>;
  if(!user)return <Link className="account-link" href="/login/">Entrar</Link>;
  const links=accountLinks(user);
  return <div className={`acct-menu${open?' is-open':''}`} ref={ref}>
    <button type="button" className="acct-trigger" aria-expanded={open} aria-controls="acct-dropdown" onClick={()=>setOpen(o=>!o)}>
      <span className="acct-avatar" aria-hidden="true">{firstName(user.name).charAt(0).toUpperCase()}</span>
      <span>Minha conta</span><ChevronDown size={16} className="acct-chevron" aria-hidden="true"/>
    </button>
    {open&&<div id="acct-dropdown" className="acct-dropdown">
      <div className="acct-who"><strong>{user.name}</strong><span>{user.email}</span></div>
      {client&&<Link href="/carteira/" className="acct-wallet" onClick={()=>setOpen(false)}>
        <span><Wallet size={18} aria-hidden="true"/>Saldo da carteira</span>
        <strong>{summary?balanceText(summary):'…'}</strong>
        {summary&&summary.pending>0&&<small>{summary.pending===1?'1 pagamento aguardando confirmação':`${summary.pending} pagamentos aguardando confirmação`}</small>}
      </Link>}
      <ul>{links.map(({href,label,icon:Icon})=><li key={href}><Link href={href} aria-current={isCurrent(path,href)?'page':undefined} onClick={()=>setOpen(false)}><Icon size={18} aria-hidden="true"/>{label}</Link></li>)}</ul>
      <button type="button" className="acct-logout" disabled={leaving} onClick={async()=>{setLeaving(true);try{await logout();}finally{setLeaving(false);}}}>
        {leaving?<LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>:<LogOut size={18} aria-hidden="true"/>}Sair da conta
      </button>
    </div>}
  </div>;
}

/** Faixa de atalhos logo abaixo do cabeçalho, só para quem entrou na conta. */
export function MemberBar(){
  const {user}=useAuth();const path=usePathname();
  const client=user?.role==='cliente';
  const {summary}=useWalletSummary(!!user&&client);
  if(!user)return null;
  return <nav className="member-bar" aria-label="Atalhos da sua conta">
    <div className="member-bar-inner">
      {accountLinks(user).map(({href,short,icon:Icon,wallet})=><Link key={href} href={href} aria-current={isCurrent(path,href)?'page':undefined}>
        <Icon size={16} aria-hidden="true"/>{short}{wallet&&<BalanceChip summary={summary}/>}
      </Link>)}
      <button type="button" className="member-bar-logout" onClick={logout}><LogOut size={16} aria-hidden="true"/>Sair</button>
    </div>
  </nav>;
}
