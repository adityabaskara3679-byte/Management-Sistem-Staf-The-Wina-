-- 011: (A) Owner Utama + manajemen peran, (B) perbaikan gagal-hapus user di Supabase.
-- Aman dijalankan di atas data lama. Tidak menghapus data. Jalankan SEKALI.

-- (Mandiri) tabel riwayat peran + realtime peran; aman jika migrasi 010 sudah pernah dijalankan
create table if not exists public.role_changes (
  id bigint generated always as identity primary key,
  target_user uuid not null, target_name text,
  old_role text not null check (old_role in ('owner','staff')),
  new_role text not null check (new_role in ('owner','staff')),
  changed_by uuid, changed_by_name text, created_at timestamptz not null default now()
);
alter table public.role_changes enable row level security;
drop policy if exists rc_owner_select on public.role_changes;
create policy rc_owner_select on public.role_changes for select using (public.is_owner());
grant select on public.role_changes to authenticated;
do $$ begin alter publication supabase_realtime add table public.user_roles; exception when others then null; end $$;

-- =====================================================================
-- A. OWNER UTAMA: hanya akun ini yang dapat menentukan siapa yang menjadi Owner/Staf
-- =====================================================================
-- Disimpan di tabel tertutup (tanpa policy) agar email owner tidak terbaca oleh staf lewat Data API.
create table if not exists public.owner_config (key text primary key, value text not null);
alter table public.owner_config enable row level security;
revoke all on public.owner_config from anon, authenticated;
insert into public.owner_config (key, value) values ('primary_owner_email', 'adityabaskara3679@gmail.com')
on conflict (key) do update set value = excluded.value;

-- Pastikan akun tersebut Owner dan disetujui (jika sudah terdaftar)
do $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = 'adityabaskara3679@gmail.com';
  if uid is null then
    raise notice 'Akun adityabaskara3679@gmail.com belum terdaftar. Daftar dulu di aplikasi, lalu jalankan blok DO ini lagi.';
  else
    insert into public.profiles (id, full_name, username, status)
    select uid, 'Owner The Wina', 'owner_' || substr(uid::text, 1, 6), 'approved'
    where not exists (select 1 from public.profiles where id = uid);
    update public.profiles set status = 'approved' where id = uid;
    insert into public.user_roles (user_id, role) values (uid, 'owner')
    on conflict (user_id) do update set role = 'owner';
    raise notice 'Akun adityabaskara3679@gmail.com ditetapkan sebagai Owner Utama.';
  end if;
end $$;

create or replace function public.primary_owner_email() returns text
language sql stable security definer set search_path = public as $$
  select lower(trim(value)) from public.owner_config where key = 'primary_owner_email' $$;

-- Owner Utama = akun ber-email tersebut. Jika akun itu belum ada/bukan owner, semua owner diizinkan (agar tidak terkunci).
create or replace function public.is_primary_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() and (
    exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = public.primary_owner_email())
    or not exists (select 1 from auth.users u join public.user_roles r on r.user_id = u.id and r.role = 'owner'
                   where lower(u.email) = public.primary_owner_email())) $$;
revoke execute on function public.primary_owner_email() from public, anon, authenticated;
revoke execute on function public.is_primary_owner() from public, anon, authenticated;

create or replace function public.owner_console_info() returns table (primary_email text, is_primary boolean)
language sql stable security definer set search_path = public as $$
  select public.primary_owner_email(), public.is_primary_owner() where public.is_owner() $$;

-- Daftar semua akun (dengan email) untuk owner
create or replace function public.admin_list_accounts()
returns table (id uuid, email text, full_name text, username text, whatsapp text, status text, start_date date,
  role text, email_confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, u.email::text, p.full_name, p.username, p.whatsapp, p.status, p.start_date, coalesce(r.role, 'staff'),
         u.email_confirmed_at is not null, p.created_at, u.last_sign_in_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.user_roles r on r.user_id = p.id
  where public.is_owner()
  order by p.created_at desc $$;
grant execute on function public.owner_console_info(), public.admin_list_accounts() to authenticated;
revoke execute on function public.owner_console_info(), public.admin_list_accounts() from anon;

-- Ubah peran: HANYA Owner Utama
create or replace function public.set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; pr public.profiles; owners int; tgt_email text;
begin
  if not public.is_owner() then raise exception 'Hanya owner yang dapat mengubah peran akun'; end if;
  if not public.is_primary_owner() then raise exception 'Hanya Owner Utama (%) yang dapat mengubah peran akun', public.primary_owner_email(); end if;
  if p_role not in ('owner','staff') then raise exception 'Peran tidak valid'; end if;
  select * into pr from public.profiles where id = p_user;
  if pr.id is null then raise exception 'Akun tidak ditemukan'; end if;

  perform 1 from public.user_roles where role = 'owner' for update;
  select role into cur from public.user_roles where user_id = p_user;
  cur := coalesce(cur, 'staff');
  if cur = p_role then raise exception 'Akun ini sudah berperan sebagai %', p_role; end if;
  select lower(email) into tgt_email from auth.users where id = p_user;

  if p_role = 'owner' and pr.status <> 'approved' then
    raise exception 'Hanya akun yang sudah disetujui yang bisa dijadikan owner';
  end if;
  if p_role = 'staff' then
    if tgt_email = public.primary_owner_email() then raise exception 'Akun Owner Utama tidak bisa diturunkan'; end if;
    if p_user = auth.uid() then raise exception 'Anda tidak bisa menurunkan peran akun sendiri'; end if;
    select count(*) into owners from public.user_roles where role = 'owner';
    if owners <= 1 then raise exception 'Minimal harus ada satu owner'; end if;
  end if;

  insert into public.user_roles (user_id, role) values (p_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
  insert into public.role_changes (target_user, target_name, old_role, new_role, changed_by, changed_by_name)
  values (p_user, pr.full_name, cur, p_role, auth.uid(), public.actor_name());
  insert into public.notifications (user_id, title, body)
  values (p_user, 'Peran akun diubah', case when p_role = 'owner' then 'Akun Anda sekarang Owner.' else 'Akun Anda sekarang Staf.' end);
end $$;
grant execute on function public.set_user_role(uuid, text) to authenticated;

-- =====================================================================
-- B. PERBAIKAN: "Database error deleting user" di Supabase
-- Penyebab: banyak tabel (misi, laporan, penggajian, dll.) menunjuk ke auth.users TANPA aturan hapus,
-- sehingga Postgres menolak menghapus akun yang pernah punya data. Solusi: akun boleh dihapus, data riwayat
-- tetap ada (referensi akun menjadi kosong) dan nama pelakunya disimpan sebagai salinan.
-- =====================================================================
alter table public.payroll_runs add column if not exists user_name text;
alter table public.payroll_commissions add column if not exists user_name text;
alter table public.mission_reports add column if not exists reporter_name text;
alter table public.cleaning_requests add column if not exists requester_name text;
alter table public.missions add column if not exists assigned_name text;

-- Ubah semua FK ke auth.users yang berupa NO ACTION/RESTRICT menjadi ON DELETE SET NULL
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as notnull
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.confdeltype in ('a', 'r') and c.connamespace = 'public'::regnamespace
  loop
    if r.notnull then execute format('alter table %s alter column %I drop not null', r.tbl, r.col); end if;
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references auth.users(id) on delete set null', r.tbl, r.conname, r.col);
    raise notice 'FK diperbaiki: %.% ', r.tbl, r.col;
  end loop;
end $$;

-- Dijalankan tepat sebelum akun dihapus: pengaman owner, simpan nama, rapikan misi yang belum selesai
create or replace function public.trg_before_user_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text; owners int; n int;
begin
  if exists (select 1 from public.user_roles where user_id = old.id and role = 'owner') then
    if lower(coalesce(old.email, '')) = coalesce(public.primary_owner_email(), '') then
      raise exception 'Akun Owner Utama tidak boleh dihapus';
    end if;
    select count(*) into owners from public.user_roles where role = 'owner';
    if owners <= 1 then raise exception 'Tidak bisa menghapus owner terakhir. Jadikan akun lain Owner terlebih dahulu.'; end if;
  end if;

  select full_name into nm from public.profiles where id = old.id;
  nm := coalesce(nm, old.email, 'Akun dihapus');

  update public.payroll_runs set user_name = coalesce(user_name, nm) where user_id = old.id;
  update public.payroll_commissions set user_name = coalesce(user_name, nm) where user_id = old.id;
  update public.mission_reports set reporter_name = coalesce(reporter_name, nm) where reporter_id = old.id;
  update public.cleaning_requests set requester_name = coalesce(requester_name, nm) where requested_by = old.id;
  update public.cleaning_requests set status = 'cancelled', decided_at = now(), owner_note = 'Akun pengaju dihapus'
   where requested_by = old.id and status = 'pending';
  update public.missions set assigned_name = coalesce(assigned_name, nm) where assigned_to = old.id;

  -- Misi belum selesai milik akun ini: misi Assigned dibatalkan; misi Open/Team dikembalikan ke daftar Tersedia
  insert into public.mission_history (mission_id, user_id, action, old_status, new_status, old_progress, new_progress, note)
  select m.id, null, 'account_deleted', m.status, case when m.mission_type = 'assigned' then 'cancelled' else 'available' end,
         m.progress, m.progress, 'Akun ' || nm || ' dihapus'
  from public.missions m
  where m.assigned_to = old.id and m.status in ('available','accepted','in_progress','paused','revision_required');
  update public.missions set status = case when mission_type = 'assigned' then 'cancelled' else 'available' end, taken_at = null
   where assigned_to = old.id and status in ('available','accepted','in_progress','paused','revision_required');
  get diagnostics n = row_count;
  if n > 0 then
    perform public.notify_owners('Akun dihapus', nm || ': ' || n || ' misi belum selesai dikembalikan ke daftar atau dibatalkan');
  end if;
  return old;
end $$;
drop trigger if exists before_user_delete on auth.users;
create trigger before_user_delete before delete on auth.users for each row execute function public.trg_before_user_delete();

-- Nama staf pada misi/histori tetap tampil walau akunnya sudah dihapus
create or replace function public.mission_staff_names(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif((select string_agg(pp.full_name, ', ' order by a.joined_at) from public.mission_assignments a
            join public.profiles pp on pp.id = a.user_id where a.mission_id = p_id), ''),
    (select pp.full_name from public.missions m join public.profiles pp on pp.id = m.assigned_to where m.id = p_id),
    (select m.assigned_name from public.missions m where m.id = p_id)) $$;

create or replace view public.cleaning_history as
select
  m.id as mission_id, m.title, m.job_type, m.area_category, m.mission_type, m.unit_id, u.name as unit_name,
  m.assigned_to as staff_id, coalesce(p.full_name, m.assigned_name, '-') as staff_name,
  coalesce((select string_agg(pp.full_name, ', ' order by a.joined_at) from public.mission_assignments a
            join public.profiles pp on pp.id = a.user_id where a.mission_id = m.id), '') as team_names,
  m.started_at, m.completed_at, (m.completed_at at time zone 'Asia/Makassar')::date as work_date, m.staff_note,
  (select count(*) from public.mission_photos ph where ph.mission_id = m.id)::int as photo_count,
  m.room_id, rm.name as room_name, m.is_reclean,
  coalesce((select string_agg(c.label, ', ' order by c.sort_order) from public.mission_checklists c
            where c.mission_id = m.id and not c.required and c.done), '') as extras_done,
  (select count(*)::int from public.mission_checklists c where c.mission_id = m.id and not c.required) as extras_count
from public.missions m
join public.units u on u.id = m.unit_id
left join public.rooms rm on rm.id = m.room_id
left join public.profiles p on p.id = m.assigned_to
where m.status = 'completed' and m.completed_at is not null and (public.is_owner() or public.is_active_staff());
revoke all on public.cleaning_history from anon;
grant select on public.cleaning_history to authenticated;
