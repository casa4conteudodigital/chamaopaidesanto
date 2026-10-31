import {PageIntro} from '@/components/common';
import {Signs} from '@/components/spiritual-content';
export const metadata={title:'Seu signo. Um novo mês.'};
export default function Page(){return <><PageIntro eyebrow="CONTEÚDO GRATUITO" title="Seu signo." accent="Um novo mês." description="Búzios para o Seu Signo: vídeos mensais e gratuitos apresentados pessoalmente pelo Pai Vinny."/><section className="container section compact-top"><Signs/></section></>}
