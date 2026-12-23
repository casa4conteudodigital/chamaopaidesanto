'use client';
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import {ChevronLeft,ChevronRight,Play,Video} from 'lucide-react';
import {passVideos} from '@/lib/pass-videos';

type PassVideo=(typeof passVideos)[number];
// Tempo que um passe ainda sem vídeo fica em destaque antes de seguir para o próximo.
const PENDING_SECONDS=7;

export default function HomeVideos({videos=passVideos}:{videos?:PassVideo[]}){
  const [index,setIndex]=useState(0),[progress,setProgress]=useState(0),[paused,setPaused]=useState(false);
  const [playing,setPlaying]=useState(false),[started,setStarted]=useState(false);
  const videoRef=useRef<HTMLVideoElement>(null),rootRef=useRef<HTMLElement>(null),railRef=useRef<HTMLDivElement>(null);
  const autoplay=useRef(false),swipe=useRef<{x:number;y:number}|null>(null);
  const total=videos.length,current=videos[index];

  const go=(next:number,auto=false)=>{
    if(!total)return;
    autoplay.current=auto||playing;
    setProgress(0);setPlaying(false);setStarted(false);
    setIndex((next%total+total)%total);
  };
  const play=()=>{const v=videoRef.current;if(!v)return;setStarted(true);v.play().catch(()=>setStarted(false));};

  // Ao mudar de slide, continua a sequência se o vídeo anterior estava tocando ou terminou.
  useEffect(()=>{
    if(autoplay.current&&videos[index]?.src){setStarted(true);requestAnimationFrame(()=>videoRef.current?.play().catch(()=>setStarted(false)));}
    autoplay.current=false;
    // Mantém a miniatura do passe atual visível na faixa (sem rolar a página).
    const rail=railRef.current,thumb=rail?.children[index] as HTMLElement|undefined;
    if(rail&&thumb)rail.scrollTo({left:thumb.offsetLeft-rail.clientWidth/2+thumb.clientWidth/2,behavior:'smooth'});
  },[index,videos]);

  // Pausa o vídeo quando o carrossel sai da tela.
  useEffect(()=>{
    const el=rootRef.current;if(!el)return;
    const io=new IntersectionObserver(([e])=>{if(!e.isIntersecting)videoRef.current?.pause();},{threshold:.25});
    io.observe(el);return()=>io.disconnect();
  },[]);

  if(!total)return <p className="caption">Nenhum passe encontrado para esta intenção.</p>;

  function offsetOf(i:number){let o=i-index;if(o>total/2)o-=total;if(o<-total/2)o+=total;return o;}
  function onPointerDown(e:PointerEvent){
    const t=e.target as HTMLElement;
    // Não interfere na barra de controles do vídeo.
    if(t.tagName==='VIDEO'&&e.clientY>t.getBoundingClientRect().bottom-70)return;
    swipe.current={x:e.clientX,y:e.clientY};
  }
  function onPointerUp(e:PointerEvent){
    const s=swipe.current;swipe.current=null;if(!s||total<2)return;
    const dx=e.clientX-s.x,dy=e.clientY-s.y;
    if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.3)go(index+(dx<0?1:-1));
  }

  return <section ref={rootRef} className="pass-carousel" aria-roledescription="carrossel" aria-label="Vídeo passes gratuitos"
    onKeyDown={e=>{if((e.target as HTMLElement).tagName==='VIDEO')return;if(e.key==='ArrowRight')go(index+1);if(e.key==='ArrowLeft')go(index-1);}}
    onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)}
    onFocus={()=>setPaused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false);}}>

    <div className="pass-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={()=>{swipe.current=null;}}>
      {videos.map((v,i)=>{
        const o=offsetOf(i),d=Math.abs(o),active=o===0;
        const style={'--o':o,'--scale':active?1:d===1?.8:.64,'--dim':active?1:d===1?.6:.38,zIndex:10-d} as CSSProperties;
        return <article key={v.id} className={`pass-slide${active?' is-active':''}${d>2?' is-hidden':''}`} style={style}
          role="group" aria-roledescription="slide" aria-label={`${i+1} de ${total}: ${v.title}`} aria-hidden={!active} inert={!active}
          onClick={active?undefined:()=>go(i)}>
          <div className={`pass-frame${active&&started?' is-started':''}`}>
            {active&&v.src?<>
              <video ref={videoRef} controls={started} playsInline preload="metadata" poster={v.poster} aria-label={`Vídeo passe: ${v.title}`}
                onPlay={()=>{setPlaying(true);setStarted(true);}} onPause={()=>setPlaying(false)}
                onTimeUpdate={e=>{const t=e.currentTarget;if(t.duration)setProgress(t.currentTime/t.duration);}}
                onEnded={()=>{setPlaying(false);if(total>1)go(index+1,true);}}>
                <source src={v.src} type="video/mp4"/>
                {v.captions&&<track kind="captions" src={v.captions} srcLang="pt-BR" label="Português" default/>}
                Seu navegador não suporta vídeo. <a href={v.src}>Abrir arquivo do vídeo</a>
              </video>
              {!started&&<button type="button" className="pass-cover" onClick={play} aria-label={`Assistir ao passe ${v.title}`}>
                <span className="pass-play"><Play size={30} aria-hidden="true"/></span>
              </button>}
            </>
            :v.src?<div className="pass-poster">
              <img src={v.poster} alt="" loading="lazy" decoding="async"/>
            </div>
            :<div className="pass-pending">
              {v.poster&&<img src={v.poster} alt="" loading="lazy"/>}
              <div className="pass-pending-copy">
                <Video size={30} aria-hidden="true"/>
                <strong>{v.title}</strong>
                <span>Vídeo em preparação</span>
              </div>
            </div>}
            {!(active&&started)&&<><span className="video-free">GRATUITO</span></>}
          </div>
        </article>;
      })}
    </div>

    {total>1&&<div className="pass-controls">
      <button type="button" className="pass-arrow" onClick={()=>go(index-1)} aria-label="Passe anterior"><ChevronLeft size={22}/></button>
      <div className="pass-rail" ref={railRef} role="group" aria-label="Escolher passe">
        {videos.map((v,i)=><button type="button" key={v.id} className="pass-thumb" aria-label={`${i+1}. ${v.title}`} aria-current={i===index} onClick={()=>go(i)}>
          {v.poster&&<img src={v.poster} alt="" loading="lazy" decoding="async"/>}
          <span className="pass-thumb-bar" aria-hidden="true">{i===index&&(current.src
            ?<i style={{transform:`scaleX(${progress})`}}/>
            :<i key={index} className={`pass-timer${paused?' is-paused':''}`} style={{animationDuration:`${PENDING_SECONDS}s`}} onAnimationEnd={()=>go(index+1)}/>)}</span>
        </button>)}
      </div>
      <button type="button" className="pass-arrow" onClick={()=>go(index+1)} aria-label="Próximo passe"><ChevronRight size={22}/></button>
    </div>}

    <div className="pass-info" aria-live="polite">
      <p className="eyebrow">PASSE {String(index+1).padStart(2,'0')} / {String(total).padStart(2,'0')}</p>
      <h3>{current.title}</h3>
      <p>{current.description}</p>
      <span className="caption">{current.src
        ?<><Play size={13} aria-hidden="true"/> {total>1?'Ao terminar, o próximo passe começa automaticamente.':'Assista aqui, sem sair da página.'}</>
        :'O passe aparecerá aqui assim que o vídeo for publicado.'}</span>
      {current.transcript&&<details><summary>Ler transcrição do vídeo</summary><p>{current.transcript}</p></details>}
    </div>
  </section>;
}
