import {PlayCircle,MessageCircle,Bell,Sparkles} from 'lucide-react';
import {Reveal} from './motion';
import {appPlayStoreHref} from '@/lib/site';

// Selo oficial do Google Play: usado sem alterações e com respiro em volta, como pedem as diretrizes da marca.
export function PlayBadge({className=''}:{className?:string}){
  return <a className={`play-badge ${className}`} href={appPlayStoreHref} target="_blank" rel="noopener noreferrer">
    <img src="/assets/googleplay.png" width={646} height={250} alt="Disponível no Google Play" loading="lazy" decoding="async"/>
  </a>;
}

const perks=[
  {icon:PlayCircle,text:'Tome seus passes onde estiver'},
  {icon:MessageCircle,text:'Fale com os Pais e Mães de Santo'},
  {icon:Bell,text:'Avisos das giras e atividades'},
];

export default function AppDownload(){
  return <section className="app-band" aria-labelledby="app-title">
    <div className="container app-grid">
      <Reveal className="app-copy">
        <p className="eyebrow">APLICATIVO</p>
        <h2 id="app-title">Baixe o aplicativo<br/><em>Chama o Pai de Santo.</em></h2>
        <p>O terreiro inteiro no seu celular: passes, consultas e a nossa comunidade sempre com você.</p>
        <ul className="app-perks">
          {perks.map(({icon:Icon,text})=><li key={text}><span aria-hidden="true"><Icon size={18}/></span>{text}</li>)}
        </ul>
        <PlayBadge/>
      </Reveal>

      <div className="app-phone-wrap" aria-hidden="true">
        <div className="app-phone">
          <span className="app-notch"/>
          <div className="app-screen">
            <img className="app-icon" src="/icon-192.png" width={192} height={192} alt=""/>
            <strong>Chama o Pai<br/>de Santo</strong>
            <small>Terreiro virtual</small>
            <span className="app-screen-cta"><Sparkles size={14}/>Tomar meu passe</span>
            <span className="app-screen-line"/><span className="app-screen-line short"/>
          </div>
        </div>
        <span className="app-orbit"/>
      </div>
    </div>
  </section>;
}
