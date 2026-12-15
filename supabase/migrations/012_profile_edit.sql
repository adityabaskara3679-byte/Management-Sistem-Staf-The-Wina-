-- Pengguna (owner maupun staf) dapat mengubah data dirinya sendiri: nama, username, WhatsApp.
-- Status akun dan peran TIDAK bisa diubah lewat fungsi ini. Hanya baris profil milik pemanggil yang disentuh.
create or replace function public.save_my_profile(p_full_name text, p_username text, p_whatsapp text) returns void
language plpgsql security definer set search_path = public as $$
declare
  nm text := trim(coalesce(p_full_name, ''));
  un text := lower(trim(coalesce(p_username, '')));
  wa text := trim(coalesce(p_whatsapp, ''));
  n int;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Nama lengkap harus 2-80 karakter'; end if;
  if un !~ '^[a-z0-9_.]{3,30}$' then raise exception 'Username 3-30 karakter: huruf, angka, titik, atau garis bawah'; end if;
  if wa !~ '^[0-9+()\s-]{8,20}$' then raise exception 'Nomor WhatsApp tidak valid (8-20 karakter: angka dan +)'; end if;
  if exists (select 1 from public.profiles where username = un and id <> auth.uid()) then raise exception 'Username sudah dipakai'; end if;
  begin
    update public.profiles set full_name = nm, username = un, whatsapp = wa where id = auth.uid();
    get diagnostics n = row_count;
  exception when unique_violation then
    raise exception 'Username sudah dipakai';
  end;
  if n = 0 then raise exception 'Profil tidak ditemukan'; end if;
end $$;
grant execute on function public.save_my_profile(text, text, text) to authenticated;
revoke execute on function public.save_my_profile(text, text, text) from anon;
