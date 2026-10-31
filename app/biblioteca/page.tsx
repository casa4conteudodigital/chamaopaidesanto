import {PageIntro} from '@/components/common';
import {Library} from '@/components/spiritual-content';
export const metadata={title:'Conhecimento para a sua caminhada.'};
export default function Page(){return <><PageIntro eyebrow="CONTEÚDO GRATUITO" title="Conhecimento para" accent="a sua caminhada." description="Explore temas e tradições, encontre uma leitura e salve seus favoritos neste dispositivo."/><section className="container section compact-top"><Library/></section></>}
