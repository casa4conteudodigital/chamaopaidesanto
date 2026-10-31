import {PageIntro} from '@/components/common';
import {Passes} from '@/components/spiritual-content';
export const metadata={title:'Um momento para se acolher.'};
export default function Page(){return <><PageIntro eyebrow="CONTEÚDO GRATUITO" title="Um momento" accent="para se acolher." description="Conheça os sete passes gratuitos, escolha sua intenção e acompanhe a publicação dos vídeos."/><section className="container section compact-top"><Passes/></section></>}
