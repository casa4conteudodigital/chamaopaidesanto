import type {Metadata,Viewport} from 'next';
import Shell from '@/components/shell';
import './globals.css';
export const metadata:Metadata={title:{default:'Chama o Pai — Terreiro virtual',template:'%s | Chama o Pai'},description:'Vídeo passes, biblioteca espiritual, Astral 15, especialistas e conteúdos gratuitos. Acolhimento e conexão com o Terreiro Caboclo Estrela Dourada.',icons:{icon:'/favicon.svg'}};
export const viewport:Viewport={themeColor:'#201330'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body><Shell>{children}</Shell></body></html>;}
