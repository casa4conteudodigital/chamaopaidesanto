import Link from 'next/link';
import {notFound} from 'next/navigation';
import {articles} from '@/lib/journey';
export function generateStaticParams(){return articles.map(a=>({slug:a.slug}))}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const {slug}=await params;return {title:articles.find(a=>a.slug===slug)?.title||'Leitura'}}
export default async function Article({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const a=articles.find(a=>a.slug===slug);if(!a)notFound();return <article className="container section article-page"><Link className="inline-link" href="/biblioteca/">← Biblioteca Espiritual</Link><p className="eyebrow">{a.category} / {a.tradition}</p><h1>{a.title}</h1><p className="article-lead">{a.intro}</p><p className="editorial-note">{a.status} · texto de demonstração pendente de revisão pelo Pai Vinny.</p>{a.body.map(t=><p key={t}>{t}</p>)}<div className="next-step"><p>Quer conversar com alguém da casa?</p><Link href="/consultas/" className="button primary">Conhecer os atendimentos</Link></div></article>}
