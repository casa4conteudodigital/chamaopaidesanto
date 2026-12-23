'use client';
import {motion,useReducedMotion,useScroll,useTransform} from 'motion/react';
import {useEffect,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {useAccessibility} from './accessibility';

// Elementos que surgem suavemente ao entrar na tela, sem precisar marcar cada página.
const AUTO_REVEAL=['.section-heading','.module-list>a','.connection-options>a','.price-card','.modality-card','.consultant-card','.product-card','.reading-card','.free-card','.values-strip>span','.sign-grid>button','.terreiro-values>*','.community-feature','.ai-plans>*','.ai-topics','.shop-benefits>*','.profile-values>*','.next-step','.editorial-note','.community-home','.donation-copy','.donation-video','.donation-gallery-heading','.donation-photo','.booking-layout','.ai-layout','.cta .container','.prose>*','.footer-grid>div'].join(',');

export function Reveal({children,className='',delay=0}:{children:ReactNode;className?:string;delay?:number}){
  return <div className={`reveal ${className}`} style={delay?{'--reveal-delay':`${delay}s`} as React.CSSProperties:undefined}>{children}</div>;
}

export function PageTransition({children}:{children:ReactNode}){return <div className="page-enter">{children}</div>}

export function ScrollReveal(){
  const path=usePathname();
  useEffect(()=>{
    (window as Window&{__chamaReady?:boolean}).__chamaReady=true;
    const root=document.documentElement;
    if(!root.classList.contains('js-reveal')||!('IntersectionObserver' in window))return;
    const items=[...document.querySelectorAll<HTMLElement>(`.reveal,:is(main,footer) :is(${AUTO_REVEAL})`)].filter(el=>!el.closest('.chama-hero,.page-intro')&&!el.classList.contains('in'));
    const groups=new Map<Element|null,number>();
    const fold=innerHeight*.92;
    for(const el of items){
      // O que já está visível ao abrir a página não some e reaparece (evita "piscar").
      if(!el.classList.contains('reveal')&&el.getBoundingClientRect().top<fold){el.dataset.skipReveal='';continue;}
      if(!el.classList.contains('reveal')){
        el.classList.add('reveal');
        const n=groups.get(el.parentElement)??0;groups.set(el.parentElement,n+1);
        el.style.setProperty('--reveal-delay',`${(n%6)*.08}s`);
      }
    }
    const io=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}},{rootMargin:'0px 0px -8% 0px',threshold:.08});
    items.filter(el=>!('skipReveal' in el.dataset)).forEach(el=>io.observe(el));
    return()=>io.disconnect();
  },[path]);
  return null;
}

export function Aurora(){const {scrollY}=useScroll();const y=useTransform(scrollY,[0,800],[0,110]);const reduced=useReducedMotion();const {motionOff}=useAccessibility();return <motion.div className="parallax-aurora" aria-hidden="true" style={{y:reduced||motionOff?0:y}}><span/><span/></motion.div>}
