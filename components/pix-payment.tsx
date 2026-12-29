'use client';
// Pagamento por Pix na própria tela: QR Code, "copia e cola", tempo restante e confirmação automática.
import {useEffect,useRef,useState} from 'react';
import {Copy,Check,CheckCircle2,Clock,LoaderCircle,QrCode,X,FlaskConical,RotateCw,Smartphone} from 'lucide-react';
import {cents} from '@/lib/billing-config';

export type PixView={id:string;packageId:string;text:string;image:string;expiresAt:number;amount:number;credits:number;status:string;simulation:boolean};
type Stage='waiting'|'paid'|'expired'|'failed';

async function post<T>(url:string,body:unknown):Promise<T>{
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Não foi possível concluir agora.');return d as T;
}
const clock=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;

export function PixPayment({pix,onClose,onPaid,onRetry}:{pix:PixView;onClose:()=>void;onPaid:()=>void;onRetry:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [stage,setStage]=useState<Stage>(pix.status==='approved'?'paid':'waiting');
  const [left,setLeft]=useState(()=>Math.max(0,Math.round((pix.expiresAt-Date.now())/1000)));
  const [copied,setCopied]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const paidRef=useRef(false);

  useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();},[]);
  // Contagem regressiva do QR Code.
  useEffect(()=>{if(stage!=='waiting')return;const t=setInterval(()=>setLeft(Math.max(0,Math.round((pix.expiresAt-Date.now())/1000))),1000);return()=>clearInterval(t);},[stage,pix.expiresAt]);
  // Confere o pagamento a cada 4 segundos (o PagBank também avisa o servidor sozinho).
  useEffect(()=>{
    if(stage!=='waiting')return;
    let stop=false;
    const check=async()=>{
      try{
        const {status}=await post<{status:string}>('/api/payments/sync/',{id:pix.id});
        if(stop)return;
        if(status==='approved'){setStage('paid');if(!paidRef.current){paidRef.current=true;onPaid();}}
        else if(['expired','cancelled','rejected'].includes(status))setStage('expired');
        else if(status==='divergent'||status==='refunded'||status==='charged_back')setStage('failed');
      }catch{/* rede instável: tenta de novo no próximo ciclo */}
    };
    const t=setInterval(check,4000);check();
    return()=>{stop=true;clearInterval(t);};
  },[stage,pix.id,onPaid]);
  useEffect(()=>{if(stage==='waiting'&&left===0){const t=setTimeout(()=>setStage(s=>s==='waiting'?'expired':s),15000);return()=>clearTimeout(t);}},[left,stage]);

  async function copy(){
    try{await navigator.clipboard.writeText(pix.text);}
    catch{const el=document.getElementById('pix-code') as HTMLTextAreaElement|null;el?.select();document.execCommand('copy');}
    setCopied(true);setTimeout(()=>setCopied(false),2500);
  }
  async function simulate(){
    setBusy(true);setError('');
    try{await post('/api/payments/simulate/',{id:pix.id});setStage('paid');if(!paidRef.current){paidRef.current=true;onPaid();}}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const close=()=>{ref.current?.close();};

  return <dialog ref={ref} className="pix-dialog" aria-labelledby="pix-title" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="pix-body">
      <button type="button" className="pix-close" onClick={close} aria-label="Fechar"><X size={20}/></button>
      {stage==='paid'?<div className="pix-done" role="status">
        <span className="pix-done-icon" aria-hidden="true"><CheckCircle2 size={44}/></span>
        <h2 id="pix-title">Pagamento confirmado!</h2>
        <p><strong>{cents(pix.credits)}</strong> em créditos já estão na sua carteira.</p>
        <button type="button" className="button primary full" onClick={close} autoFocus>Continuar</button>
      </div>:stage==='expired'||stage==='failed'?<div className="pix-done" role="alert">
        <span className="pix-done-icon wait" aria-hidden="true"><Clock size={40}/></span>
        <h2 id="pix-title">{stage==='expired'?'Este código Pix expirou':'Precisamos conferir este pagamento'}</h2>
        <p>{stage==='expired'?'Nenhum valor foi cobrado. Gere um novo código para tentar de novo.':'O pagamento foi recebido com uma diferença. A equipe vai conferir e falar com você.'}</p>
        {stage==='expired'&&<button type="button" className="button primary full" onClick={onRetry} autoFocus><RotateCw size={18} aria-hidden="true"/>Gerar novo código Pix</button>}
        <button type="button" className="button soft full" onClick={close}>Fechar</button>
      </div>:<>
        <p className="eyebrow pix-eyebrow"><QrCode size={16} aria-hidden="true"/>PAGAMENTO POR PIX</p>
        <h2 id="pix-title">Pague {cents(pix.amount)} com Pix</h2>
        <p className="pix-sub">Você recebe <strong>{cents(pix.credits)}</strong> em créditos assim que o pagamento for confirmado.</p>
        <div className="pix-qr"><img src={pix.image} alt="QR Code do Pix" width={240} height={240}/></div>
        <ol className="pix-steps">
          <li><Smartphone size={16} aria-hidden="true"/>Abra o app do seu banco e escolha <strong>Pix</strong>.</li>
          <li>Escaneie o QR Code <span className="pix-or">ou</span> use o <strong>Pix copia e cola</strong>.</li>
        </ol>
        <label className="pix-code-label" htmlFor="pix-code">Pix copia e cola</label>
        <div className="pix-code">
          <textarea id="pix-code" readOnly value={pix.text} rows={3} onFocus={e=>e.currentTarget.select()}/>
          <button type="button" className={`button ${copied?'soft':'primary'}`} onClick={copy}>{copied?<><Check size={18} aria-hidden="true"/>Copiado!</>:<><Copy size={18} aria-hidden="true"/>Copiar código</>}</button>
        </div>
        <p className="pix-status" role="status"><LoaderCircle className="auth-spin" size={18} aria-hidden="true"/>Aguardando o pagamento… <span className="pix-timer">{left>0?`O código vale por mais ${clock(left)}`:'Conferindo…'}</span></p>
        <p className="pix-note">Pode fechar esta janela: quando o pagamento cair, o saldo é atualizado sozinho.</p>
        {pix.simulation&&<div className="pix-sim"><FlaskConical size={18} aria-hidden="true"/><span>Modo de teste local: nenhum Pix real foi criado.</span><button type="button" className="button gold" onClick={simulate} disabled={busy}>{busy?'Aprovando…':'Simular pagamento'}</button></div>}
        {error&&<p role="alert" className="auth-error">{error}</p>}
      </>}
    </div>
  </dialog>;
}
