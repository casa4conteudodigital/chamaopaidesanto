import {PageIntro} from '@/components/common';
import ProfileEditor from '@/components/profile-editor';
export const metadata = {title: 'Meu perfil público', robots: {index: false}};
export default function Page() {
  return <><PageIntro eyebrow="ÁREA DO CONSULTOR" title="Seu perfil" accent="para os clientes." description="Foto, capa, biografia e especialidades. Depois da aprovação da equipe, seu perfil aparece no Espaço dos Especialistas."/><section className="container section compact-top"><ProfileEditor/></section></>;
}
