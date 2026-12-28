// Opções e limites do perfil público do consultor (usado no navegador e no servidor).

/** Com o que o consultor trabalha (aparece abaixo do nome). */
export const roleOptions = [
  'Pai de santo', 'Mãe de santo', 'Babalorixá', 'Ialorixá', 'Sacerdote de Umbanda', 'Sacerdotisa de Umbanda',
  'Astrólogo(a)', 'Tarólogo(a)', 'Cartomante', 'Numerólogo(a)', 'Terapeuta holístico(a)',
] as const;

/** Especialidades (também são as modalidades que o cliente escolhe ao iniciar a consulta). */
export const specialtyOptions = [
  'Tarot', 'Baralho Cigano', 'Búzios', 'Astrologia', 'Mapa astral', 'Numerologia', 'Runas', 'Oráculo dos Orixás',
  'Leitura de cartas', 'Mesa radiônica', 'Reiki', 'Orientação espiritual',
] as const;

export const PROFILE_LIMITS = {
  name: [3, 60], title: [0, 90], bio: [20, 180], about: [80, 3000], languages: [0, 80],
  roles: 4, specialties: 8, imageBytes: 8 * 1024 * 1024,
} as const;

export type ProfileStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'hidden';
export const statusLabel: Record<ProfileStatus, string> = {
  draft: 'Rascunho', pending: 'Em análise pela equipe', approved: 'Publicado', rejected: 'Precisa de ajustes', hidden: 'Oculto pela equipe',
};

export type PresenceStats = {
  since: number | null;        // primeiro dia na plataforma (ms)
  hours30: number;             // horas online nos últimos 30 dias
  activeDays30: number;        // dias com presença nos últimos 30 dias
  periods: {label: string; range: string; share: number}[]; // % do tempo online por período do dia
  weekdays: {label: string; share: number}[];               // % do tempo online por dia da semana
  usual: string | null;        // resumo: "Noite · seg, qua e sex"
};
