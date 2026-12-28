'use client';
import {useEffect, useState} from 'react';
import {usePathname} from 'next/navigation';
import {MessageCircle} from 'lucide-react';
import {whatsapp} from '@/lib/site';

export const vinnyWhatsapp = whatsapp('Olá, Pai Vinny! Vim pelo site Chama o Pai e gostaria de conversar.');

/** Botão fixo no canto da tela para falar com o Pai Vinny no WhatsApp (some dentro da sala de consulta). */
export default function WhatsappFloat() {
  const path = usePathname();
  // Enquanto o botão do WhatsApp abaixo da foto (página inicial) estiver na tela, o fixo se esconde para não ficar duplicado.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const cta = document.querySelector('.whatsapp-cta');
    if (!cta) { setHidden(false); return; }
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), {threshold: .1});
    io.observe(cta);
    return () => io.disconnect();
  }, [path]);
  if (path?.startsWith('/sala/')) return null;
  return <a className={`wa-float${hidden ? ' is-hidden' : ''}`} aria-hidden={hidden || undefined} tabIndex={hidden ? -1 : undefined} href={vinnyWhatsapp} target="_blank" rel="noopener noreferrer" aria-label="Falar com o Pai Vinny no WhatsApp (abre em nova aba)">
    <MessageCircle aria-hidden="true"/><span>Fale com o Pai Vinny</span>
  </a>;
}
