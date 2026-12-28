import type { NextConfig } from 'next';

// Na Vercel (que define VERCEL=1 sozinha), todas as páginas e APIs são servidas pelo servidor do Render.
// As páginas leem dados do disco do servidor (perfis, carteira, presença), que só existe no Render.
// BACKEND_URL troca o endereço do Render, se um dia ele mudar.
const RENDER_URL = 'https://chamaopaidesanto.onrender.com';
const backend = (process.env.BACKEND_URL || (process.env.VERCEL ? RENDER_URL : '')).trim().replace(/\/+$/, '');

const nextConfig: NextConfig = {
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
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
