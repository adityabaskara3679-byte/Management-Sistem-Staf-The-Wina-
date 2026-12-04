-- Izin akses tabel untuk pengguna login (Data API). Tanpa ini, tabel baru bisa terbaca kosong / "permission denied".
-- Keamanan baris tetap dijaga RLS (semua tabel sudah RLS-enabled; tabel tanpa policy tulis tetap tertutup untuk staf).
-- Sengaja TIDAK memberi grant ke 'anon' dan TIDAK menyentuh izin fungsi (fungsi internal tetap tertutup).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
