# Imagem do site Chama o Pai (Render, Railway, Fly.io ou VPS).
# Os dados ficam no Postgres do Supabase (DATABASE_URL): o servidor não precisa de disco persistente.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
# Esquema do banco: o site cria as tabelas que faltarem ao ligar.
COPY --from=build /app/supabase/migrations ./supabase/migrations
EXPOSE 3000
# Next lê a porta da variável PORT definida pela hospedagem.
CMD ["sh", "-c", "exec node_modules/.bin/next start -p ${PORT:-3000}"]
