# İkametgâh Adres Değişikliği Sistemi: sunucu ve ön yüz tek imajda.
# Kullanım (repo kökünde): docker compose up --build   →  http://localhost:3000
FROM node:22-bookworm-slim

# Prisma'nın veritabanı motoru OpenSSL ister.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci

COPY backend backend
COPY *.html ./
COPY css css
COPY js js
RUN cd backend && npx prisma generate

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
WORKDIR /app/backend
# Tabloları kurar, veritabanı boşsa örnek veriyi yükler, sunucuyu başlatır.
CMD ["node", "scripts/docker-baslat.js"]
