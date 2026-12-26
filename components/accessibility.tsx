"use client";
import {createContext,useContext,useEffect,useState,useRef,type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {Sun,Moon,Contrast,Accessibility,RotateCcw,X,Type,Link2,BookOpen,MousePointer2,Rows3,Sparkles,Minus,Plus,Keyboard} from 'lucide-react';
import {PREFS_KEY,BASE_FONT} from './prefs-script';

type Preferences={theme:'light'|'dark';font:number;contrast:boolean;reduce:boolean;spacing:boolean;links:boolean;readable:boolean;ruler:boolean;cursor:boolean};
type Toggle='contrast'|'reduce'|'spacing'|'links'|'readable'|'ruler'|'cursor';
const initial:Preferences={theme:'light',font:100,contrast:false,reduce:false,spacing:false,links:false,readable:false,ruler:false,cursor:false};
const Context=createContext({preferences:initial,update:(_p:Partial<Preferences>)=>{},reset:()=>{},motionOff:false,toggleTheme:(_origin?:HTMLElement|null)=>{}});
export const useAccessibility=()=>useContext(Context);

function applyToDocument(p:Preferences,systemReduced:boolean){
  const h=document.documentElement;
  h.dataset.theme=p.theme;h.dataset.contrast=String(p.contrast);h.dataset.motion=p.reduce||systemReduced?'reduced':'full';
  h.dataset.spacing=String(p.spacing);h.dataset.links=String(p.links);h.dataset.readable=String(p.readable);h.dataset.cursor=String(p.cursor);
  h.style.fontSize=p.font===100?'':`${p.font*BASE_FONT/100}%`;
}

export function AccessibilityProvider({children}:{children:ReactNode}){
  const [preferences,setPreferences]=useState(initial);const [ready,setReady]=useState(false);const [systemReduced,setSystemReduced]=useState(false);
  useEffect(()=>{
    let p={...initial,theme:document.documentElement.dataset.theme==='dark'?'dark' as const:'light' as const};
    try{const s=JSON.parse(localStorage.getItem(PREFS_KEY)||'null');if(s&&typeof s==='object'){const b=(k:Toggle)=>s[k]===true;p={theme:s.theme==='dark'?'dark':s.theme==='light'?'light':p.theme,font:typeof s.font==='number'&&Number.isFinite(s.font)?Math.max(100,Math.min(150,s.font)):100,contrast:b('contrast'),reduce:b('reduce'),spacing:b('spacing'),links:b('links'),readable:b('readable'),ruler:b('ruler'),cursor:b('cursor')};}}catch{}
    setPreferences(p);setReady(true);
    const media=matchMedia('(prefers-reduced-motion: reduce)');const apply=()=>setSystemReduced(media.matches);apply();media.addEventListener('change',apply);return()=>media.removeEventListener('change',apply);
  },[]);
  useEffect(()=>{if(!ready)return;applyToDocument(preferences,systemReduced);try{localStorage.setItem(PREFS_KEY,JSON.stringify(preferences))}catch{}},[preferences,ready,systemReduced]);
  const update=(patch:Partial<Preferences>)=>setPreferences(p=>({...p,...patch}));const reset=()=>setPreferences(p=>({...initial,theme:p.theme}));
  const motionOff=preferences.reduce||systemReduced;

  // Troca de tema com uma onda circular que parte do botão (View Transitions, quando o navegador suporta).
  function toggleTheme(origin?:HTMLElement|null){
    const next:Preferences={...preferences,theme:preferences.theme==='light'?'dark':'light'};
    const doc=document as Document&{startViewTransition?:(cb:()=>void)=>{finished:Promise<void>}};
    if(!doc.startViewTransition||motionOff){setPreferences(next);return;}
    const r=origin?.getBoundingClientRect();const h=document.documentElement;
    h.style.setProperty('--vt-x',r?`${r.left+r.width/2}px`:'50%');h.style.setProperty('--vt-y',r?`${r.top+r.height/2}px`:'0px');
    // A classe limita a "onda" à troca de tema (as navegações entre páginas usam outra transição).
    h.classList.add('theme-wave');
    doc.startViewTransition(()=>{flushSync(()=>setPreferences(next));applyToDocument(next,systemReduced);}).finished.finally(()=>h.classList.remove('theme-wave'));
  }

  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat)return;const code=e.code;if(!['Equal','Minus','Digit0','KeyT','KeyC','KeyM'].includes(code))return;e.preventDefault();setPreferences(p=>code==='Equal'?{...p,font:Math.min(150,p.font+10)}:code==='Minus'?{...p,font:Math.max(100,p.font-10)}:code==='KeyT'?{...p,theme:p.theme==='light'?'dark':'light'}:code==='KeyC'?{...p,contrast:!p.contrast}:code==='KeyM'?{...p,reduce:!p.reduce}:{...initial,theme:p.theme});};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[]);
  return <Context.Provider value={{preferences,update,reset,motionOff,toggleTheme}}>{children}{preferences.ruler&&<ReadingRuler/>}</Context.Provider>;
}

function ReadingRuler(){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{const move=(e:PointerEvent)=>{if(ref.current)ref.current.style.transform=`translateY(${e.clientY-36}px)`;};window.addEventListener('pointermove',move,{passive:true});return()=>window.removeEventListener('pointermove',move)},[]);
  return <div ref={ref} className="a11y-ruler" aria-hidden="true"/>;
}

export function ThemeToggle(){
  const {preferences,toggleTheme}=useAccessibility();const dark=preferences.theme==='dark';const ref=useRef<HTMLButtonElement>(null);
  return <button ref={ref} type="button" className={`theme-toggle${dark?' is-dark':''}`} onClick={()=>toggleTheme(ref.current)} aria-label={dark?'Mudar para o tema claro':'Mudar para o tema roxo'} title={dark?'Tema claro':'Tema roxo'} aria-keyshortcuts="Alt+Shift+T">
    <span className="theme-icons" aria-hidden="true"><Sun size={19}/><Moon size={19}/></span>
  </button>;
}

const readingOptions:{key:Toggle;icon:typeof Type;title:string;text:string}[]=[
  {key:'spacing',icon:Rows3,title:'Espaçamento ampliado',text:'Mais espaço entre linhas, letras e palavras.'},
  {key:'readable',icon:Type,title:'Fonte de leitura',text:'Troca as letras decorativas por uma fonte simples.'},
  {key:'links',icon:Link2,title:'Destacar links',text:'Sublinha e realça tudo o que é clicável.'},
  {key:'ruler',icon:BookOpen,title:'Guia de leitura',text:'Uma faixa acompanha o ponteiro e escurece o resto.'},
  {key:'cursor',icon:MousePointer2,title:'Cursor grande',text:'Ponteiro do mouse maior e mais visível.'},
];

function Switch({on,onChange,label,shortcut}:{on:boolean;onChange:()=>void;label:string;shortcut?:string}){
  return <button type="button" role="switch" aria-checked={on} aria-label={label} aria-keyshortcuts={shortcut} className="a11y-switch" onClick={onChange}><span/></button>;
}

export function AccessibilityBar(){
  const {preferences:p,update,reset,motionOff,toggleTheme}=useAccessibility();const dialog=useRef<HTMLDialogElement>(null);const trigger=useRef<HTMLButtonElement>(null);const [opened,setOpened]=useState(false);
  const active=[p.font!==100,p.contrast,p.reduce,p.spacing,p.links,p.readable,p.ruler,p.cursor].filter(Boolean).length;
  function close(){dialog.current?.close()}
  return <>
    <button ref={trigger} className="a11y-trigger" aria-haspopup="dialog" aria-expanded={opened} aria-controls="accessibility-dialog" onClick={()=>{dialog.current?.showModal();setOpened(true)}} title="Acessibilidade">
      <Accessibility size={20} aria-hidden="true"/><span className="a11y-trigger-label">Acessibilidade</span>
      {active>0&&<span className="a11y-badge" aria-label={`${active} ajustes ativos`}>{active}</span>}
    </button>
    <dialog ref={dialog} id="accessibility-dialog" className="a11y-panel" aria-labelledby="accessibility-title" aria-describedby="accessibility-description" onClose={()=>{setOpened(false);trigger.current?.focus()}} onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}}}>
      <header className="a11y-head">
        <span className="a11y-head-icon" aria-hidden="true"><Accessibility size={24}/></span>
        <div><span className="eyebrow">DO SEU JEITO</span><h2 id="accessibility-title">Acessibilidade</h2></div>
        <button className="icon-button a11y-close" onClick={close} aria-label="Fechar acessibilidade" autoFocus><X size={22}/></button>
      </header>
      <p id="accessibility-description" className="a11y-desc">Ajuste a leitura, as cores e o movimento. Tudo fica salvo neste navegador.</p>

      <section className="a11y-section" aria-labelledby="a11y-text">
        <h3 id="a11y-text">Tamanho do texto</h3>
        <div className="a11y-font">
          <span className="a11y-preview" aria-hidden="true" style={{fontSize:`${1.2*p.font/100}rem`}}>Aa</span>
          <button type="button" className="a11y-step" onClick={()=>update({font:Math.max(100,p.font-10)})} disabled={p.font===100} aria-label="Diminuir fonte" aria-keyshortcuts="Alt+Shift+-"><Minus size={18}/></button>
          <input type="range" min={100} max={150} step={10} value={p.font} onChange={e=>update({font:Number(e.target.value)})} aria-label="Tamanho da fonte" aria-valuetext={`${p.font}%`} style={{'--fill':`${(p.font-100)*2}%`} as React.CSSProperties}/>
          <button type="button" className="a11y-step" onClick={()=>update({font:Math.min(150,p.font+10)})} disabled={p.font===150} aria-label="Aumentar fonte" aria-keyshortcuts="Alt+Shift+="><Plus size={18}/></button>
          <output aria-live="polite">{p.font}%</output>
        </div>
      </section>

      <section className="a11y-section" aria-labelledby="a11y-colors">
        <h3 id="a11y-colors">Cores</h3>
        <div className="a11y-themes" role="group" aria-label="Tema">
          <button type="button" aria-pressed={p.theme==='light'} onClick={e=>p.theme!=='light'&&toggleTheme(e.currentTarget)}><span className="a11y-swatch light" aria-hidden="true"><Sun size={18}/></span><strong>Tema claro</strong><small>Branco, roxo e amarelo</small></button>
          <button type="button" aria-pressed={p.theme==='dark'} onClick={e=>p.theme!=='dark'&&toggleTheme(e.currentTarget)}><span className="a11y-swatch dark" aria-hidden="true"><Moon size={18}/></span><strong>Tema roxo</strong><small>Fundo roxo e letras claras</small></button>
        </div>
        <div className="a11y-row"><span className="a11y-row-icon" aria-hidden="true"><Contrast size={18}/></span><div><strong>Mais contraste</strong><small>Realça textos e contornos, mantendo o roxo.</small></div><Switch on={p.contrast} onChange={()=>update({contrast:!p.contrast})} label="Mais contraste" shortcut="Alt+Shift+C"/></div>
      </section>

      <section className="a11y-section" aria-labelledby="a11y-reading">
        <h3 id="a11y-reading">Leitura</h3>
        {readingOptions.map(({key,icon:Icon,title,text})=><div className="a11y-row" key={key}><span className="a11y-row-icon" aria-hidden="true"><Icon size={18}/></span><div><strong>{title}</strong><small>{text}</small></div><Switch on={p[key]} onChange={()=>update({[key]:!p[key]})} label={title}/></div>)}
      </section>

      <section className="a11y-section" aria-labelledby="a11y-motion">
        <h3 id="a11y-motion">Movimento</h3>
        <div className="a11y-row"><span className="a11y-row-icon" aria-hidden="true"><Sparkles size={18}/></span><div><strong>Reduzir animações</strong><small>{motionOff&&!p.reduce?'Seu sistema já pede movimento reduzido; respeitamos isso.':'Pausa o parallax, os carrosséis automáticos e as animações.'}</small></div><Switch on={p.reduce} onChange={()=>update({reduce:!p.reduce})} label="Reduzir animações" shortcut="Alt+Shift+M"/></div>
      </section>

      <details className="a11y-shortcuts"><summary><Keyboard size={17} aria-hidden="true"/>Atalhos de teclado</summary>
        <dl><div><dt>Alt + Shift + =</dt><dd>Aumentar fonte</dd></div><div><dt>Alt + Shift + −</dt><dd>Diminuir fonte</dd></div><div><dt>Alt + Shift + T</dt><dd>Alternar tema</dd></div><div><dt>Alt + Shift + C</dt><dd>Contraste</dd></div><div><dt>Alt + Shift + M</dt><dd>Movimento</dd></div><div><dt>Alt + Shift + 0</dt><dd>Restaurar</dd></div></dl>
        <p>Tab navega entre os controles e Esc fecha esta janela. Alguns atalhos podem ser reservados pelo navegador.</p>
      </details>

      <footer className="a11y-foot"><button className="button soft" onClick={reset} disabled={active===0} aria-keyshortcuts="Alt+Shift+0"><RotateCcw size={16}/>Restaurar</button><button className="button primary" onClick={close}>Concluir</button></footer>
    </dialog>
  </>;
}
