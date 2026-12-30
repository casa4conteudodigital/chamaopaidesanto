import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {connection} from 'next/server';
import Image from 'next/image';
import Link from 'next/link';
import {Languages, Radio, Sparkles, HeartHandshake, Wallet} from 'lucide-react';
import {findConsultant} from '@/lib/profiles';
import {presenceStats} from '@/lib/live';
import {cents, rateFor} from '@/lib/billing-config';
import ConsultantChat from '@/components/consultant-chat';
import {LiveStatus} from '@/components/consultant-presence';
import PresencePanel from '@/components/presence-panel';
import {Reveal} from '@/components/motion';

type Params = {params: Promise<{slug: string}>};

export async function generateMetadata({params}: Params): Promise<Metadata> {
  await connection();
  const {slug} = await params;
  const p = await findConsultant(slug);
  return p ? {title: p.name, description: p.bio, openGraph: p.image?.startsWith('http') ? {images: [p.image]} : undefined} : {title: 'Perfil não encontrado'};
}

const Img = ({src, alt, className, priority = false}: {src: string; alt: string; className?: string; priority?: boolean}) =>
  src.startsWith('http')
    ? <img src={src} alt={alt} className={className} loading={priority ? 'eager' : 'lazy'}/>
    : <Image src={src} alt={alt} className={className} fill priority={priority} sizes="(max-width:720px) 100vw, 60vw"/>;

export default async function Profile({params}: Params) {
  await connection();
  const {slug} = await params;
  const p = await findConsultant(slug);
  if (!p) notFound();
  const stats = await presenceStats(p.slug, p.since);
  // "Sobre Iara", "Sobre Mãe Iara", "Sobre Pai Vinny": títulos religiosos ficam junto do primeiro nome.
  const words = p.name.split(' ');
  const first = p.slug === 'pai-vinny' ? 'Pai Vinny' : /^(m[ãa]e|pai|bab[aá]|iy[aá]|ia|tata|yalorix[aá]|babalorix[aá])$/i.test(words[0]) ? words.slice(0, 2).join(' ') : words[0];
  const photo = p.profileImage || p.image;
  return <section className="container section">
    <nav className="breadcrumbs" aria-label="Caminho da página"><Link href="/consultores/">Consultores</Link><span>/</span><span>{p.name}</span></nav>
    <Reveal className={`profile-hero ${p.tone}`}>
      <div className="profile-cover">{p.coverImage ? <Img src={p.coverImage} alt="" priority/> : <span className="profile-cover-art" aria-hidden="true">✦</span>}</div>
      <div className="profile-head">
        <div className="profile-avatar">{photo ? <Img src={photo} alt={`Foto de ${p.name}`} priority/> : <span className="initial-avatar" aria-hidden="true">{p.initials}</span>}</div>
        <div className="profile-id">
          <LiveStatus slug={p.slug}/>
          <h1>{p.name}</h1>
          <p className="profile-role">{p.role}</p>
          <div className="chips">{p.specialties.map(s => <span key={s}>{s}</span>)}</div>
        </div>
        <div className="profile-cta"><ConsultantChat person={p}/><Link href={`/consultas/?consultor=${p.slug}`} className="button soft full">Escolher formato de consulta</Link></div>
      </div>
    </Reveal>

    <div className="profile-body">
      <Reveal className="profile-info">
        <p className="eyebrow">CONHEÇA SEU CONSULTOR</p>
        <h2>Sobre {first}</h2>
        <p className="profile-bio">{p.bio}</p>
        {p.about.map(a => <p key={a}>{a}</p>)}
        <div className="profile-facts">
          <div><Languages/><span><strong>Idiomas</strong>{p.languages}</span></div>
          <div><Radio/><span><strong>Atendimento</strong>Ao vivo pelo site: chat, voz ou vídeo</span></div>
          <div><Wallet/><span><strong>Valor</strong>{cents(rateFor(p.slug))} por minuto, pago com os créditos da carteira</span></div>
        </div>
      </Reveal>
      <Reveal className="profile-side"><PresencePanel stats={stats}/></Reveal>
    </div>

    <div className="profile-values"><div><HeartHandshake/><h3>Escuta e acolhimento</h3><p>Um espaço para você trazer suas dúvidas e sua história.</p></div><div><Sparkles/><h3>Autonomia nas escolhas</h3><p>A orientação amplia o olhar e respeita o seu caminho.</p></div></div>
  </section>;
}
