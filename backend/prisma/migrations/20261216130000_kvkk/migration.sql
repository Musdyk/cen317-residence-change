-- AlterTable
ALTER TABLE "Kullanici" ADD COLUMN     "aydinlatmaSurumu" TEXT,
ADD COLUMN     "aydinlatmaTarihi" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ErisimKaydi" (
    "id" SERIAL NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "islem" TEXT NOT NULL,
    "takipNo" TEXT,
    "kullaniciId" INTEGER NOT NULL,
    "yapanId" INTEGER,

    CONSTRAINT "ErisimKaydi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VeriTalebi" (
    "id" SERIAL NOT NULL,
    "tur" TEXT NOT NULL,
    "aciklama" TEXT NOT NULL,
    "yanit" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "yanitTarihi" TIMESTAMP(3),
    "kullaniciId" INTEGER NOT NULL,
    "yanitlayanId" INTEGER,

    CONSTRAINT "VeriTalebi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImhaKaydi" (
    "id" SERIAL NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "neden" TEXT NOT NULL,
    "hesap" INTEGER NOT NULL DEFAULT 0,
    "basvuru" INTEGER NOT NULL DEFAULT 0,
    "belge" INTEGER NOT NULL DEFAULT 0,
    "erisimKaydi" INTEGER NOT NULL DEFAULT 0,
    "talep" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ImhaKaydi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ErisimKaydi_kullaniciId_idx" ON "ErisimKaydi"("kullaniciId");

-- CreateIndex
CREATE INDEX "ErisimKaydi_tarih_idx" ON "ErisimKaydi"("tarih");

-- CreateIndex
CREATE INDEX "VeriTalebi_kullaniciId_idx" ON "VeriTalebi"("kullaniciId");

-- AddForeignKey
ALTER TABLE "ErisimKaydi" ADD CONSTRAINT "ErisimKaydi_kullaniciId_fkey" FOREIGN KEY ("kullaniciId") REFERENCES "Kullanici"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ErisimKaydi" ADD CONSTRAINT "ErisimKaydi_yapanId_fkey" FOREIGN KEY ("yapanId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VeriTalebi" ADD CONSTRAINT "VeriTalebi_kullaniciId_fkey" FOREIGN KEY ("kullaniciId") REFERENCES "Kullanici"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VeriTalebi" ADD CONSTRAINT "VeriTalebi_yanitlayanId_fkey" FOREIGN KEY ("yanitlayanId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

