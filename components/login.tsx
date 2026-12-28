'use client';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {AnimatePresence,motion,useReducedMotion} from 'motion/react';
import {Mail,Lock,Eye,EyeOff,UserRound,IdCard,Calendar,Users,MessageCircle,ShieldCheck,LoaderCircle,ArrowRight,ArrowLeft,Sparkles,Wallet,Radio,Inbox,HeartHandshake,Moon,MailCheck,RotateCw,Check,X,KeyRound} from 'lucide-react';
import {useAccessibility} from './accessibility';
import {passwordRules,missingRules,PASSWORD_MAX} from '@/lib/password';

const ease=[.22,1,.36,1] as const;
// Posições fixas das estrelas (evita diferença entre servidor e navegador).
const stars=[[8,14,0],[18,72,1.2],[27,35,2.4],[36,88,.6],[44,10,1.8],[55,60,3],[63,24,.9],[72,80,2.1],[81,42,1.5],[90,16,2.7],[94,68,.3],[12,48,3.3],[50,92,1],[68,6,2.2]];
type Role='cliente'|'consultor';
// Conteúdo do painel lateral conforme o perfil escolhido.
const asideFor={
  none:{title:<>O terreiro<br/><em>te espera.</em></>,text:'Entre para continuar sua caminhada com Pai Vinny e nossa comunidade.',items:[
    {icon:HeartHandshake,title:'Para quem busca orientação',text:'Consultas ao vivo, Astral 15 e sua carteira.'},
    {icon:Moon,title:'Para quem atende',text:'Painel de chamados e respostas do Astral 15.'},
    {icon:ShieldCheck,title:'Seus dados protegidos',text:'Acesso exclusivo para maiores de 18 anos.'}]},
  cliente:{title:<>O terreiro<br/><em>te espera.</em></>,text:'Sua conta reúne consultas, perguntas e créditos em um só lugar.',items:[
    {icon:MessageCircle,title:'Consultas ao vivo',text:'Chat, voz ou vídeo, pagando por minuto.'},
    {icon:Sparkles,title:'Astral 15',text:'Perguntas rápidas com resposta em até 24h.'},
    {icon:Wallet,title:'Carteira segura',text:'Créditos por Pix ou cartão, com extrato.'}]},
  consultor:{title:<>Seu espaço<br/><em>de atendimento.</em></>,text:'Acompanhe seus chamados e atenda quem procura o terreiro.',items:[
    {icon:Radio,title:'Painel ao vivo',text:'Fique online e receba chamados com aviso sonoro.'},
    {icon:Inbox,title:'Perguntas do Astral 15',text:'Responda no seu tempo, dentro do prazo.'},
    {icon:ShieldCheck,title:'Conta verificada',text:'Seu perfil é liberado pela equipe do terreiro.'}]},
} as const;
const roles:{id:Role;icon:typeof HeartHandshake;title:string;text:string;tags:string[]}[]=[
  {id:'cliente',icon:HeartHandshake,title:'Sou cliente',text:'Quero orientação: consultas, perguntas e minha carteira.',tags:['Consultas ao vivo','Astral 15','Carteira']},
  {id:'consultor',icon:Moon,title:'Sou consultor',text:'Atendo pelo Chama o Pai: chamados e respostas.',tags:['Painel ao vivo','Respostas','Histórico']},
];

export function Field({label,icon,children,hint}:{label:string;icon:ReactNode;children:ReactNode;hint?:ReactNode}){
  return <label className="auth-field"><span className="auth-label">{label}</span><span className="auth-input">{icon}{children}</span>{hint}</label>;
}

export function Eye2({shown,toggle,what}:{shown:boolean;toggle:()=>void;what:string}){
  return <button type="button" className="auth-eye" onClick={e=>{e.preventDefault();toggle();}} aria-label={shown?`Ocultar ${what}`:`Mostrar ${what}`} aria-pressed={shown} title={shown?'Ocultar':'Mostrar'}>{shown?<EyeOff size={18}/>:<Eye size={18}/>}</button>;
}

/** Lista de requisitos que vai ficando verde enquanto a pessoa digita. */
export function PasswordRules({value,id='pw-rules-hint'}:{value:string;id?:string}){
  return <ul id={id} className="pw-rules" aria-label="Requisitos da senha">{passwordRules.map(r=>{const ok=r.test(value);return <li key={r.id} className={ok?'ok':''}>{ok?<Check size={14} aria-hidden="true"/>:<X size={14} aria-hidden="true"/>}<span>{r.label}</span><span className="sr-only">{ok?' (cumprido)':' (falta)'}</span></li>;})}</ul>;
}

/** Pop-up com o que falta na senha (aparece ao tentar criar a conta sem cumprir os requisitos). */
function PasswordDialog({open,value,mismatch,onClose}:{open:boolean;value:string;mismatch:boolean;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;if(!d)return;if(open&&!d.open)d.showModal();if(!open&&d.open)d.close();},[open]);
  const missing=missingRules(value);
  return <dialog ref={ref} className="pw-dialog" aria-labelledby="pw-dialog-title" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="pw-dialog-body">
      <span className="pw-dialog-icon" aria-hidden="true"><KeyRound size={26}/></span>
      <h2 id="pw-dialog-title">{missing.length?'Sua senha precisa de mais segurança':'As senhas não são iguais'}</h2>
      {missing.length>0&&<><p>Para proteger sua conta, a senha precisa ter:</p>
        <ul className="pw-rules big">{passwordRules.map(r=>{const ok=r.test(value);return <li key={r.id} className={ok?'ok':''}>{ok?<Check size={16} aria-hidden="true"/>:<X size={16} aria-hidden="true"/>}<span>{r.label}</span><span className="sr-only">{ok?' (cumprido)':' (falta)'}</span></li>;})}</ul></>}
      {mismatch&&<p className="pw-mismatch"><X size={16} aria-hidden="true"/>{missing.length?'Além disso, a confirmação está diferente da senha.':'A senha e a confirmação precisam ser exatamente iguais. Use o olho ao lado de cada campo para conferir o que você digitou.'}</p>}
      <p className="pw-example">Dica: junte duas palavras de que você se lembre, um número e um símbolo. Não use a mesma senha de outros sites.</p>
      <button type="button" className="button primary full" onClick={onClose} autoFocus>Entendi, vou ajustar</button>
    </div>
  </dialog>;
}

export function LoginForm(){
  const [register,setRegister]=useState(false),[role,setRole]=useState<Role|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[birth,setBirth]=useState(''),[show,setShow]=useState(false),[show2,setShow2]=useState(false),[pw,setPw]=useState(''),[pw2,setPw2]=useState(''),[pwDialog,setPwDialog]=useState(false),[errorKey,setErrorKey]=useState(0);
  // Etapa do código: o e-mail precisa ser confirmado antes do primeiro acesso.
  // Esqueci a senha: etapa 'email' pede o e-mail; etapa 'code' recebe o código e a nova senha.
  const [forgot,setForgot]=useState<{step:'email'}|{step:'code';email:string}|null>(null),[forgotEmail,setForgotEmail]=useState('');
  const [pending,setPending]=useState<{email:string;notice?:string}|null>(null),[code,setCode]=useState(''),[cooldown,setCooldown]=useState(0),[info,setInfo]=useState('');
  useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return()=>clearTimeout(t);},[cooldown]);
  const reduced=useReducedMotion();const {motionOff}=useAccessibility();const off=!!(reduced||motionOff);
  const t=(d=0,duration=.6)=>({duration:off?0:duration,delay:off?0:d,ease});
  // Perfil já indicado pelo link (ex.: ?perfil=consultor ou vindo do painel) pula a escolha.
  useEffect(()=>{const q=new URLSearchParams(location.search);const p=q.get('perfil'),next=q.get('next')||'';if(p==='cliente'||p==='consultor')setRole(p);else if(next.startsWith('/painel'))setRole('consultor');},[]);
  const aside=asideFor[role??'none'];
  const age=birth?new Date().getFullYear()-Number(birth.slice(0,4))-(new Date().toISOString().slice(5,10)<birth.slice(5)?1:0):null;

  const fail=(e:unknown,fallback:string)=>{setError(e instanceof Error&&e.message?e.message:fallback);setErrorKey(k=>k+1);};
  async function call(body:object){
    const r=await fetch('/api/auth/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Não foi possível continuar.');return d;
  }
  function done(as:string|null=role){
    const next=new URLSearchParams(location.search).get('next');
    location.assign(next&&/^\/(?!\/)/.test(next)&&!next.includes('\\')?next:as==='consultor'?'/painel/':'/conta/');
  }
  function openForgot(){
    const typed=(document.querySelector('.auth-form input[name="email"]') as HTMLInputElement|null)?.value||'';
    setForgotEmail(typed);setForgot({step:'email'});setError('');setInfo('');setPw('');setPw2('');setShow(false);setShow2(false);setCode('');
  }
  function closeForgot(){setForgot(null);setError('');setInfo('');setPw('');setPw2('');setCode('');}
  async function sendReset(e?:FormEvent<HTMLFormElement>){
    e?.preventDefault();const email=forgot?.step==='code'?forgot.email:forgotEmail.trim();
    if(cooldown>0&&forgot?.step==='code')return;
    setBusy(true);setError('');setInfo('');
    try{
      await call({action:'forgot',email});
      setForgot({step:'code',email});setCooldown(60);
      setInfo(forgot?.step==='code'?'Enviamos um novo código. Confira também a caixa de spam.':'');
    }catch(e){fail(e,'Não foi possível enviar o código.');}
    finally{setBusy(false);}
  }
  async function saveReset(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(forgot?.step!=='code')return;
    if(missingRules(pw).length||pw!==pw2){setError('');setPwDialog(true);return;}
    setBusy(true);setError('');setInfo('');
    try{const d=await call({action:'reset',email:forgot.email,code,password:pw,confirm:pw2});done(d.user?.role??role);}
    catch(e){fail(e,'Não foi possível criar a nova senha.');setBusy(false);}
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    // Cadastro: confere os requisitos e a confirmação antes de enviar; o que faltar aparece num pop-up.
    if(register&&(missingRules(pw).length||pw!==pw2)){setError('');setPwDialog(true);return;}
    setBusy(true);setError('');setInfo('');const f=new FormData(e.currentTarget);
    try{
      const d=await call({...Object.fromEntries(f),role,consent:f.get('consent')==='on',action:register?'register':'login'});
      if(d.pending){setPending({email:d.email,notice:d.notice});setCode('');setCooldown(60);return;}
      done();
    }catch(e){fail(e,'Erro ao entrar.');}
    finally{setBusy(false);}
  }
  async function confirm(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!pending)return;setBusy(true);setError('');setInfo('');
    try{await call({action:'verify',email:pending.email,code});done();}
    catch(e){fail(e,'Código inválido.');setBusy(false);}
  }
  async function resend(){
    if(!pending||cooldown>0)return;setError('');setInfo('');
    try{await call({action:'resend',email:pending.email});setCooldown(60);setInfo('Enviamos um novo código. Confira também a caixa de spam.');}
    catch(e){fail(e,'Não foi possível reenviar.');}
  }
  const collapse={initial:{opacity:0,height:0},animate:{opacity:1,height:'auto'},exit:{opacity:0,height:0},transition:t(0,.4)};

  const slide={initial:off?false as const:{opacity:0,x:24},animate:{opacity:1,x:0},exit:off?{opacity:0}:{opacity:0,x:-24},transition:t(0,.35)};

  return <section className={`auth-scene${role?` as-${role}`:''}`}>
    <div className="auth-sky" aria-hidden="true">
      <span className="auth-glow"/><span className="auth-glow"/>
      {stars.map(([x,y,d],i)=><i key={i} style={{left:`${x}%`,top:`${y}%`,animationDelay:`${d}s`}}/>)}
    </div>
    <div className="container auth-layout">
      <motion.aside className="auth-aside" initial={off?false:{opacity:0,x:-30}} animate={{opacity:1,x:0}} transition={t(0,.8)}>
        <div className="auth-emblem" aria-hidden="true">
          <span className="ring ring-1"><b/></span><span className="ring ring-2"><b/><b/></span><span className="ring ring-3"><b/></span>
          <span className="auth-flame">{role==='consultor'?<Moon size={28}/>:<Sparkles size={30}/>}</span>
        </div>
        <p className="eyebrow">{role==='consultor'?'ÁREA DO CONSULTOR':role==='cliente'?'ÁREA DO CLIENTE':'TERREIRO VIRTUAL'}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={role??'none'} className="auth-aside-copy" initial={off?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-10}} transition={t(0,.3)}>
            <h2>{aside.title}</h2>
            <p className="auth-aside-text">{aside.text}</p>
            <ul className="auth-benefits">
              {aside.items.map(({icon:Icon,title,text},i)=><motion.li key={title} initial={off?false:{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={t(.15+i*.08)}>
                <span><Icon size={18} aria-hidden="true"/></span><div><strong>{title}</strong><small>{text}</small></div>
              </motion.li>)}
            </ul>
          </motion.div>
        </AnimatePresence>
      </motion.aside>

      <motion.div className="auth-card" initial={off?false:{opacity:0,y:30,scale:.98}} animate={{opacity:1,y:0,scale:1}} transition={t(.1,.8)}>
        <AnimatePresence mode="wait" initial={false}>
          {!role ? <motion.div key="choose" {...slide}>
            <p className="eyebrow">SUA CONTA NO TERREIRO</p>
            <h1>Como você quer <em>entrar?</em></h1>
            <p className="auth-intro">Escolha seu perfil. Cada um tem a sua área no site.</p>
            <div className="role-cards" role="list">
              {roles.map(({id,icon:Icon,title,text,tags},i)=><motion.button key={id} type="button" role="listitem" className={`role-card ${id}`} onClick={()=>{setRole(id);setError('')}}
                initial={off?false:{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={t(.15+i*.08)}>
                <span className="role-icon" aria-hidden="true"><Icon size={24}/></span>
                <span className="role-copy"><strong>{title}</strong><span>{text}</span><span className="role-tags">{tags.map(x=><small key={x}>{x}</small>)}</span></span>
                <ArrowRight className="role-arrow" size={20} aria-hidden="true"/>
              </motion.button>)}
            </div>
            <p className="auth-foot-note"><ShieldCheck size={15} aria-hidden="true"/>Primeira vez? Você cria sua conta no próximo passo. Exclusivo para maiores de 18 anos.</p>
            <p className="auth-back"><Link href="/">← Voltar ao site</Link></p>
          </motion.div> : pending ? <motion.div key="code" {...slide} className="auth-code-step">
            <span className="auth-code-icon" aria-hidden="true"><MailCheck size={30}/></span>
            <p className="eyebrow">CONFIRME SEU E-MAIL</p>
            <h1>Falta só <em>um passo</em></h1>
            <p className="auth-intro">{pending.notice||'Enviamos um código de 6 dígitos para'} <strong>{pending.email}</strong>. Digite-o abaixo para ativar sua conta.</p>
            <form onSubmit={confirm} className="auth-form">
              <label className="auth-field"><span className="auth-label">Código de confirmação</span>
                <input className="auth-code-input" name="code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,10))}
                  inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required autoFocus placeholder="000000" aria-describedby="code-help"/>
              </label>
              <small id="code-help" className="auth-code-help">O código vale por 1 hora. Não chegou? Confira a caixa de spam ou promoções.</small>
              <AnimatePresence>
                {error&&<motion.p key={errorKey} role="alert" className="auth-error" initial={{opacity:0,x:0}} animate={off?{opacity:1}:{opacity:1,x:[0,-8,8,-5,5,0]}} exit={{opacity:0}} transition={t(0,.45)}>{error}</motion.p>}
              </AnimatePresence>
              {info&&<p role="status" className="auth-info">{info}</p>}
              <button className="button primary full auth-submit" disabled={busy||code.length<6}>
                {busy?<><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Confirmando…</>:<>Confirmar e entrar<ArrowRight size={18} aria-hidden="true"/></>}
              </button>
            </form>
            <div className="auth-code-actions">
              <button type="button" className="auth-link-button" onClick={resend} disabled={cooldown>0}><RotateCw size={15} aria-hidden="true"/>{cooldown>0?`Reenviar código em ${cooldown}s`:'Reenviar código'}</button>
              <button type="button" className="auth-link-button" onClick={()=>{setPending(null);setError('');setInfo('');}}><ArrowLeft size={15} aria-hidden="true"/>Usar outro e-mail</button>
            </div>
          </motion.div> : forgot ? <motion.div key={`forgot-${forgot.step}`} {...slide} className="auth-code-step">
            <span className="auth-code-icon" aria-hidden="true"><KeyRound size={30}/></span>
            <p className="eyebrow">RECUPERAR ACESSO</p>
            {forgot.step==='email'?<>
              <h1>Esqueceu a <em>senha?</em></h1>
              <p className="auth-intro">Digite o e-mail da sua conta. Vamos enviar um código de 6 dígitos para você criar uma nova senha.</p>
              <form onSubmit={sendReset} className="auth-form">
                <Field label="E-mail da conta" icon={<Mail size={18} aria-hidden="true"/>}><input name="forgot-email" type="email" autoComplete="email" required maxLength={254} placeholder="voce@email.com" value={forgotEmail} onChange={e=>setForgotEmail(e.target.value)} autoFocus/></Field>
                <AnimatePresence>
                {error&&<motion.p key={errorKey} role="alert" className="auth-error" initial={{opacity:0,x:0}} animate={off?{opacity:1}:{opacity:1,x:[0,-8,8,-5,5,0]}} exit={{opacity:0}} transition={t(0,.45)}>{error}</motion.p>}
              </AnimatePresence>
                <button className="button primary full auth-submit" disabled={busy}>
                  {busy?<><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Enviando…</>:<>Enviar código<ArrowRight size={18} aria-hidden="true"/></>}
                </button>
              </form>
            </>:<>
              <h1>Crie sua <em>nova senha</em></h1>
              <p className="auth-intro">Se existir uma conta com <strong>{forgot.email}</strong>, enviamos um código de 6 dígitos para esse e-mail. Digite o código e escolha a nova senha.</p>
              <form onSubmit={saveReset} className="auth-form">
                <label className="auth-field"><span className="auth-label">Código recebido por e-mail</span>
                  <input className="auth-code-input" name="code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,10))}
                    inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required autoFocus placeholder="000000" aria-describedby="reset-code-help"/>
                </label>
                <small id="reset-code-help" className="auth-code-help">O código vale por 1 hora. Não chegou? Confira a caixa de spam ou promoções.</small>
                <Field label="Nova senha" icon={<Lock size={18} aria-hidden="true"/>} hint={<PasswordRules value={pw} id="reset-rules-hint"/>}>
                  <input id="auth-password" name="password" type={show?'text':'password'} autoComplete="new-password" required maxLength={PASSWORD_MAX} value={pw} onChange={e=>setPw(e.target.value)} aria-describedby="reset-rules-hint"/>
                  <Eye2 shown={show} toggle={()=>setShow(!show)} what="nova senha"/>
                </Field>
                <Field label="Confirme a nova senha" icon={<Lock size={18} aria-hidden="true"/>} hint={pw2?<small className={pw===pw2?'auth-ok':'auth-warn'}>{pw===pw2?'As senhas são iguais.':'As senhas ainda não são iguais.'}</small>:undefined}>
                  <input id="auth-confirm" name="confirm" type={show2?'text':'password'} autoComplete="new-password" required maxLength={PASSWORD_MAX} value={pw2} onChange={e=>setPw2(e.target.value)}/>
                  <Eye2 shown={show2} toggle={()=>setShow2(!show2)} what="confirmação da nova senha"/>
                </Field>
                <AnimatePresence>
                {error&&<motion.p key={errorKey} role="alert" className="auth-error" initial={{opacity:0,x:0}} animate={off?{opacity:1}:{opacity:1,x:[0,-8,8,-5,5,0]}} exit={{opacity:0}} transition={t(0,.45)}>{error}</motion.p>}
              </AnimatePresence>
                {info&&<p role="status" className="auth-info">{info}</p>}
                <button className="button primary full auth-submit" disabled={busy||code.length<6}>
                  {busy?<><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Salvando…</>:<>Salvar nova senha e entrar<ArrowRight size={18} aria-hidden="true"/></>}
                </button>
                <PasswordDialog open={pwDialog} value={pw} mismatch={!!pw2&&pw!==pw2||!pw2} onClose={()=>{setPwDialog(false);document.getElementById(missingRules(pw).length?'auth-password':'auth-confirm')?.focus();}}/>
              </form>
              <div className="auth-code-actions">
                <button type="button" className="auth-link-button" onClick={()=>sendReset()} disabled={cooldown>0||busy}><RotateCw size={15} aria-hidden="true"/>{cooldown>0?`Reenviar código em ${cooldown}s`:'Reenviar código'}</button>
                <button type="button" className="auth-link-button" onClick={()=>{setForgot({step:'email'});setForgotEmail(forgot.email);setError('');setInfo('');}}><ArrowLeft size={15} aria-hidden="true"/>Usar outro e-mail</button>
              </div>
            </>}
            <p className="auth-back"><button type="button" className="auth-link-button" onClick={closeForgot}><ArrowLeft size={15} aria-hidden="true"/>Voltar para o login</button></p>
          </motion.div> : <motion.div key={`form-${role}`} {...slide}>
            <div className={`auth-as ${role}`}>
              <span className="role-icon small" aria-hidden="true">{role==='consultor'?<Moon size={16}/>:<HeartHandshake size={16}/>}</span>
              <span>{register?'Criando conta de':'Entrando como'} <strong>{role}</strong></span>
              <button type="button" className="auth-as-change" onClick={()=>{setRole(null);setError('')}}><ArrowLeft size={14} aria-hidden="true"/>Trocar perfil</button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1 key={register?'r':'l'} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-10}} transition={t(0,.3)}>
                {register?<>Crie sua <em>conta</em></>:<>Boas-<em>vindas</em></>}
              </motion.h1>
            </AnimatePresence>
            <p className="auth-intro">{role==='consultor'?'Acesse seu painel de atendimento e as perguntas dos seus clientes.':'Entre para conversar com consultores e acompanhar seus pedidos.'}</p>

            <form onSubmit={submit} className="auth-form">
              <AnimatePresence initial={false}>
                {register&&<motion.div key="register-top" className="auth-group" {...collapse}>
                  <Field label="Nome completo" icon={<UserRound size={18} aria-hidden="true"/>}><input name="name" autoComplete="name" required minLength={3} maxLength={120}/></Field>
                  <Field label="CPF" icon={<IdCard size={18} aria-hidden="true"/>}><input name="cpf" inputMode="numeric" required maxLength={14} placeholder="000.000.000-00"/></Field>
                  <Field label="Data de nascimento" icon={<Calendar size={18} aria-hidden="true"/>} hint={<small role="status" className={age!==null&&age<18?'auth-warn':''}>{age!==null?`Idade: ${age} anos${age<18?' — é necessário ter 18 anos ou mais.':''}`:'Sua idade será calculada pela data de nascimento.'}</small>}>
                    <input name="birth" type="date" autoComplete="bday" value={birth} onChange={e=>setBirth(e.target.value)} required/>
                  </Field>
                  <Field label="Gênero" icon={<Users size={18} aria-hidden="true"/>}><select name="gender" defaultValue="" required><option value="" disabled>Selecione</option>{['Masculino','Feminino','Outro','Prefiro não informar'].map(g=><option key={g}>{g}</option>)}</select></Field>
                </motion.div>}
              </AnimatePresence>

              <Field label="E-mail" icon={<Mail size={18} aria-hidden="true"/>}><input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="voce@email.com"/></Field>
              <Field label="Senha" icon={<Lock size={18} aria-hidden="true"/>} hint={register?<PasswordRules value={pw}/>:undefined}>
                <input id="auth-password" name="password" type={show?'text':'password'} autoComplete={register?'new-password':'current-password'} required maxLength={PASSWORD_MAX} value={pw} onChange={e=>setPw(e.target.value)} aria-describedby={register?'pw-rules-hint':undefined}/>
                <Eye2 shown={show} toggle={()=>setShow(!show)} what="senha"/>
              </Field>
              {!register&&<p className="auth-forgot"><button type="button" className="auth-link-button" onClick={openForgot}>Esqueci minha senha</button></p>}

              <AnimatePresence initial={false}>
                {register&&<motion.div key="register-bottom" className="auth-group" {...collapse}>
                  <Field label="Confirme a senha" icon={<Lock size={18} aria-hidden="true"/>} hint={pw2?<small className={pw===pw2?'auth-ok':'auth-warn'}>{pw===pw2?'As senhas são iguais.':'As senhas ainda não são iguais.'}</small>:undefined}>
                    <input id="auth-confirm" name="confirm" type={show2?'text':'password'} autoComplete="new-password" required maxLength={PASSWORD_MAX} value={pw2} onChange={e=>setPw2(e.target.value)}/>
                    <Eye2 shown={show2} toggle={()=>setShow2(!show2)} what="confirmação da senha"/>
                  </Field>
                  <label className="auth-check"><input type="checkbox" name="consent" required/><span>Confirmo que tenho 18 anos ou mais e li a <Link href="/privacidade/" target="_blank">Política de Privacidade</Link>.</span></label>
                  {role==='consultor'&&<p className="auth-note">O cadastro não publica um perfil nem libera atendimentos automaticamente. A equipe vincula sua conta ao seu perfil depois de conhecer seu trabalho.</p>}
                </motion.div>}
              </AnimatePresence>

              <AnimatePresence>
                {error&&<motion.p key={errorKey} role="alert" className="auth-error" initial={{opacity:0,x:0}} animate={off?{opacity:1}:{opacity:1,x:[0,-8,8,-5,5,0]}} exit={{opacity:0}} transition={t(0,.45)}>{error}</motion.p>}
              </AnimatePresence>

              <button className="button primary full auth-submit" disabled={busy||(register&&age!==null&&age<18)}>
                {busy?<><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Aguarde…</>:<>{register?`Criar conta de ${role}`:'Entrar'}<ArrowRight size={18} aria-hidden="true"/></>}
              </button>
              <PasswordDialog open={pwDialog} value={pw} mismatch={!!pw2&&pw!==pw2||!pw2} onClose={()=>{setPwDialog(false);document.getElementById(missingRules(pw).length?'auth-password':'auth-confirm')?.focus();}}/>
            </form>

            <div className="auth-divider"><span>{register?'Já faz parte?':'Primeira vez aqui?'}</span></div>
            <button type="button" className="button soft full auth-switch" onClick={()=>{setRegister(!register);setError('')}}>{register?'Já tenho conta — entrar':`Criar conta de ${role}`}</button>
            <p className="auth-back"><Link href="/">← Voltar ao site</Link></p>
          </motion.div>}
        </AnimatePresence>
      </motion.div>
    </div>
  </section>;
}
