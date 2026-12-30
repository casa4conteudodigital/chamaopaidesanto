import {NextResponse} from 'next/server';
import {encrypt,cpfHash,validCpf,ageOf,currentUser,checkOrigin,throttle,secret} from '@/lib/auth-server';
import {authClient,adminClient,AuthUnavailable} from '@/lib/supabase';
import {missingRules,PASSWORD_MAX} from '@/lib/password';
import {isAdmin} from '@/lib/profiles';
import {readJson} from '@/lib/api';
export const runtime='nodejs';export const dynamic='force-dynamic';

const ok=(body:object)=>NextResponse.json(body,{headers:{'Cache-Control':'no-store'}});
class Fail extends Error{constructor(message:string,public status=400,public code?:string){super(message);}}
const GENDERS=['Masculino','Feminino','Outro','Prefiro não informar'];
// Mensagens de duplicidade: cada e-mail e cada CPF só podem ter UMA conta (cliente ou consultor).
const EMAIL_TAKEN='Este e-mail já tem uma conta no Chama o Pai. Use "Entrar" ou, se esqueceu a senha, clique em "Esqueci minha senha".';
const CPF_TAKEN='Este CPF já está cadastrado em outra conta. Cada CPF pode ter só uma conta: entre com o e-mail dela ou fale com a equipe.';
// Uma conta não confirmada segura o CPF por este tempo; depois disso, outro cadastro pode usá-lo.
const UNCONFIRMED_HOLD_MS=24*3600*1000;

export async function GET(){
  // admin: a pessoa está na lista ADMIN_EMAILS e pode aprovar perfis de consultores.
  try{const user=await currentUser();return ok({user:user&&{...user,admin:isAdmin(user)}});}catch{return ok({user:null});}
}

export async function POST(req:Request){
  try{
    checkOrigin(req);
    const b=await readJson(req).catch(()=>{throw new Fail('Dados muito extensos.',413);});
    const supabase=await authClient();

    if(b.action==='logout'){await supabase.auth.signOut({scope:'local'});return ok({ok:true});}

    // Troca de senha de quem já está logado: confere a senha atual antes de trocar.
    if(b.action==='change_password'){
      const user=await currentUser();
      if(!user)throw new Fail('Entre na sua conta para trocar a senha.',401);
      throttle('change:'+user.id,6);
      const current=String(b.current||''),password=String(b.password||'');
      if(!current||current.length>PASSWORD_MAX)throw new Fail('Digite a sua senha atual.',400,'wrong_password');
      checkNewPassword(password,b.confirm);
      if(current===password)throw new Fail('A nova senha precisa ser diferente da senha atual.',400,'same_password');
      const {error:wrong}=await supabase.auth.signInWithPassword({email:user.email,password:current});
      if(wrong)throw new Fail('A senha atual está incorreta. Se não lembra dela, saia da conta e use "Esqueci minha senha".',400,'wrong_password');
      const {error}=await supabase.auth.updateUser({password});
      if(error)throw updateError(error.code,error.message);
      return ok({ok:true});
    }

    const email=String(b.email||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Fail('Confira o e-mail informado.');
    throttle('email:'+email);
    // Limite geral só para o que envia e-mail (protege a cota do SMTP). Login e código não têm limite geral:
    // assim ninguém consegue travar a entrada de todos os clientes enchendo o site de tentativas.
    if(['forgot','resend','register'].includes(String(b.action)))throttle('mail-global',300);

    // Confirmação do código enviado por e-mail.
    if(b.action==='verify'){
      const token=String(b.code||'').replace(/\D/g,'');
      if(token.length<6||token.length>10)throw new Fail('Digite o código de 6 dígitos que enviamos para o seu e-mail.');
      let r=await supabase.auth.verifyOtp({email,token,type:'email'});
      if(r.error)r=await supabase.auth.verifyOtp({email,token,type:'signup'});
      if(r.error)throw new Fail('Código inválido ou expirado. Confira o e-mail ou peça um novo código.');
      const user=await currentUser();
      if(!user){await supabase.auth.signOut({scope:'local'});throw new Fail('Não encontramos o cadastro desta conta. Fale com a equipe.');}
      return ok({user});
    }

    // Esqueci a senha, passo 1: envia um código de 6 dígitos para o e-mail.
    if(b.action==='forgot'){
      throttle('forgot:'+email,4);
      const {error}=await supabase.auth.resetPasswordForEmail(email);
      if(error&&/rate limit|too many|seconds/i.test(error.message))throw new Fail('Aguarde um minuto antes de pedir um novo código.',429);
      if(error&&/sending|smtp/i.test(error.message))throw new Fail('Não conseguimos enviar o e-mail agora. Tente novamente em instantes.',502);
      // A resposta é a mesma exista ou não uma conta com este e-mail, para não revelar quem tem cadastro.
      return ok({sent:true,email});
    }

    // Esqueci a senha, passo 2: confere o código, grava a nova senha e já entra na conta.
    if(b.action==='reset'){
      const token=String(b.code||'').replace(/\D/g,'');
      if(token.length<6||token.length>10)throw new Fail('Digite o código de 6 dígitos que enviamos para o seu e-mail.');
      const password=String(b.password||'');
      checkNewPassword(password,b.confirm);
      const {error:bad}=await supabase.auth.verifyOtp({email,token,type:'recovery'});
      if(bad)throw new Fail('Código inválido ou expirado. Confira o e-mail ou peça um novo código.');
      const {error}=await supabase.auth.updateUser({password});
      // Se a pessoa escolheu a mesma senha de antes, ela continua valendo e a conta já está aberta.
      if(error&&error.code!=='same_password')throw updateError(error.code,error.message);
      const user=await currentUser();
      if(!user){await supabase.auth.signOut({scope:'local'});throw new Fail('Não encontramos o cadastro desta conta. Fale com a equipe.');}
      return ok({user});
    }

    if(b.action==='resend'){
      throttle('resend:'+email,4);
      const {error}=await supabase.auth.resend({type:'signup',email});
      if(error)throw resendError(error.message);
      return ok({pending:true,email});
    }

    const password=String(b.password||''),role=String(b.role||'');
    if(!password||password.length>PASSWORD_MAX||!['cliente','consultor'].includes(role))throw new Fail('Confira o e-mail, o tipo de conta e a senha.');

    if(b.action==='register'){
      secret();
      const missing=missingRules(password);
      if(missing.length)throw new Fail(`Sua senha precisa ter: ${missing.map(r=>r.label[0].toLowerCase()+r.label.slice(1)).join('; ')}.`,400,'weak_password');
      const name=String(b.name||'').trim(),cpf=String(b.cpf||'').replace(/\D/g,''),birth=String(b.birth||''),gender=String(b.gender||'');
      if(name.length<3||name.length>120||!validCpf(cpf)||ageOf(birth)<18||ageOf(birth)>120||!GENDERS.includes(gender)||b.consent!==true||b.confirm!==password)
        throw new Fail('Confira os dados, o CPF, a confirmação da senha e o aceite. Cadastro permitido somente a maiores de 18 anos.');
      const hash=cpfHash(cpf),admin=adminClient();

      // CPF já usado: bloqueia, a não ser que seja a mesma pessoa repetindo o cadastro ou uma conta abandonada sem confirmação.
      const {data:owner}=await admin.from('profiles').select('id').eq('cpf_hash',hash).maybeSingle();
      if(owner){
        const {data:{user:o}}=await admin.auth.admin.getUserById(String(owner.id));
        const stale=o&&!o.email_confirmed_at&&Date.now()-Date.parse(o.created_at)>UNCONFIRMED_HOLD_MS;
        if(o&&o.email!==email&&!stale)throw new Fail(CPF_TAKEN,409,'cpf_taken');
        if(stale&&o.email!==email)await admin.auth.admin.deleteUser(o.id);
      }

      const {data,error}=await supabase.auth.signUp({email,password,options:{data:{name,role},emailRedirectTo:`${process.env.APP_ORIGIN||new URL(req.url).origin}/login/`}});
      if(error)throw signUpError(error.message);
      const user=data.user;
      // E-mail já confirmado por outra conta: o Supabase devolve um usuário sem identidades e não envia nada.
      if(!user||!user.identities?.length)throw new Fail(EMAIL_TAKEN,409,'email_taken');
      const {error:pe}=await admin.from('profiles').upsert({id:user.id,name,role,cpf_hash:hash,cpf_encrypted:encrypt(cpf),birth,gender,consent_at:new Date().toISOString()});
      if(pe){
        if(!user.email_confirmed_at)await admin.auth.admin.deleteUser(user.id);
        throw pe.code==='23505'?new Fail(CPF_TAKEN,409,'cpf_taken'):new Fail('Não foi possível salvar o cadastro. Tente novamente em instantes.',500);
      }
      // Projeto com confirmação de e-mail desligada: já entra direto.
      if(data.session)return ok({user:await currentUser()});
      return ok({pending:true,email});
    }

    if(b.action==='login'){
      const {error}=await supabase.auth.signInWithPassword({email,password});
      if(error){
        if(error.code==='email_not_confirmed'||/not confirmed/i.test(error.message)){
          // Se o Supabase recusar o reenvio (intervalo mínimo), o código enviado antes continua valendo.
          const {error:re}=await supabase.auth.resend({type:'signup',email});
          return ok({pending:true,email,notice:re?'Seu e-mail ainda não foi confirmado. Use o código que enviamos há pouco para':'Seu e-mail ainda não foi confirmado. Enviamos um novo código para'});
        }
        throw new Fail('E-mail, senha ou tipo de conta incorretos.');
      }
      const user=await currentUser();
      if(!user||user.role!==role){await supabase.auth.signOut({scope:'local'});throw new Fail('E-mail, senha ou tipo de conta incorretos.');}
      return ok({user});
    }

    throw new Fail('Solicitação inválida.');
  }catch(e){
    if(e instanceof AuthUnavailable)return NextResponse.json({error:e.message},{status:503});
    const status=e instanceof Fail?e.status:400;
    return NextResponse.json({error:e instanceof Error?e.message:'Não foi possível continuar.',code:e instanceof Fail?e.code:undefined},{status});
  }
}

/** Nova senha: mesmos requisitos do cadastro e confirmação igual. */
function checkNewPassword(password:string,confirm:unknown){
  if(!password||password.length>PASSWORD_MAX)throw new Fail('Digite a nova senha.',400,'weak_password');
  const missing=missingRules(password);
  if(missing.length)throw new Fail(`Sua nova senha precisa ter: ${missing.map(r=>r.label[0].toLowerCase()+r.label.slice(1)).join('; ')}.`,400,'weak_password');
  if(confirm!==password)throw new Fail('A nova senha e a confirmação não são iguais.',400,'mismatch');
}
function updateError(code:string|undefined,message:string){
  if(code==='same_password'||/different from the old/i.test(message))return new Fail('A nova senha precisa ser diferente da senha atual.',400,'same_password');
  if(code==='weak_password'||/password/i.test(message))return new Fail('Escolha uma senha mais forte: letras maiúsculas e minúsculas, número e símbolo.',400,'weak_password');
  if(code==='reauthentication_needed')return new Fail('Por segurança, saia da conta e use "Esqueci minha senha" para criar a nova senha.',400);
  return new Fail('Não foi possível trocar a senha agora. Tente novamente em instantes.',502);
}

function signUpError(message:string){
  if(/already (been )?registered|already exists/i.test(message))return new Fail(EMAIL_TAKEN,409,'email_taken');
  if(/rate limit|too many/i.test(message))return new Fail('Muitos cadastros em pouco tempo. Aguarde alguns minutos e tente novamente.',429);
  if(/password/i.test(message))return new Fail('Escolha uma senha mais forte: letras maiúsculas e minúsculas, número e símbolo.',400,'weak_password');
  if(/sending|smtp|email/i.test(message))return new Fail('Não conseguimos enviar o e-mail de confirmação agora. Tente novamente em instantes.',502);
  return new Fail('Não foi possível criar a conta agora. Tente novamente em instantes.',502);
}
function resendError(message:string){
  if(/rate limit|too many|seconds/i.test(message))return new Fail('Aguarde um minuto antes de pedir um novo código.',429);
  return new Fail('Não foi possível reenviar o código agora. Tente novamente em instantes.',502);
}
