# TravelSlot — API Rakum

Platform pengecekan kuota destinasi wisata berbasis web/PWA dan REST API.

> Status: V6 development preview. Source code lengkap belum diunggah. Belum siap produksi.

## Arsitektur

- Frontend: React 19, Vite 6, PWA.
- Backend: Node.js 22, Fastify 5, JWT, Argon2.
- Database: MariaDB; cache: Redis.
- Katalog: kategori → kawasan → destinasi → loket.
- API sumber: konfigurasi kategori atau adapter khusus destinasi.
- Kuota: on-demand per bulan, tanpa polling otomatis.

## Struktur paket V6

```text
backend/       REST API, adapter, pengujian
frontend/      React, PWA, admin, API playground
docs/          Referensi API dan hasil pengujian
schema.sql     Skema database awal
```

## Instalasi setelah source code tersedia

Gunakan database MariaDB baru, Redis, dan Node.js 22. Impor `schema.sql` sekali. Salin `backend/.env.example` menjadi `.env` dan isi kredensial lokal. Jalankan `npm install` pada backend dan frontend. Backend: `npm start`. Frontend: `npm run dev` atau `npm run build`.

## REST API

Prefix `/api/v1`. Bearer JWT atau API key sesuai endpoint. Contoh: `GET /api/v1/quota?counter=1&month=2027-01`. Dokumentasi lengkap direncanakan di `docs/API.md`.

## Keamanan dan batasan

Jangan commit `.env`, password, token, API key atau data pelanggan. Sumber eksternal default nonaktif hingga izin dan kontrak API diverifikasi. Pengujian lokal adapter bukan bukti koneksi live. Build frontend, integrasi MariaDB/Redis, QRIS, 2FA, dan pengujian end-to-end masih perlu diselesaikan.
