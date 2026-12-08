# The Wina Staff & Mission Management System

## Menjalankan
1. `npm install`
2. Salin `.env.example` menjadi `.env`, isi URL dan anon key dari Supabase (Project Settings > API).
3. Di Supabase Dashboard > SQL Editor, tempel dan jalankan isi `supabase/migrations/001_init.sql`.
4. `npm run dev` lalu buka http://localhost:5173
5. Daftar akun pertama di /register, lalu jalankan 2 baris bootstrap owner di bagian bawah file SQL (ganti email).
6. Di Supabase Auth > Providers > Email, matikan "Confirm email" selama pengembangan agar login langsung bisa.

## Status
Semua tahap (1-10) + laporan misi, reset 72 jam, pengajuan pembersihan, penggajian. Jalankan migration 001-010 berurutan, lalu npm install. Lihat DEPLOY.md.
Reset data (akun tetap): supabase/maintenance/reset_data_keep_accounts.sql
Belum ada: absensi, pembuatan misi oleh owner, checklist, foto, guest QR, notifikasi, laporan.

## Reset password
Di Supabase: Authentication > URL Configuration, tambahkan `http://localhost:5173/**` ke Redirect URLs
(dan alamat produksi Anda nanti). Tanpa ini, tautan reset di email tidak akan berfungsi.
