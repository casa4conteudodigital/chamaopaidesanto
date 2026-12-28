# Imagem do site Chama o Pai para hospedagem com disco persistente (Railway, Render, Fly.io ou VPS).
# O banco local (carteira, pedidos e consultas ao vivo) fica em /data: monte um volume nesse caminho.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    AUTH_DATA_DIR=/data \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
RUN mkdir -p /data
EXPOSE 3000
# Next lê a porta da variável PORT definida pela hospedagem.
CMD ["sh", "-c", "exec node_modules/.bin/next start -p ${PORT:-3000}"]
