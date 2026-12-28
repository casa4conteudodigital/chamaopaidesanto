// Requisitos da senha de cadastro (usados na tela de login e conferidos de novo no servidor).
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const passwordRules = [
  {id: 'length', label: `Pelo menos ${PASSWORD_MIN} caracteres`, test: (p: string) => p.length >= PASSWORD_MIN},
  {id: 'upper', label: 'Uma letra maiúscula (A–Z)', test: (p: string) => /\p{Lu}/u.test(p)},
  {id: 'lower', label: 'Uma letra minúscula (a–z)', test: (p: string) => /\p{Ll}/u.test(p)},
  {id: 'number', label: 'Um número (0–9)', test: (p: string) => /\p{N}/u.test(p)},
  {id: 'symbol', label: 'Um símbolo, como ! @ # $ % & *', test: (p: string) => /[^\p{L}\p{N}\s]/u.test(p)},
] as const;

/** Requisitos que a senha ainda não cumpre. */
export const missingRules = (p: string) => passwordRules.filter(r => !r.test(p));
