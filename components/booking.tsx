'use client';
import {useState} from 'react';
import {ArrowLeft, ArrowRight, Check, MessageCircle, Phone, Video} from 'lucide-react';
import {consultants} from '@/lib/consultants';
import {money, packages} from '@/lib/site';
import {cents, liveModes, liveRates, type LiveMode} from '@/lib/billing-config';
import {QuestionCheckout} from './orders';
import {LiveCheckout, StatusDot, useLiveDirectory} from './live';

const modeIcon = {chat: MessageCircle, voz: Phone, video: Video} as const;

export default function Booking({quick = false}: {quick?: boolean}) {
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<'questions' | 'time'>(quick ? 'questions' : 'time');
  const [slug, setSlug] = useState('pai-vinny');
  const [count, setCount] = useState(3);
  const [mode, setMode] = useState<LiveMode>('chat');
  const [topic, setTopic] = useState('Tarot');
  const dir = useLiveDirectory();
  const person = consultants.find(c => c.slug === slug)!;
  const price = packages.find(p => p.count === count)!.price;
  const rate = liveRates[person.slug];
  const stateOf = (s: string) => dir?.consultants.find(c => c.slug === s)?.state;
  const whatsappHref = person.whatsapp
    ? `https://wa.me/${person.whatsapp}?text=${encodeURIComponent(`Olá, ${person.name}! Vim pelo Chama o Pai e gostaria de combinar um horário para uma consulta ao vivo (${liveModes.find(m => m.id === mode)?.label}, ${topic}).`)}`
    : undefined;
  const steps = ['Seu atendimento', 'Seu consultor', kind === 'questions' ? 'Conferir e pagar' : 'Conferir e iniciar'];

  return <div className="booking-layout">
    <aside className="booking-summary">
      <p className="eyebrow">{quick ? 'ASTRAL 15' : 'CONSULTA PARTICULAR'}</p>
      <h2>Do seu jeito,<br/><em>no seu tempo.</em></h2>
      <p>{kind === 'questions' ? 'Escolha o pacote, pague com seus créditos e envie suas perguntas pelo chat.' : 'Converse ao vivo por chat, voz ou vídeo e pague apenas pelos minutos usados.'}</p>
      <ol className="booking-progress">{steps.map((s, i) => <li key={s} aria-current={step === i + 1 ? 'step' : undefined}><span>{step > i + 1 ? <Check size={16}/> : i + 1}</span>{s}</li>)}</ol>
      <span className="caption">{kind === 'questions' ? 'Pagamento com os créditos da sua carteira. Sem resposta no prazo, o valor volta ao saldo.' : 'A cobrança é por minuto iniciado e só começa quando vocês dois estiverem conectados.'}</span>
    </aside>

    <div className="booking-form">
      <span className="eyebrow">ETAPA {step} DE 3</span>
      {step === 1 ? <>
        <h2>Como quer conversar?</h2>
        <div className="filter-tabs" role="group" aria-label="Formato do atendimento">
          <button aria-pressed={kind === 'questions'} onClick={() => setKind('questions')}>Perguntas rápidas</button>
          <button aria-pressed={kind === 'time'} onClick={() => setKind('time')}>Consulta ao vivo</button>
        </div>
        <div className="booking-choices" role="group" aria-label={kind === 'questions' ? 'Escolher pacote' : 'Escolher formato'}>
          {kind === 'questions'
            ? packages.map(p => <button key={p.count} aria-pressed={count === p.count} onClick={() => setCount(p.count)}><strong>{p.count} {p.count === 1 ? 'pergunta' : 'perguntas'}</strong><span>{money(p.price)}</span></button>)
            : liveModes.map(m => { const Icon = modeIcon[m.id]; return <button key={m.id} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}><Icon size={20} aria-hidden="true"/><strong>{m.label}</strong><span>{m.text}</span></button>; })}
        </div>
        <label className="field-label">Modalidade<select value={topic} onChange={e => setTopic(e.target.value)}>{person.specialties.map(s => <option key={s}>{s}</option>)}</select></label>
        <p className="caption">{kind === 'questions' ? 'Valores do Astral 15 com Pai Vinny. Outros profissionais terão condições próprias.' : rate ? `Com ${person.name}: ${cents(rate)} por minuto, no formato que você escolher.` : 'Cada profissional tem seu valor por minuto, exibido na próxima etapa.'}</p>
        <button className="button primary" onClick={() => setStep(2)}>Escolher consultor <ArrowRight size={17}/></button>
      </> : step === 2 ? <>
        <h2>Quem vai acolher você?</h2>
        <div className="booking-people">{consultants.map(p => {
          const live = kind === 'time' && liveRates[p.slug] ? stateOf(p.slug) : undefined;
          return <button key={p.slug} aria-pressed={slug === p.slug} onClick={() => { setSlug(p.slug); if (!p.specialties.includes(topic)) setTopic(p.specialties[0]); }}>
            <span className="initial-mini">{p.initials}</span>
            <span><strong>{p.name}</strong><small>{p.specialties.join(' · ')}</small>
              <small>{p.demo ? 'Perfil fictício · apenas demonstração' : kind === 'time' && liveRates[p.slug] ? `${cents(liveRates[p.slug])} por minuto` : 'Atendimento pelo site'}</small>
              {live && <StatusDot state={live}/>}</span>
          </button>;
        })}</div>
        <div className="button-row"><button className="button soft" onClick={() => setStep(1)}><ArrowLeft size={17}/>Voltar</button><button className="button primary" onClick={() => setStep(3)}>Conferir escolha <ArrowRight size={17}/></button></div>
      </> : <>
        <h2>Confira seu pedido</h2>
        <dl className="booking-review">
          <div><dt>Consultor</dt><dd>{person.name}</dd></div>
          <div><dt>Modalidade</dt><dd>{topic}</dd></div>
          <div><dt>Formato</dt><dd>{kind === 'questions' ? `${count} perguntas` : `Ao vivo · ${liveModes.find(m => m.id === mode)?.label}`}</dd></div>
          <div><dt>Valor</dt><dd>{person.demo ? 'Não disponível (perfil fictício)' : kind === 'questions' ? money(price) : rate ? `${cents(rate)} por minuto` : 'Indisponível ao vivo'}</dd></div>
        </dl>
        {person.demo
          ? <div className="editorial-note">Este perfil é fictício. Para solicitar um atendimento real, volte e escolha Pai Vinny.</div>
          : kind === 'questions'
            ? <QuestionCheckout consultant={person.slug} count={count} topic={topic}/>
            : <LiveCheckout consultant={person.slug} mode={mode} topic={topic} whatsappHref={whatsappHref}/>}
        <button className="button soft" onClick={() => setStep(2)}><ArrowLeft size={17}/>Alterar consultor</button>
      </>}
    </div>
  </div>;
}
