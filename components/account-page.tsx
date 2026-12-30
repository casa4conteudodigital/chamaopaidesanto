'use client';
// Página "Minha conta": boas-vindas, saldo da carteira (cliente) ou status do perfil (consultor), atalhos e senha.
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Wallet,Plus,ReceiptText,Clock,LogOut,LoaderCircle,ArrowRight,ShieldCheck,IdCard} from 'lucide-react';
import {useAuth} from './auth';
import {accountLinks,firstName,logout,useWalletSummary,balanceText} from './account-nav';
import {PasswordChange} from './password-change';
import {cents} from '@/lib/billing-config';
import {statusLabel,type ProfileStatus} from '@/lib/profile-options';

function WalletCard(){
  const {summary,failed,reload}=useWalletSummary(true);
  useEffect(()=>{reload();},[]); // eslint-disable-line react-hooks/exhaustive-deps -- sempre o saldo atual ao abrir a conta
  const empty=summary&&!summary.unlimited&&summary.balance<=0;
  return <section className="account-card account-wallet" aria-labelledby="acc-wallet-title">
    <div className="account-wallet-main">
      <span className="account-card-icon" aria-hidden="true"><Wallet size={24}/></span>
      <p id="acc-wallet-title" className="account-card-label">Saldo da sua carteira</p>
      <p className="account-balance" aria-live="polite">{summary?balanceText(summary):failed?'—':<LoaderCircle className="auth-spin" size={28} aria-label="Carregando saldo"/>}</p>
      {failed&&<p className="account-wallet-note">Não foi possível carregar o saldo agora. <button type="button" className="auth-link-button" onClick={reload}>Tentar de novo</button></p>}
      {summary&&summary.pending>0&&<p className="account-wallet-note wait"><Clock size={16} aria-hidden="true"/>{summary.pending===1?'1 pagamento aguardando confirmação.':`${summary.pending} pagamentos aguardando confirmação.`} O saldo é atualizado assim que o pagamento for aprovado.</p>}
      {empty&&!summary.pending&&<p className="account-wallet-note">Você ainda não tem créditos. Adicione créditos por Pix ou cartão para usar nas consultas ao vivo e no Astral 15.</p>}
      {summary?.unlimited&&<p className="account-wallet-note ok">Conta da equipe: consultas ao vivo e Astral 15 sem cobrança, com qualquer consultor. Comprar créditos continua funcionando, para testar o pagamento.</p>}
      {summary&&!summary.unlimited&&!empty&&!summary.pending&&<p className="account-wallet-note ok">Créditos disponíveis para consultas ao vivo e Astral 15.</p>}
    </div>
    <div className="account-wallet-actions">
      <Link href="/carteira/#comprar" className="button primary"><Plus size={18} aria-hidden="true"/>Adicionar créditos</Link>
      <Link href="/carteira/#extrato" className="button soft"><ReceiptText size={18} aria-hidden="true"/>Ver extrato</Link>
    </div>
  </section>;
}

function ProfileCard(){
  const [status,setStatus]=useState<ProfileStatus|null>(null),[failed,setFailed]=useState(false);
  useEffect(()=>{fetch('/api/consultor/perfil/',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(d=>setStatus(d.profile?.status??null)).catch(()=>setFailed(true));},[]);
  return <section className="account-card account-wallet" aria-labelledby="acc-profile-title">
    <div className="account-wallet-main">
      <span className="account-card-icon" aria-hidden="true"><IdCard size={24}/></span>
      <p id="acc-profile-title" className="account-card-label">Seu perfil público</p>
      <p className={`account-status status-${status??'none'}`}>{status?statusLabel[status]:failed?'—':<LoaderCircle className="auth-spin" size={24} aria-label="Carregando"/>}</p>
      <p className="account-wallet-note">{status==='approved'?'Seu perfil está visível para os clientes.':status==='pending'?'A equipe está revisando. Você recebe o resultado aqui no site.':status==='rejected'?'A equipe pediu ajustes. Abra o perfil para ver o que mudar.':'Complete foto, capa e biografia e envie para a equipe aprovar.'}</p>
    </div>
    <div className="account-wallet-actions">
      <Link href="/painel/perfil/" className="button primary">Editar meu perfil<ArrowRight size={18} aria-hidden="true"/></Link>
      <Link href="/painel/" className="button soft">Painel ao vivo</Link>
    </div>
  </section>;
}

export function Account(){
  const {user,ready}=useAuth();const [leaving,setLeaving]=useState(false);
  if(!ready)return <section className="container section account-page"><p className="account-loading"><LoaderCircle className="auth-spin" size={22} aria-hidden="true"/>Carregando sua conta…</p></section>;
  if(!user)return <section className="container section account-page"><div className="account-hero"><h1>Entre para acessar sua conta</h1><p>Sua carteira, seus atendimentos e seu perfil ficam aqui.</p><Link href="/login/?next=/conta/" className="button primary">Entrar ou criar conta</Link></div></section>;
  const client=user.role==='cliente';
  const tiles=accountLinks(user).filter(l=>l.href!=='/conta/'&&l.href!=='/admin/consultores/');
  return <section className="container section account-page">
    <header className="account-hero">
      <span className="account-avatar" aria-hidden="true">{firstName(user.name).charAt(0).toUpperCase()}</span>
      <p className="eyebrow">{client?'ÁREA DO CLIENTE':'ÁREA DO CONSULTOR'}</p>
      <h1>Olá, <em>{firstName(user.name)}</em>!</h1>
      <p className="account-email">{user.email}</p>
    </header>

    {client?<WalletCard/>:<ProfileCard/>}

    <section aria-labelledby="acc-shortcuts">
      <h2 id="acc-shortcuts" className="account-section-title">O que você quer fazer?</h2>
      <div className={`account-tiles count-${tiles.length}`}>
        {tiles.map(({href,label,text,icon:Icon})=><Link key={href} href={href} className="account-tile">
          <span className="account-tile-icon" aria-hidden="true"><Icon size={22}/></span>
          <strong>{label}</strong><span>{text}</span>
          <ArrowRight className="account-tile-arrow" size={18} aria-hidden="true"/>
        </Link>)}
      </div>
    </section>

    {user.admin&&<section className="account-card account-admin" aria-labelledby="acc-admin">
      <span className="account-card-icon" aria-hidden="true"><ShieldCheck size={22}/></span>
      <div><p className="eyebrow">EQUIPE CHAMA O PAI</p><h2 id="acc-admin">Administração do site</h2><p>Revise e publique os perfis dos consultores que se cadastraram.</p></div>
      <Link href="/admin/consultores/" className="button primary">Aprovar consultores<ArrowRight size={18} aria-hidden="true"/></Link>
    </section>}

    <section className="account-card"><PasswordChange/></section>

    <button type="button" className="button account-logout" disabled={leaving} onClick={async()=>{setLeaving(true);try{await logout();}finally{setLeaving(false);}}}>
      {leaving?<LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>:<LogOut size={18} aria-hidden="true"/>}Sair da conta
    </button>
  </section>;
}
