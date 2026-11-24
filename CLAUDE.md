# CLAUDE.md

E-commerce della **Cartoleria Bambù** (Torre Annunziata): `client/` Next.js, `server/` API
Express + Prisma su Supabase, deploy su Vercel. Checklist di produzione in `docs/DEPLOY.md`.

## Comandi
```bash
# client
cd client && npm run dev        # http://localhost:3000 (Turbopack)
npm run build && npm run start   # build di produzione
npx tsc --noEmit -p .            # typecheck

# server
cd server && npm run dev         # nodemon + ts-node, porta $PORT (default 5000)
npx tsc --noEmit -p .
npm test                         # node --test (non jest)
npx prisma migrate dev           # nuove migrazioni (solo DB locale!)
```
Ambiente locale: Postgres in Docker e `stripe/stripe-mock`; nel server
`STRIPE_MOCK_URL=http://127.0.0.1:12111` fa puntare Stripe al mock. Nel client `.env.local`
con `NEXT_PUBLIC_API_URL`/`API_URL` verso l'API locale.

## Regole che il codice non dice
- **Mai migrazioni contro il database di produzione.** Il `postinstall` del server lancia
  `prisma migrate deploy` solo nei deploy di produzione su Vercel (`VERCEL_ENV=production`),
  quindi le migrazioni restano **additive**: per qualche minuto la versione precedente gira
  sul nuovo schema. I nomi dei campi seguono lo schema esistente (italiano).
- Ogni push su `main` va in produzione: push e deploy solo col via di Francesco.
- **Un solo PrismaClient** (`src/lib/prisma.ts`): non crearne altri.
- I prezzi che arrivano dal browser sono **sempre ignorati**: il carrello si ricalcola sul
  server (`cartPricing.ts`).
- Dopo una modifica dal pannello admin chiama `revalidateStorefront(tags)`, altrimenti il
  negozio pubblico resta in cache.
- Il checkout manda a Stripe solo `metadata.orderId`; il webhook conferma l'ordine in modo
  idempotente.
- I vecchi URL `/product/<id>` fanno redirect 308 a `/product/<id>-<slug>`: non toglierlo.
- Testi dell'interfaccia e commenti in italiano. Nessun segreto nel repository.

## Lavoro con Claude
- Le richieste arrivano spesso di seconda mano dal negozio («lui mi ha chiesto…»): elenchi di
  funzioni e riepiloghi vanno scritti in modo che si possano girare a un titolare non tecnico.
- Il DB locale `bambu` (container `bambu-pg`, porta 54329) lo usa anche Francesco mentre provi:
  niente `pg_restore --clean` né ripristini su `bambu` senza il suo via. Per le prove automatiche
  crea un database a parte nello stesso container (`createdb bambu_prova` + `pg_dump | pg_restore`)
  e punta un'API di prova su un'altra porta.
