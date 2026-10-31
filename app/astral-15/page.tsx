import {PageIntro} from '@/components/common';
import Booking from '@/components/booking';
export const metadata={title:'Astral 15'};
export default function Astral(){return <><PageIntro eyebrow="PERGUNTAS RÁPIDAS" title="Uma pergunta pode" accent="abrir a conversa." description="1 pergunta por R$ 10, 3 por R$ 15 ou 5 por R$ 20 com Pai Vinny. Se quiser aprofundar, escolha uma consulta por tempo."/><section className="container section compact-top"><Booking quick/></section></>}
