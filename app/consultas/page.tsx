import Link from 'next/link';
import {PageIntro} from '@/components/common';
import {connection} from 'next/server';
import Booking from '@/components/booking';
import {listConsultants} from '@/lib/profiles';
export const metadata={title:'Consultas particulares'};
export default async function Consultas({searchParams}:{searchParams:Promise<{consultor?:string}>}){await connection();const {consultor}=await searchParams;return <><PageIntro eyebrow="ATENDIMENTO HUMANO" title="Quem você escolhe" accent="para te ajudar" description="Está com problemas no amor? Na vida profissional? Ou ainda na sua prosperidade? Converse com um de nós!"/><section className="container section compact-top"><Booking people={await listConsultants()} initial={consultor}/><div className="next-step"><div><h3>Quer conhecer cada profissional primeiro?</h3><p>Veja sua apresentação, especialidades e idiomas.</p></div><Link className="button soft" href="/consultores/">Explorar especialistas</Link></div></section></>}
