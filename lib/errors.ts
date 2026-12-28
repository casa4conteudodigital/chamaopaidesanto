/** Erro com mensagem que pode ser mostrada ao usuário e o status HTTP da resposta. */
export class BillingError extends Error {
  constructor(message: string, public status = 400, public code?: string) { super(message); }
}
