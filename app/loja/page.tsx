import type {Metadata} from 'next';
import {Package,MessageCircle,Heart} from 'lucide-react';
import {PageIntro} from '@/components/common';
import Catalog from '@/components/catalog';
export const metadata:Metadata={title:'Loja esotérica'};
export default function Loja(){return <><PageIntro eyebrow="LOJA ARCA LUX" title="Escolhas com" accent="intenção." description="Cristais, luz e aromas para acompanhar seus pequenos rituais. Encontre algo que converse com o seu momento."/><section className="container section compact-top"><div className="catalog-notice"><span>CATÁLOGO DE DEMONSTRAÇÃO</span><p>Produtos, imagens e preços ilustrativos. Explore a sacola e simule um pedido; nenhuma compra ou cobrança será realizada.</p></div><Catalog/><div className="shop-benefits"><div><Package/><h3>Entrega a combinar</h3><p>Consulte frete e disponibilidade pelo WhatsApp.</p></div><div><MessageCircle/><h3>Conversa direta</h3><p>Tire suas dúvidas antes de escolher.</p></div><div><Heart/><h3>Escolha com calma</h3><p>Veja os detalhes e encontre seu significado.</p></div></div></section></>;}
