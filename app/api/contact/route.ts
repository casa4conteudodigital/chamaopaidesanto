import {NextResponse} from 'next/server';
import {currentUser,checkOrigin} from '@/lib/auth-server';
export const runtime='nodejs';
export async function POST(req:Request){try{checkOrigin(req);if(!await currentUser())return NextResponse.json({error:'Entre para continuar.'},{status:401});const {url}=await req.json();const u=new URL(url);if(u.origin!=='https://wa.me'||!/^\/\d+$/.test(u.pathname)||url.length>12000)throw new Error('Contato inválido.');return NextResponse.json({url:u.href});}catch{return NextResponse.json({error:'Não foi possível abrir o contato.'},{status:400});}}
