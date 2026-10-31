import Link from 'next/link';
import {PageIntro} from '@/components/common';
import Booking from '@/components/booking';
export const metadata={title:'Consultas particulares'};
export default function Consultas(){return <><PageIntro eyebrow="ATENDIMENTO HUMANO" title="Quem você escolhe" accent="para te ajudar" description="Está com problemas no amor? Na vida profissional? Ou ainda na sua prosperidade? Converse com um de nós!"/><section className="container section compact-top"><Booking/><div className="next-step"><div><h3>Quer conhecer cada profissional primeiro?</h3><p>Veja sua apresentação, especialidades e idiomas.</p></div><Link className="button soft" href="/consultores/">Explorar especialistas</Link></div></section></>}
