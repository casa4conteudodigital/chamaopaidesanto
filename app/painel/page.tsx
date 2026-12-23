import {PageIntro} from '@/components/common';
import {ConsultantPanel} from '@/components/live';
export const metadata = {title: 'Painel do consultor', robots: {index: false}};
export default function Page() {
  return <><PageIntro eyebrow="ÁREA DO CONSULTOR" title="Seu painel" accent="de atendimento." description="Fique online, receba chamados e acompanhe suas consultas ao vivo."/><section className="container section compact-top"><ConsultantPanel/></section></>;
}
