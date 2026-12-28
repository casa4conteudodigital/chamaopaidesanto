import {PageIntro} from '@/components/common';
import AdminProfiles from '@/components/admin-profiles';
export const metadata = {title: 'Aprovar consultores', robots: {index: false, follow: false}};
export default function Page() {
  return <><PageIntro eyebrow="EQUIPE CHAMA O PAI" title="Perfis de" accent="consultores." description="Confira foto, capa e biografia antes de publicar. Só os perfis aprovados aparecem para os clientes."/><section className="container section compact-top"><AdminProfiles/></section></>;
}
