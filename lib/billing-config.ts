// Valores de cobrança compartilhados entre o navegador e o servidor.
// Todos os valores monetários estão em CENTAVOS (inteiros) para evitar erros de arredondamento.
import {packages} from './site';

// Pacotes de créditos vendidos pelo PagBank. Ajuste valores e bônus aqui.
export const creditPackages = [
  {id: 'c30', amount: 3000, bonus: 0, label: 'Para começar'},
  {id: 'c50', amount: 5000, bonus: 500, label: 'Mais escolhido'},
  {id: 'c100', amount: 10000, bonus: 1500, label: 'Melhor valor'},
] as const;
export type CreditPackage = (typeof creditPackages)[number];

// Pacotes do Astral 15, derivados de lib/site.ts (fonte única dos preços exibidos no site).
export const questionPackages = packages.map(p => ({count: p.count, price: Math.round(p.price * 100), name: p.name}));

// Prazo para o consultor responder cada pergunta; sem resposta, o valor volta ao saldo.
export const ANSWER_DEADLINE_HOURS = 24;
// Prazo para o cliente usar as perguntas compradas; perguntas não usadas voltam ao saldo.
export const ORDER_VALID_DAYS = 30;

export const QUESTION_MAX = 1000;
export const ANSWER_MAX = 4000;

export const cents = (value: number) =>
  new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format(value / 100);

// ---------- Consultas ao vivo (fase 2) ----------
// Preço único por minuto da plataforma, em centavos (VALOR PROVISÓRIO: defina o preço real aqui).
export const LIVE_RATE = 300; // R$ 3,00 por minuto
// Exceções por consultor (opcional). Quem não está aqui cobra o preço único acima.
export const liveRates: Record<string, number> = {};
export const rateFor = (slug: string) => liveRates[slug] ?? LIVE_RATE;
// Saldo mínimo para iniciar, em minutos do consultor escolhido.
export const LIVE_MIN_START_MINUTES = 5;
// Aviso de saldo baixo quando restarem estes minutos.
export const LIVE_LOW_BALANCE_MINUTES = 2;
// Tempo para o consultor aceitar o chamado.
export const LIVE_REQUEST_TIMEOUT_S = 90;
// Duração máxima de uma consulta, por segurança.
export const LIVE_MAX_MINUTES = 180;

export const liveModes = [
  {id: 'chat', label: 'Chat', text: 'Conversa por mensagens, em tempo real.'},
  {id: 'voz', label: 'Voz', text: 'Chamada de áudio, com chat ao lado.'},
  {id: 'video', label: 'Vídeo', text: 'Chamada com câmera, áudio e chat.'},
] as const;
export type LiveMode = (typeof liveModes)[number]['id'];
