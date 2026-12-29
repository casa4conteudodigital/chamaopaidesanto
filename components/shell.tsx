'use client';
import {PlayBadge} from './app-download';
import {AuthProvider,useAuth} from './auth';
import {AccountMenu,MemberBar,accountLinks,logout} from './account-nav';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState,ViewTransition} from 'react';
import {AnimatePresence,motion} from 'motion/react';
import {ShoppingBag,ArrowUpRight,UserRound,LogOut} from 'lucide-react';
import {CartProvider,useCart} from './cart';
import WhatsappFloat from './whatsapp-float';
import {AccessibilityProvider,AccessibilityBar,ThemeToggle,useAccessibility} from './accessibility';
import {ScrollReveal} from './motion';
import {whatsapp,site} from '@/lib/site';
const links=[['/','Início'],['/explorar/','Serviços'],['/consultas/','Consultas'],['/loja/','Loja']];
function Brand(){return <Link href="/" className="brand chama-brand" aria-label="Chama o Pai, início"><span className="brand-star">✦</span><span>chama o pai<small>TERREIRO VIRTUAL</small></span></Link>;}
function Header(){const path=usePathname();const [menu,setMenu]=useState(false);const [scrolled,setScrolled]=useState(false);const {count,open}=useCart();const {user}=useAuth();const {motionOff}=useAccessibility();const headerRef=useRef<HTMLElement>(null);
useEffect(()=>setMenu(false),[path]);
useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false)};document.addEventListener('keydown',f);return()=>document.removeEventListener('keydown',f)},[]);
useEffect(()=>{const f=()=>setScrolled(scrollY>12);f();addEventListener('scroll',f,{passive:true});return()=>removeEventListener('scroll',f)},[]);
useEffect(()=>{if(!menu)return;const h=headerRef.current;if(h)document.documentElement.style.setProperty('--mnav-top',`${Math.max(0,h.getBoundingClientRect().bottom)}px`);const prev=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=prev}},[menu]);
const isCurrent=(href:string)=>href==='/'?path==='/':path.startsWith(href);
const mobileLinks=[...links,['/passes/','Vídeo Passes'],['/consultores/','Especialistas'],['/terreiro-vivo/','Terreiro Vivo']];
const t=(i:number)=>motionOff?{duration:0}:{duration:.45,delay:.05+i*.04,ease:[.22,1,.36,1] as const};
return <><header ref={headerRef} className={`header${scrolled?' is-scrolled':''}${menu?' menu-open':''}`}><div className="nav-wrap"><Brand/><nav className="desktop-nav" aria-label="Navegação principal">{links.map(([href,label])=><Link key={href} href={href} aria-current={isCurrent(href)?'page':undefined}>{label}</Link>)}</nav><div className="nav-actions"><span className="nav-account"><AccountMenu/></span><ThemeToggle/><AccessibilityBar/><Link className="button gold nav-contact" href="/astral-15/">Astral 15 <ArrowUpRight size={16}/></Link><button className="icon-button bag" onClick={open} aria-label={`Abrir sacola com ${count} itens`}><ShoppingBag size={20}/>{count>0&&<span className="bag-count">{count}</span>}</button><button className="icon-button menu-toggle" aria-expanded={menu} aria-controls="mobile-nav" aria-label={menu?'Fechar menu':'Abrir menu'} onClick={()=>setMenu(!menu)}><span className="burger" aria-hidden="true"><i/><i/><i/></span></button></div></div>
<MemberBar/></header><AnimatePresence>{menu&&<motion.nav key="mnav" id="mobile-nav" className="mnav" aria-label="Menu móvel" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={motionOff?{duration:0}:{duration:.25}}>
<div className="mnav-glow" aria-hidden="true"/>
<ul>{mobileLinks.map(([href,label],i)=><motion.li key={href} initial={{opacity:0,x:-24}} animate={{opacity:1,x:0}} transition={t(i)}><Link href={href} aria-current={isCurrent(href)?'page':undefined} onClick={()=>setMenu(false)}><span className="mnav-num">{String(i+1).padStart(2,'0')}</span>{label}<ArrowUpRight size={18} aria-hidden="true"/></Link></motion.li>)}</ul>
<motion.div className="mnav-actions" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={t(mobileLinks.length)}><Link className="button gold full" href="/astral-15/" onClick={()=>setMenu(false)}>Astral 15 <ArrowUpRight size={16}/></Link>{user?<div className="mnav-account"><p className="mnav-account-title"><UserRound size={16} aria-hidden="true"/>{user.name}</p><div className="mnav-account-links">{accountLinks(user).map(({href,short,icon:Icon})=><Link key={href} href={href} aria-current={path.startsWith(href)?'page':undefined} onClick={()=>setMenu(false)}><Icon size={17} aria-hidden="true"/>{short}</Link>)}</div><button type="button" className="button outline full" onClick={logout}><LogOut size={17} aria-hidden="true"/>Sair da conta</button></div>:<Link className="button outline full" href="/login/" onClick={()=>setMenu(false)}><UserRound size={17}/>Entrar ou criar conta</Link>}</motion.div>
</motion.nav>}</AnimatePresence></>;}
function Footer(){return <footer><div className="container footer-grid"><div><Brand/><p>O terreiro chega até você.<br/>Com Vinny de Logun.</p><span className="footer-location">Terreiro Caboclo Estrela Dourada</span><PlayBadge className="footer-play"/></div><div><h3>Comece gratuitamente</h3>{[['/passes/','Vídeo Passes'],['/terreiro-vivo/','Terreiro Vivo'],['/biblioteca/','Biblioteca Espiritual'],['/signos/','Búzios para o Seu Signo']].map(([h,t])=><Link key={h} href={h}>{t}</Link>)}</div><div><h3>Aprofunde sua caminhada</h3><Link href="/astral-15/">Astral 15</Link><Link href="/consultores/">Especialistas</Link><Link href="/loja/">Loja</Link></div><div><h3>Nossa casa</h3><Link href="/terreiro/">Conheça o terreiro</Link><a href={whatsapp('Olá! Vim pelo Chama o Pai.')} target="_blank" rel="noopener noreferrer">Falar com a equipe</a><a href={`mailto:${site.email}`}>E-mail</a><Link href="/privacidade/">Privacidade</Link></div></div><div className="container footer-bottom"><span>© 2026 Chama o Pai</span><span>Acolher. Conectar. Cuidar.</span></div></footer>;}
export default function Shell({children}:{children:React.ReactNode}){return <AccessibilityProvider><AuthProvider><CartProvider><a href="#conteudo" className="skip">Pular para o conteúdo</a><Header/><main id="conteudo" tabIndex={-1}><ViewTransition default="page-swap">{children}</ViewTransition></main><Footer/><WhatsappFloat/><ScrollReveal/></CartProvider></AuthProvider></AccessibilityProvider>}
