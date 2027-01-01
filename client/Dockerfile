# Stadio di build: l'indirizzo dell'API entra nel sito in fase di build.
FROM node:22-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_META_PIXEL_ID
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_META_PIXEL_ID=$NEXT_PUBLIC_META_PIXEL_ID
ENV HOSTING=google
# Senza indirizzo il sito userebbe quello predefinito dell'API.
RUN test -n "$NEXT_PUBLIC_API_URL" \
    || { echo "Errore: manca NEXT_PUBLIC_API_URL (usa --build-arg NEXT_PUBLIC_API_URL=<indirizzo dell'API, con /api>)" >&2; exit 1; }
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stadio finale: solo il server standalone e i file statici.
# REVALIDATE_SECRET arriva solo in esecuzione, mai dentro l'immagine.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOSTING=google HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
CMD ["node", "server.js"]
