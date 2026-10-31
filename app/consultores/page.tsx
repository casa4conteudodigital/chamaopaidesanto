import {PageIntro} from '@/components/common';
import ConsultantsList from '@/components/consultants-list';
export const metadata={title:'Espaço dos Especialistas'};
export default function Consultores(){return <><PageIntro eyebrow="ESPAÇO DOS ESPECIALISTAS" title="Escolha seu consultor (a)" accent="aqui." description="Pais e mães de santo, tarólogos e astrólogos. Conheça os perfis, escolha uma especialidade e inicie uma conversa."/><section className="container section compact-top"><ConsultantsList/></section></>}
