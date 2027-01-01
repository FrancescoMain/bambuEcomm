# Stadio di build: installa, genera il client Prisma, compila e toglie le dipendenze di sviluppo.
FROM node:22-slim AS build
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Il postinstall lancia scripts/postinstall.js, quindi gli serve già qui.
COPY package*.json ./
COPY scripts/ scripts/
COPY prisma/ prisma/
RUN npm ci
RUN npx prisma generate
COPY tsconfig.json ./
COPY src/ src/
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts \
    && test -d node_modules/.prisma/client

# Stadio finale: solo ciò che serve a far partire l'API.
# La configurazione è letta da un file montato a parte in /secrets, mai dentro l'immagine.
FROM node:22-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
ENV NODE_ENV=production
USER node
CMD ["node", "--env-file=/secrets/api.env", "dist/server.js"]
