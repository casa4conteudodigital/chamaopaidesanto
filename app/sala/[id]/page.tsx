import {LiveRoom} from '@/components/live';
export const metadata = {title: 'Consulta ao vivo', robots: {index: false}};
export default async function Page({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  return <section className="container section live-page"><LiveRoom id={id}/></section>;
}
