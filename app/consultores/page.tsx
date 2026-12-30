import {connection} from 'next/server';
import {PageIntro} from '@/components/common';
import ConsultantsList from '@/components/consultants-list';
import {listConsultants} from '@/lib/profiles';
export const metadata={title:'Espaço dos Especialistas'};
export default async function Consultores(){await connection();return <><PageIntro eyebrow="ESPAÇO DOS ESPECIALISTAS" title="Escolha seu consultor (a)" accent="aqui." description="Pais e mães de santo, tarólogos e astrólogos. Conheça os perfis, veja quem está online e inicie uma consulta."/><section className="container section compact-top"><ConsultantsList people={await listConsultants()}/></section></>}
