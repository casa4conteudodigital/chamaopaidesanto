import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import {PageIntro} from '@/components/common';
import {modules} from '@/lib/journey';
export const metadata={title:'Serviços do Chama o Pai'};
export default function Explore(){return <><PageIntro eyebrow="NOSSOS ESPAÇOS" title="Entre. Este espaço" accent="também é seu." description="Primeiro, os vídeo passes gratuitos. Em seguida, Astral 15 e consultas particulares, nossos serviços pagos. Confira a modalidade de acesso em cada espaço."/><section className="container section compact-top"><div className="module-list">{modules.map(m=><Link key={m.n} href={m.href} {...(m.external?{target:'_blank',rel:'noopener noreferrer'}:{})}><div><span className="eyebrow">{m.tag}</span><h2>{m.title}</h2><p>{m.text}</p></div><ArrowUpRight/></Link>)}</div></section></>}
