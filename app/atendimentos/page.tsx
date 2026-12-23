import {PageIntro} from '@/components/common';
import {OrdersList} from '@/components/orders';
export const metadata = {title: 'Atendimentos'};
export default function Page() {
  return <><PageIntro eyebrow="SEUS ATENDIMENTOS" title="Suas conversas," accent="em um só lugar." description="Acompanhe perguntas, respostas e prazos de cada atendimento."/><section className="container section compact-top"><OrdersList/></section></>;
}
