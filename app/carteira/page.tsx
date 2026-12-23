import {PageIntro} from '@/components/common';
import {Wallet} from '@/components/wallet';
export const metadata = {title: 'Minha carteira'};
export default function Page() {
  return <><PageIntro eyebrow="CARTEIRA" title="Seus créditos," accent="do seu jeito." description="Compre créditos com Pix ou cartão e use no Astral 15. Tudo registrado no seu extrato."/><section className="container section compact-top"><Wallet/></section></>;
}
