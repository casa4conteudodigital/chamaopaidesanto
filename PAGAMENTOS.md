# Pagamentos: carteira de créditos + Astral 15 (PagBank)

## Como funciona
1. O cliente compra créditos em **/carteira/** (Pix ou cartão, pelo Checkout PagBank).
2. O saldo só entra quando o PagBank confirma o pagamento. O servidor sempre consulta o pedido
   na API do PagBank (`GET /orders/{id}`) e confere o valor; nunca confia no navegador nem no
   conteúdo do webhook.
3. O status chega por três caminhos, qualquer um basta:
   - **webhook** em `/api/webhooks/pagbank/` (a URL vai automaticamente em cada checkout);
   - **retorno à carteira** (`/carteira/?pagamento=ID`; o PagBank não informa o pagamento na URL, então usamos o nosso id);
   - **verificação ao abrir a carteira**: pagamentos pendentes das últimas 6 horas são reconsultados.
4. No **Astral 15**, o pacote de perguntas é pago com o saldo e abre um chat em **/atendimentos/**.
5. O consultor responde cada pergunta em até 24h. Sem resposta, o valor volta ao saldo.
   Perguntas não usadas em 30 dias também voltam ao saldo. (Prazos em `lib/billing-config.ts`.)
6. Reembolso total feito no PagBank retira o crédito automaticamente.

O saldo é a soma de lançamentos imutáveis na tabela `wallet_entries` (valores em centavos).
Cada lançamento tem chave única, então um pagamento nunca é creditado duas vezes.

## Configuração (.env)
| Variável | O que é |
|---|---|
| `PAGBANK_ENV` | `sandbox` (testes, padrão) ou `production` (cobranças reais). |
| `PAGBANK_TOKEN` | Token do vendedor no PagBank (o do sandbox enquanto `PAGBANK_ENV=sandbox`). |
| `PAGBANK_WEBHOOK_TOKEN` | Opcional. Token para validar o `x-authenticity-token` dos webhooks; padrão = `PAGBANK_TOKEN`. |
| `APP_ORIGIN` | Endereço público do site, ex.: `https://chamaopai.com.br`. Usado no retorno e no webhook. |
| `CONSULTANT_ACCOUNTS` | Liga a conta de consultor ao perfil: `pai-vinny=email@dominio.com`. |
| `PAYMENTS_SIMULATE` | `1` simula pagamentos aprovados no desenvolvimento, sem PagBank. Ignorado em produção. |

### Token do sandbox
1. Crie a conta de testes em https://acesso.pagseguro.uol.com.br/sandbox
2. Vá em **Perfis de Integração > Vendedor** e copie o token da seção **Credenciais**.
3. Coloque em `PAGBANK_TOKEN` com `PAGBANK_ENV=sandbox`.

## Testar no sandbox
- **Cartão aprovado:** 4539 6206 5992 2097 (Visa), validade 12/2030, CVV 123.
  **Cartão recusado:** 4929 2918 9838 0766. Outros em https://developer.pagbank.com.br/docs/cartoes-de-teste
- **Pix de teste:** o simulador aprova valores até R$ 100 na hora e entre R$ 100 e R$ 200 em ~5 minutos
  (https://developer.pagbank.com.br/docs/simulador).
- **Webhook no computador local:** o PagBank precisa alcançar o seu servidor. Exponha a porta com um túnel
  (ex.: `ngrok http 3000`) e use o endereço gerado em `APP_ORIGIN`. Sem túnel, o saldo ainda atualiza
  pelo retorno à carteira e pela verificação ao abrir a carteira.
- **Sem PagBank:** `PAYMENTS_SIMULATE=1` e `npm run dev`. Na carteira aparece "Simular pagamento aprovado".

## Ir para produção
Troque `PAGBANK_ENV=production`, use o token da conta real (Conta PagBank > Vendas > Integrações > Gerar token;
gerar um novo token invalida o anterior) e confirme que `APP_ORIGIN` é o domínio público com https.

## Pontos a confirmar no primeiro teste real do sandbox
A documentação do PagBank deixa alguns detalhes em aberto; o código foi escrito para funcionar em qualquer caso:
- se o token do `x-authenticity-token` é o mesmo `PAGBANK_TOKEN` (se não for, preencha `PAGBANK_WEBHOOK_TOKEN`);
- o nome do campo com os pedidos dentro de `GET /checkouts/{id}` (o código procura qualquer pedido `ORDE_...` na resposta);
- como contestações (chargeback) aparecem no JSON; reembolsos totais já são tratados.

## Onde mudar valores
- Pacotes de crédito e bônus: `lib/billing-config.ts` (`creditPackages`).
- Preços do Astral 15: `lib/site.ts` (`packages`), os mesmos exibidos no site.
- Valor por minuto da consulta ao vivo: `lib/billing-config.ts` (`liveRates`, em centavos).
  Saldo mínimo para iniciar, aviso de saldo baixo, tempo de espera do chamado e duração máxima
  ficam no mesmo arquivo.

# Consultas ao vivo (chat, voz e vídeo · LiveKit)

## Como funciona
1. O consultor entra em **/painel/** e liga o botão **Online**. Enquanto a página estiver aberta,
   ele aparece como disponível em **/consultas/** (some sozinho se fechar a página).
2. O cliente escolhe *Consulta ao vivo* → chat, voz ou vídeo → consultor online → **Chamar agora**.
   É preciso saldo para 5 minutos.
3. O consultor recebe o chamado com aviso sonoro e tem 90 s para atender.
4. A cobrança começa só quando **os dois** estão conectados na sala (**/sala/ID/**) e é feita a cada
   minuto iniciado, debitando o saldo. O extrato mostra uma linha por consulta ("… · N min").
5. A consulta termina quando alguém encerra, quando um lado perde a conexão por 45 s, quando o
   saldo acaba (aviso com 2 min de antecedência) ou ao atingir 3 h.

O áudio/vídeo passa pelo LiveKit; o chat é gravado no nosso banco e também enviado em tempo real.
Os tokens do LiveKit valem 15 min e só são emitidos enquanto a consulta está aceita/ativa.

## Configuração
```
LIVEKIT_URL=wss://seu-projeto.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
CONSULTANT_ACCOUNTS=pai-vinny=email-do-consultor@exemplo.com
```
- Sem LiveKit configurado, só a consulta por chat fica disponível.
- `CONSULTANT_ACCOUNTS` liga a conta de consultor (cadastrada pelo site, perfil *Consultor*) ao perfil público.
- Webhook (recomendado): no painel do LiveKit, aponte para `https://SEU_DOMINIO/api/webhooks/livekit/`.
  Assim a cobrança para no mesmo instante em que alguém sai da sala.

## Testar localmente
```
podman run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp docker.io/livekit/livekit-server --dev --bind 0.0.0.0
```
Use `LIVEKIT_URL=ws://localhost:7880`, `LIVEKIT_API_KEY=devkey`, `LIVEKIT_API_SECRET=secret` e
`PAYMENTS_SIMULATE=1` para ter saldo sem passar pelo PagBank. Abra o painel do consultor e a
página de consultas do cliente em navegadores (ou janelas anônimas) diferentes.
