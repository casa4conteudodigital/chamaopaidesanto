'use client';
// Troca de senha dentro da conta (Minha conta → Segurança). Pede a senha atual e a nova duas vezes.
import {useState,type FormEvent} from 'react';
import {Lock,KeyRound,LoaderCircle,Check} from 'lucide-react';
import {Field,Eye2,PasswordRules} from './login';
import {missingRules,PASSWORD_MAX} from '@/lib/password';

export function PasswordChange(){
  const [open,setOpen]=useState(false),[current,setCurrent]=useState(''),[pw,setPw]=useState(''),[pw2,setPw2]=useState('');
  const [show,setShow]=useState([false,false,false]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
  const toggle=(i:number)=>setShow(s=>s.map((v,j)=>j===i?!v:v));
  function reset(){setCurrent('');setPw('');setPw2('');setShow([false,false,false]);setError('');}

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError('');
    const missing=missingRules(pw);
    if(missing.length){setError(`Sua nova senha precisa ter: ${missing.map(r=>r.label[0].toLowerCase()+r.label.slice(1)).join('; ')}.`);document.getElementById('pc-new')?.focus();return;}
    if(pw!==pw2){setError('A nova senha e a confirmação não são iguais.');document.getElementById('pc-confirm')?.focus();return;}
    if(pw===current){setError('A nova senha precisa ser diferente da senha atual.');document.getElementById('pc-new')?.focus();return;}
    setBusy(true);
    try{
      const r=await fetch('/api/auth/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'change_password',current,password:pw,confirm:pw2})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){setError(d.error||'Não foi possível trocar a senha.');if(d.code==='wrong_password')document.getElementById('pc-current')?.focus();return;}
      reset();setOpen(false);setDone(true);
    }catch{setError('Sem conexão. Confira a internet e tente novamente.');}
    finally{setBusy(false);}
  }

  return <div className="account-security">
    <div className="account-security-head">
      <span className="pw-dialog-icon small" aria-hidden="true"><KeyRound size={18}/></span>
      <div><h2>Senha e segurança</h2><p>Troque a senha quando quiser. Se esquecer, use “Esqueci minha senha” na tela de login.</p></div>
    </div>
    {done&&!open&&<p role="status" className="auth-ok account-security-done"><Check size={16} aria-hidden="true"/>Senha alterada. Use a nova senha no próximo acesso.</p>}
    {!open?<button type="button" className="button soft" onClick={()=>{setOpen(true);setDone(false);}}>Alterar senha</button>:
    <form className="auth-form" onSubmit={submit}>
      <Field label="Senha atual" icon={<Lock size={18} aria-hidden="true"/>}>
        <input id="pc-current" type={show[0]?'text':'password'} autoComplete="current-password" required maxLength={PASSWORD_MAX} value={current} onChange={e=>setCurrent(e.target.value)} autoFocus/>
        <Eye2 shown={show[0]} toggle={()=>toggle(0)} what="senha atual"/>
      </Field>
      <Field label="Nova senha" icon={<Lock size={18} aria-hidden="true"/>} hint={<PasswordRules value={pw} id="pc-rules"/>}>
        <input id="pc-new" type={show[1]?'text':'password'} autoComplete="new-password" required maxLength={PASSWORD_MAX} value={pw} onChange={e=>setPw(e.target.value)} aria-describedby="pc-rules"/>
        <Eye2 shown={show[1]} toggle={()=>toggle(1)} what="nova senha"/>
      </Field>
      <Field label="Confirme a nova senha" icon={<Lock size={18} aria-hidden="true"/>} hint={pw2?<small className={pw===pw2?'auth-ok':'auth-warn'}>{pw===pw2?'As senhas são iguais.':'As senhas ainda não são iguais.'}</small>:undefined}>
        <input id="pc-confirm" type={show[2]?'text':'password'} autoComplete="new-password" required maxLength={PASSWORD_MAX} value={pw2} onChange={e=>setPw2(e.target.value)}/>
        <Eye2 shown={show[2]} toggle={()=>toggle(2)} what="confirmação da nova senha"/>
      </Field>
      {error&&<p role="alert" className="auth-error">{error}</p>}
      <div className="button-row">
        <button className="button primary" disabled={busy}>{busy?<><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Salvando…</>:'Salvar nova senha'}</button>
        <button type="button" className="button soft" onClick={()=>{reset();setOpen(false);}} disabled={busy}>Cancelar</button>
      </div>
    </form>}
  </div>;
}
