import type {Metadata,Viewport} from 'next';
import Shell from '@/components/shell';
import './globals.css';
import {prefsScript} from '@/components/prefs-script';
export const metadata:Metadata={title:{default:'Chama o Pai — Terreiro virtual',template:'%s | Chama o Pai'},description:'Vídeo passes, biblioteca espiritual, Astral 15, especialistas e conteúdos gratuitos. Acolhimento e conexão com o Terreiro Caboclo Estrela Dourada.',icons:{icon:[{url:'/icon-32.png',sizes:'32x32',type:'image/png'},{url:'/icon-192.png',sizes:'192x192',type:'image/png'},{url:'/icon-512.png',sizes:'512x512',type:'image/png'}],apple:{url:'/apple-touch-icon.png',sizes:'180x180'}}};
export const viewport:Viewport={themeColor:'#201330'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:prefsScript}}/></head><body><Shell>{children}</Shell></body></html>;}
