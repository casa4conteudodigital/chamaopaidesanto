import {NextResponse} from 'next/server';
import {encrypt,cpfHash,validCpf,ageOf,currentUser,checkOrigin,throttle,secret} from '@/lib/auth-server';
import {authClient,adminClient,AuthUnavailable} from '@/lib/supabase';
export const runtime='nodejs';export const dynamic='force-dynamic';

const ok=(body:object)=>NextResponse.json(body,{headers:{'Cache-Control':'no-store'}});
class Fail extends Error{constructor(message:string,public status=400,public code?:string){super(message);}}
const GENDERS=['Masculino','Feminino','Outro','Prefiro não informar'];
// Uma conta não confirmada segura o CPF por este tempo; depois disso, outro cadastro pode usá-lo.
const UNCONFIRMED_HOLD_MS=24*3600*1000;

export async function GET(){
  try{return ok({user:await currentUser()});}catch{return ok({user:null});}
}

export async function POST(req:Request){
  try{
    checkOrigin(req);
    if(Number(req.headers.get('content-length'))>16000)throw new Fail('Dados muito extensos.',413);
    const b=await req.json();
    const supabase=await authClient();

    if(b.action==='logout'){await supabase.auth.signOut({scope:'local'});return ok({ok:true});}

    const email=String(b.email||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Fail('Confira o e-mail informado.');
    throttle('email:'+email);throttle('global',300);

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

    if(b.action==='resend'){
      throttle('resend:'+email,4);
      const {error}=await supabase.auth.resend({type:'signup',email});
      if(error)throw resendError(error.message);
      return ok({pending:true,email});
    }

    const password=String(b.password||''),role=b.role;
    if(password.length<12||password.length>128||!['cliente','consultor'].includes(role))throw new Fail('Confira o e-mail, o tipo de conta e a senha (12 a 128 caracteres).');

    if(b.action==='register'){
      secret();
      const name=String(b.name||'').trim(),cpf=String(b.cpf||'').replace(/\D/g,''),birth=String(b.birth||''),gender=String(b.gender||'');
      if(name.length<3||name.length>120||!validCpf(cpf)||ageOf(birth)<18||ageOf(birth)>120||!GENDERS.includes(gender)||b.consent!==true||b.confirm!==password)
        throw new Fail('Confira os dados, o CPF, a confirmação da senha e o aceite. Cadastro permitido somente a maiores de 18 anos.');
      const hash=cpfHash(cpf),admin=adminClient();

      // CPF já usado: bloqueia, a não ser que seja a mesma pessoa repetindo o cadastro ou uma conta abandonada sem confirmação.
      const {data:owner}=await admin.from('profiles').select('id').eq('cpf_hash',hash).maybeSingle();
      if(owner){
        const {data:{user:o}}=await admin.auth.admin.getUserById(String(owner.id));
        const stale=o&&!o.email_confirmed_at&&Date.now()-Date.parse(o.created_at)>UNCONFIRMED_HOLD_MS;
        if(o&&o.email!==email&&!stale)throw new Fail('Não foi possível criar a conta com esses dados. Tente entrar ou fale com a equipe.');
        if(stale&&o.email!==email)await admin.auth.admin.deleteUser(o.id);
      }

      const {data,error}=await supabase.auth.signUp({email,password,options:{data:{name,role},emailRedirectTo:`${process.env.APP_ORIGIN||new URL(req.url).origin}/login/`}});
      if(error)throw signUpError(error.message);
      const user=data.user;
      // E-mail já confirmado por outra conta: o Supabase devolve um usuário sem identidades e não envia nada.
      if(!user||!user.identities?.length)throw new Fail('Não foi possível criar a conta com esses dados. Tente entrar ou fale com a equipe.');
      const {error:pe}=await admin.from('profiles').upsert({id:user.id,name,role,cpf_hash:hash,cpf_encrypted:encrypt(cpf),birth,gender,consent_at:new Date().toISOString()});
      if(pe){
        if(!user.email_confirmed_at)await admin.auth.admin.deleteUser(user.id);
        throw new Fail(pe.code==='23505'?'Não foi possível criar a conta com esses dados. Tente entrar ou fale com a equipe.':'Não foi possível salvar o cadastro. Tente novamente em instantes.',pe.code==='23505'?400:500);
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
    return NextResponse.json({error:e instanceof Error?e.message:'Não foi possível continuar.'},{status});
  }
}

function signUpError(message:string){
  if(/already (been )?registered|already exists/i.test(message))return new Fail('Não foi possível criar a conta com esses dados. Tente entrar ou fale com a equipe.');
  if(/rate limit|too many/i.test(message))return new Fail('Muitos cadastros em pouco tempo. Aguarde alguns minutos e tente novamente.',429);
  if(/password/i.test(message))return new Fail('Escolha uma senha mais forte (12 a 128 caracteres, misturando letras e números).');
  if(/sending|smtp|email/i.test(message))return new Fail('Não conseguimos enviar o e-mail de confirmação agora. Tente novamente em instantes.',502);
  return new Fail('Não foi possível criar a conta agora. Tente novamente em instantes.',502);
}
function resendError(message:string){
  if(/rate limit|too many|seconds/i.test(message))return new Fail('Aguarde um minuto antes de pedir um novo código.',429);
  return new Fail('Não foi possível reenviar o código agora. Tente novamente em instantes.',502);
}
