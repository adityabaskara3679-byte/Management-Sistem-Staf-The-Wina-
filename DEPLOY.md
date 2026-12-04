# Panduan Deploy (Tahap 10)

## 1. Simpan kode ke GitHub
```
git init            (lewati jika sudah)
git add .
git status          (pastikan .env TIDAK tampil)
git commit -m "The Wina: semua tahap"
git branch -M main
git remote add origin https://github.com/USERNAME/the-wina-staff.git
git push -u origin main
```
Buat repository **private** di github.com lebih dulu. Opsional: `git checkout -b development` untuk pengembangan.

## 2. Siapkan Supabase
1. SQL Editor: jalankan `supabase/migrations/001` sampai `009` berurutan.
2. Authentication > Providers > Email: untuk pemakaian nyata, aktifkan "Confirm email" (foto profil saat daftar hanya terunggah jika sesi langsung aktif; staf bisa menambah foto di menu Profil).
3. Authentication > URL Configuration: isi **Site URL** dengan alamat Vercel Anda (mis. https://the-wina.vercel.app) dan tambahkan ke Redirect URLs.
4. Database > Replication: pastikan tabel `monitor_ping` dan `notifications` ada di publikasi `supabase_realtime` (migrasi 006 sudah mencoba menambahkannya).

## 3. Deploy ke Vercel
1. vercel.com > Add New > Project > import repository GitHub.
2. Framework: Vite (otomatis). Build command `npm run build`, output `dist`.
3. Environment Variables (Settings > Environment Variables):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_PUBLIC_URL` = alamat Vercel Anda (dipakai pada QR Code tamu)
4. Deploy. Setiap `git push` ke `main` akan memperbarui situs.

## 4. Setelah online
- Buka menu Guest Request > QR Code, lalu cetak ulang QR (alamatnya harus alamat Vercel, bukan localhost).
- Buat akun owner pertama: daftar di /register, lalu jalankan 2 baris bootstrap owner (bagian bawah 001_init.sql) di SQL Editor.
- Jangan pernah memasukkan Service Role Key ke Vercel variabel berawalan `VITE_`.
