import Image from 'next/image';
import {ArrowUpRight, HeartHandshake} from 'lucide-react';
import {whatsapp} from '@/lib/site';

const donationPhotos = [
	{
		file: 'WhatsApp Image 2026-10-31 at 11.20.09.jpeg',
		alt: 'Crianças e famílias reunidas na comemoração da comunidade',
	},
	{
		file: 'WhatsApp Image 2026-10-31 at 11.20.09 (1).jpeg',
		alt: 'Crianças reunidas diante do bolo decorado',
	},
	{
		file: 'WhatsApp Image 2026-10-31 at 11.20.10 (1).jpeg',
		alt: 'Crianças participam da festa sob balões coloridos',
	},
	{
		file: 'WhatsApp Image 2026-10-31 at 11.20.10 (2).jpeg',
		alt: 'Integrante da comunidade ao lado de uma criança e do bolo',
	},
	{
		file: 'WhatsApp Image 2026-10-31 at 11.20.12.jpeg',
		alt: 'Equipe e famílias celebram juntas a ação comunitária',
	},
];

export default function Donations() {
	return (
		<section className="container section donation-section" id="doacoes" aria-labelledby="donation-heading">
			<div className="donation-copy">
				<p className="eyebrow"><HeartHandshake size={20} aria-hidden="true" /> AÇÕES DA COMUNIDADE</p>
				<h2 id="donation-heading">Um gesto de carinho pode transformar <em>um dia inteiro.</em></h2>
				<p className="donation-intro">Veja um pouco de uma das nossas ações. Quer contribuir com as próximas iniciativas? Converse com a equipe.</p>
				<a className="button primary" href={whatsapp('Olá! Quero contribuir com as ações para crianças. Como posso ajudar?')} target="_blank" rel="noopener noreferrer">
					Quero ajudar <ArrowUpRight size={18} />
				</a>
			</div>
			<div className="donation-video">
				<video controls playsInline preload="metadata" aria-label="Vídeo da campanha de doações de presentes para crianças" poster="/assets/doacoes-poster.jpg">
					<source src="/videos/doacoes-criancas.mp4" type="video/mp4" />
					Seu navegador não suporta vídeo. <a href="/videos/doacoes-criancas.mp4">Abrir vídeo da campanha</a>
				</video>
			</div>
			<div className="donation-gallery" role="group" aria-labelledby="donation-gallery-heading">
				<div className="donation-gallery-heading">
					<div>
						<p className="eyebrow">UM DIA DE CELEBRAÇÃO</p>
						<h3 id="donation-gallery-heading">Afeto que se compartilha.</h3>
					</div>
					<span>31 de outubro de 2026</span>
				</div>
				{donationPhotos.map((photo, index) => (
					<figure className={`donation-photo${index === 0 ? ' donation-photo-featured' : ''}`} key={photo.file}>
						<Image
							src={`/donations/${encodeURIComponent(photo.file)}`}
							alt={photo.alt}
							fill
							priority={index === 0}
							sizes={index === 0 ? '(max-width: 700px) 90vw, 44vw' : '(max-width: 700px) 44vw, 22vw'}
						/>
					</figure>
				))}
			</div>
		</section>
	);
}
