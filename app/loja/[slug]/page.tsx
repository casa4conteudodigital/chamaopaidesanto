import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {products} from '@/lib/products';
import {money} from '@/lib/site';
import {AddToCart} from '@/components/cart';
export function generateStaticParams(){return products.map(p=>({slug:p.slug}));}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{const {slug}=await params;const p=products.find(x=>x.slug===slug);return {title:p?.name||'Produto não encontrado',description:p?.description};}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const p=products.find(x=>x.slug===slug);if(!p)notFound();return <section className="container section"><nav className="breadcrumbs" aria-label="Caminho da página"><Link href="/">Início</Link><span>/</span><Link href="/loja/">Loja</Link><span>/</span><span>{p.name}</span></nav><div className="product-detail"><div className="detail-image"><Image src={p.image} alt={`${p.name} — imagem ilustrativa`} fill priority sizes="(max-width:720px) 90vw, 50vw"/></div><div className="product-description"><span className="tag demo-tag">Produto de exemplo</span><p className="eyebrow">{p.category}</p><h1>{p.name}</h1><p>{p.description}</p><strong className="detail-price">{money(p.price)}</strong><span className="caption">Valor ilustrativo · frete não incluído</span><AddToCart product={p}/><p className="demo-note">Este produto é uma demonstração. A sacola permite simular um pedido, sem compra ou cobrança.</p><details open><summary>Detalhes do produto</summary><ul>{p.details.map(d=><li key={d}>{d}</li>)}</ul></details><details><summary>Entrega e atendimento</summary><p>O pedido é conversado pelo WhatsApp. No catálogo real, confirme disponibilidade, prazo, frete e forma de pagamento antes de concluir a compra.</p></details></div></div></section>;}
