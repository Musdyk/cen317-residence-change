-- AlterTable
ALTER TABLE "Basvuru" ADD COLUMN     "belgeIstegi" TEXT,
ADD COLUMN     "belgeIstegiTarihi" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ImhaKaydi" ADD COLUMN     "bildirim" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ekBelge" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sakinSorusu" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "SakinSorusu" (
    "id" SERIAL NOT NULL,
    "basvuruId" INTEGER,
    "sakinId" INTEGER NOT NULL,
    "bolumId" INTEGER NOT NULL,
    "durum" TEXT NOT NULL DEFAULT 'BEKLIYOR',
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "yanitTarihi" TIMESTAMP(3),

    CONSTRAINT "SakinSorusu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bildirim" (
    "id" SERIAL NOT NULL,
    "kullaniciId" INTEGER NOT NULL,
    "metin" TEXT NOT NULL,
    "baglanti" TEXT,
    "okundu" BOOLEAN NOT NULL DEFAULT false,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bildirim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EkBelge" (
    "id" SERIAL NOT NULL,
    "basvuruId" INTEGER NOT NULL,
    "tur" TEXT NOT NULL,
    "dosyaAdi" TEXT NOT NULL,
    "mimeTuru" TEXT NOT NULL,
    "boyut" INTEGER NOT NULL,
    "icerik" BYTEA NOT NULL,
    "sha256" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EkBelge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SakinSorusu_sakinId_idx" ON "SakinSorusu"("sakinId");

-- CreateIndex
CREATE INDEX "SakinSorusu_basvuruId_idx" ON "SakinSorusu"("basvuruId");

-- CreateIndex
CREATE INDEX "Bildirim_kullaniciId_okundu_idx" ON "Bildirim"("kullaniciId", "okundu");

-- CreateIndex
CREATE INDEX "Bildirim_olusturma_idx" ON "Bildirim"("olusturma");

-- CreateIndex
CREATE INDEX "EkBelge_basvuruId_idx" ON "EkBelge"("basvuruId");

-- AddForeignKey
ALTER TABLE "SakinSorusu" ADD CONSTRAINT "SakinSorusu_basvuruId_fkey" FOREIGN KEY ("basvuruId") REFERENCES "Basvuru"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SakinSorusu" ADD CONSTRAINT "SakinSorusu_sakinId_fkey" FOREIGN KEY ("sakinId") REFERENCES "Kullanici"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SakinSorusu" ADD CONSTRAINT "SakinSorusu_bolumId_fkey" FOREIGN KEY ("bolumId") REFERENCES "BagimsizBolum"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bildirim" ADD CONSTRAINT "Bildirim_kullaniciId_fkey" FOREIGN KEY ("kullaniciId") REFERENCES "Kullanici"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EkBelge" ADD CONSTRAINT "EkBelge_basvuruId_fkey" FOREIGN KEY ("basvuruId") REFERENCES "Basvuru"("id") ON DELETE CASCADE ON UPDATE CASCADE;
