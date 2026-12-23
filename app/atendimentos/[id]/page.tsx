import {OrderChat} from '@/components/orders';
export const metadata = {title: 'Atendimento'};
export default async function Page({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  return <section className="container section qchat-page"><OrderChat id={id}/></section>;
}
