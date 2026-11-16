-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "altezzaCm" DECIMAL(6,1),
ADD COLUMN     "larghezzaCm" DECIMAL(6,1),
ADD COLUMN     "lunghezzaCm" DECIMAL(6,1),
ADD COLUMN     "pesoGrammi" INTEGER,
ADD COLUMN     "suTiktok" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TiktokSync" (
    "productId" INTEGER NOT NULL,
    "baseProductId" INTEGER,
    "immagini" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "inviatoAt" TIMESTAMP(3),
    "errore" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TiktokSync_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "BaseOrdineScalato" (
    "orderId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BaseOrdineScalato_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE UNIQUE INDEX "TiktokSync_baseProductId_key" ON "TiktokSync"("baseProductId");

-- AddForeignKey
ALTER TABLE "TiktokSync" ADD CONSTRAINT "TiktokSync_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
