import type { NextConfig } from 'next';

// Na Vercel (que define VERCEL=1 sozinha), todas as páginas e APIs são servidas pelo servidor do Render.
// O Render roda o servidor ligado o tempo todo (relógio da cobrança das consultas ao vivo).
// BACKEND_URL troca o endereço do Render, se um dia ele mudar.
const RENDER_URL = 'https://chamaopaidesanto.onrender.com';
const backend = (process.env.BACKEND_URL || (process.env.VERCEL ? RENDER_URL : '')).trim().replace(/\/+$/, '');

// Cabeçalhos de segurança enviados pelo servidor (Render). Na Vercel não são repetidos: ela repassa os do Render.
// - CSP: o navegador só carrega scripts, imagens e conexões do próprio site, do Supabase (fotos) e do LiveKit (vídeo).
//   Bloqueia o site dentro de iframes de terceiros (golpe de "clique escondido") e plugins antigos.
// - Permissions-Policy: câmera e microfone só para o próprio site (consultas ao vivo); o resto desligado.
const dev = process.env.NODE_ENV !== 'production';
// Servidor LiveKit próprio (fora do LiveKit Cloud): libera o endereço dele também.
const livekitHost = (() => { try { const u = new URL(process.env.LIVEKIT_URL || ''); return u.hostname.endsWith('.livekit.cloud') ? '' : ` wss://${u.host} https://${u.host}`; } catch { return ''; } })();
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "media-src 'self' blob: https://*.supabase.co",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.livekit.cloud https://*.livekit.cloud${livekitHost}${dev ? ' ws: wss: http://localhost:*' : ''}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "worker-src 'self' blob:",
].join('; ');
const securityHeaders = [
  {key: 'Content-Security-Policy', value: csp},
  {key: 'X-Frame-Options', value: 'DENY'},
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), interest-cohort=()'},
  {key: 'Cross-Origin-Opener-Policy', value: 'same-origin'},
  ...(dev ? [] : [{key: 'Strict-Transport-Security', value: 'max-age=31536000'}]),
];

const nextConfig: NextConfig = {
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  ...(!backend && {
    async headers() {
      return [{source: '/:path*', headers: securityHeaders}];
    },
  }),
  ...(backend && {
    async rewrites() {
      // Duas regras para manter a barra final das páginas (trailingSlash) e não criar redirecionamento em loop.
      return {
        beforeFiles: [
          // A página inicial tem regra própria: na regra abaixo ela viraria "//" e entraria em loop.
          { source: '/', destination: `${backend}/` },
          { source: '/:path+/', destination: `${backend}/:path+/` },
          { source: '/:path*', destination: `${backend}/:path*` },
        ],
        afterFiles: [],
        fallback: [],
      };
    },
  }),
};
export default nextConfig;
