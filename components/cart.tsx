'use client';
import {ProtectedLink,useAuth,loginUrl} from './auth';
import {createContext,useContext,useEffect,useRef,useState, type ReactNode} from 'react';
import {Minus,Plus,ShoppingBag,Trash2,X} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import {products,type Product} from '@/lib/products';
import {money,whatsapp} from '@/lib/site';
type Item={id:string;quantity:number};
type CartAPI={items:Item[];count:number;add:(id:string)=>void;open:()=>void};
const Context=createContext<CartAPI|null>(null);
const KEY='arca-lux-cart-v1';
export function useCart(){const value=useContext(Context);if(!value)throw new Error('CartProvider ausente');return value;}
export function CartProvider({children}:{children:ReactNode}){
 const {user,ready:authReady}=useAuth();
 const [items,setItems]=useState<Item[]>([]); const [ready,setReady]=useState(false);const [notice,setNotice]=useState('');const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{try{const raw:unknown=JSON.parse(localStorage.getItem(KEY)||'[]');if(Array.isArray(raw)){const map=new Map<string,number>();raw.forEach(i=>{if(i&&typeof i.id==='string'&&products.some(p=>p.id===i.id)&&Number.isInteger(i.quantity)&&i.quantity>0)map.set(i.id,Math.min(99,(map.get(i.id)||0)+i.quantity));});setItems([...map].map(([id,quantity])=>({id,quantity})));}}catch{/* Navegação privada ou dados inválidos: começar vazio. */}setReady(true);},[]);
 useEffect(()=>{if(ready){try{localStorage.setItem(KEY,JSON.stringify(items));}catch{/* Carrinho continua em memória. */}}},[items,ready]);
 const open=()=>dialog.current?.showModal();
 const add=(id:string)=>{if(!authReady)return;if(!user){location.assign(loginUrl());return;}const product=products.find(p=>p.id===id);if(!product)return;setItems(previous=>{const found=previous.find(i=>i.id===id);return found?previous.map(i=>i.id===id?{...i,quantity:Math.min(99,i.quantity+1)}:i):[...previous,{id,quantity:1}];});setNotice(`${product.name} adicionado à sacola`);open();};
 const rows=items.flatMap(i=>{const product=products.find(p=>p.id===i.id);return product?[{...i,product}]:[];});
 const total=rows.reduce((s,i)=>s+i.quantity*i.product.price,0);const demo=rows.some(i=>i.product.demo);
 const update=(id:string,amount:number)=>setItems(prev=>prev.map(i=>i.id===id?{...i,quantity:Math.min(99,i.quantity+amount)}:i).filter(i=>i.quantity>0));
 const message=`${demo?'Olá! Quero simular um pedido do catálogo de demonstração da Arca Lux. Não é uma compra confirmada.':'Olá! Gostaria de consultar disponibilidade e entrega destes produtos da Arca Lux:'}\n\n${rows.map(i=>`${i.quantity}x ${i.product.name}: ${money(i.quantity*i.product.price)}`).join('\n')}\n\nSubtotal ${demo?'ilustrativo ':''}${money(total)}. Frete não incluído. Podemos conversar?`;
 return <Context.Provider value={{items,count:items.reduce((n,i)=>n+i.quantity,0),add,open}}>{children}<span className="sr-only" role="status">{notice}</span><dialog ref={dialog} className="cart-dialog" aria-labelledby="cart-title" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}><div className="cart-panel"><div className="cart-header"><div><span className="eyebrow">ESCOLHAS COM INTENÇÃO</span><h2 id="cart-title">Sua sacola</h2></div><button className="icon-button" onClick={()=>dialog.current?.close()} aria-label="Fechar sacola"><X/></button></div>{rows.length===0?<div className="cart-empty"><ShoppingBag size={42}/><h3>Um espaço para suas escolhas.</h3><p>Explore a loja e encontre algo que faça sentido para o seu momento.</p><Link className="button primary" href="/loja/" onClick={()=>dialog.current?.close()}>Explorar a loja</Link></div>:<><div className="cart-items">{rows.map(i=><div className="cart-item" key={i.id}><Image src={i.product.image} alt={i.product.name} width={84} height={104}/><div><h3>{i.product.name}</h3><p>{money(i.product.price)} {i.product.demo&&'· exemplo'}</p><div className="quantity"><button disabled={i.quantity<=1} onClick={()=>update(i.id,-1)} aria-label={`Diminuir quantidade de ${i.product.name}`}><Minus size={14}/></button><span aria-label="Quantidade">{i.quantity}</span><button disabled={i.quantity>=99} onClick={()=>update(i.id,1)} aria-label={`Aumentar quantidade de ${i.product.name}`}><Plus size={14}/></button></div></div><button className="icon-button remove" onClick={()=>setItems(prev=>prev.filter(x=>x.id!==i.id))} aria-label={`Remover ${i.product.name}`}><Trash2 size={18}/></button></div>)}</div><div className="cart-summary"><div><span>Subtotal {demo&&'ilustrativo'}</span><strong>{money(total)}</strong></div><p>Frete e disponibilidade a combinar. Nenhum pagamento é feito no site.</p>{demo&&<p className="demo-note">Catálogo de exemplo. Os valores e produtos ainda não representam ofertas reais.</p>}<ProtectedLink className="button primary full" href={whatsapp(message)} target="_blank" rel="noopener noreferrer">{demo?'Simular pedido pelo WhatsApp':'Consultar pedido pelo WhatsApp'}</ProtectedLink><button className="text-button" onClick={()=>dialog.current?.close()}>Continuar explorando</button></div></>}</div></dialog></Context.Provider>;
}
export function AddToCart({product,compact=false}:{product:Product;compact?:boolean}){const {add}=useCart();return <button className={`button ${compact?'soft':'primary'}`} onClick={()=>add(product.id)}><ShoppingBag size={17}/>{compact?'Adicionar':'Adicionar à sacola'}</button>;}
