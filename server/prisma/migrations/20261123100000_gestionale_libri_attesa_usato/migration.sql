-- Attesa dell'usato scelta libro per libro (o «solo usato»): solo colonne nuove, la versione precedente le ignora
ALTER TABLE "SchedaClienteLibro" ADD COLUMN     "attesaUsatoFino" TIMESTAMP(3),
ADD COLUMN     "soloUsato" BOOLEAN NOT NULL DEFAULT false;
