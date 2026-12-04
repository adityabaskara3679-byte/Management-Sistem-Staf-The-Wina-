-- Tahap 8 + Monitoring Kebersihan + kelengkapan Tahap 3/5/6. Aman dijalankan di atas data lama (tidak menghapus data).

alter table public.missions add column if not exists is_reclean boolean not null default false;
alter table public.notifications add column if not exists dedupe_key text unique;
alter table public.attendance add column if not exists photo_path text;

-- Kamar awal dari jumlah kamar tiap unit (Kamar 1..n)
insert into public.rooms (unit_id, name, area_category)
select u.id, 'Kamar ' || g, 'Guest Room' from public.units u cross join lateral generate_series(1, u.room_count) g
on conflict (unit_id, name) do nothing;

-- ===== Helper =====
create or replace function public.actor_name() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select full_name from public.profiles where id = auth.uid()), 'Staf') $$;
create or replace function public.notify_owners(p_title text, p_body text) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body) select user_id, p_title, p_body from public.user_roles where role = 'owner' $$;
revoke execute on function public.notify_owners(text, text) from public, anon, authenticated;
create or replace function public.mission_staff_names(p_id uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif((select string_agg(pp.full_name, ', ' order by a.joined_at) from public.mission_assignments a join public.profiles pp on pp.id = a.user_id where a.mission_id = p_id), ''),
    (select pp.full_name from public.missions m join public.profiles pp on pp.id = m.assigned_to where m.id = p_id)) $$;
revoke execute on function public.mission_staff_names(uuid) from public, anon;
grant execute on function public.mission_staff_names(uuid) to authenticated;

-- ===== Realtime ping (staf menerima event semua unit tanpa membuka RLS misi) =====
create table if not exists public.monitor_ping (unit_id uuid primary key, pinged_at timestamptz not null default now());
alter table public.monitor_ping enable row level security;
drop policy if exists ping_select on public.monitor_ping;
create policy ping_select on public.monitor_ping for select using (public.is_owner() or public.is_active_staff());
create or replace function public.ping_unit(p_unit uuid) returns void language sql security definer set search_path = public as $$
  insert into public.monitor_ping (unit_id, pinged_at) values (p_unit, now())
  on conflict (unit_id) do update set pinged_at = now() $$;
revoke execute on function public.ping_unit(uuid) from public, anon, authenticated;

create or replace function public.trg_ping_missions() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.ping_unit(coalesce(new.unit_id, old.unit_id)); return null; end $$;
create or replace function public.trg_ping_by_mission() returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select unit_id into u from public.missions where id = coalesce(new.mission_id, old.mission_id);
  if u is not null then perform public.ping_unit(u); end if;
  return null;
end $$;
create or replace function public.trg_ping_rooms() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.ping_unit(coalesce(new.unit_id, old.unit_id));
  update public.units set room_count = (select count(*) from public.rooms where unit_id = coalesce(new.unit_id, old.unit_id))
   where id = coalesce(new.unit_id, old.unit_id);
  return null;
end $$;
create or replace function public.trg_ping_units() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.ping_unit(coalesce(new.id, old.id)); return null; end $$;

drop trigger if exists ping_missions on public.missions;
create trigger ping_missions after insert or update or delete on public.missions for each row execute function public.trg_ping_missions();
drop trigger if exists ping_checklists on public.mission_checklists;
create trigger ping_checklists after insert or update or delete on public.mission_checklists for each row execute function public.trg_ping_by_mission();
drop trigger if exists ping_photos on public.mission_photos;
create trigger ping_photos after insert or delete on public.mission_photos for each row execute function public.trg_ping_by_mission();
drop trigger if exists ping_rooms on public.rooms;
create trigger ping_rooms after insert or update or delete on public.rooms for each row execute function public.trg_ping_rooms();
drop trigger if exists ping_units on public.units;
create trigger ping_units after insert or update or delete on public.units for each row execute function public.trg_ping_units();

do $$ begin alter publication supabase_realtime add table public.monitor_ping; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when others then null; end $$;

-- ===== Akses baca monitoring untuk SEMUA staf aktif (tanpa membuka tulis/administrasi) =====
create or replace function public.can_view_history(p_id uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select public.is_active_staff() and exists (select 1 from public.missions m where m.id = p_id and (m.status = 'completed' or m.room_id is not null)) $$;

create or replace view public.cleaning_history as
select
  m.id as mission_id, m.title, m.job_type, m.area_category, m.mission_type, m.unit_id, u.name as unit_name,
  m.assigned_to as staff_id, coalesce(p.full_name, '-') as staff_name,
  coalesce((select string_agg(pp.full_name, ', ' order by a.joined_at) from public.mission_assignments a
            join public.profiles pp on pp.id = a.user_id where a.mission_id = m.id), '') as team_names,
  m.started_at, m.completed_at, (m.completed_at at time zone 'Asia/Makassar')::date as work_date, m.staff_note,
  (select count(*) from public.mission_photos ph where ph.mission_id = m.id)::int as photo_count,
  m.room_id, rm.name as room_name, m.is_reclean
from public.missions m
join public.units u on u.id = m.unit_id
left join public.rooms rm on rm.id = m.room_id
left join public.profiles p on p.id = m.assigned_to
where m.status = 'completed' and m.completed_at is not null and (public.is_owner() or public.is_active_staff());
revoke all on public.cleaning_history from anon;
grant select on public.cleaning_history to authenticated;

-- ===== Monitoring kebersihan kamar =====
create or replace function public.room_monitoring(p_date date)
returns table (unit_id uuid, unit_name text, room_id uuid, room_name text, status text, mission_id uuid, staff_name text,
  started_at timestamptz, completed_at timestamptz, progress int, staff_note text, photo_count int, is_reclean boolean, mission_status text)
language sql stable security definer set search_path = public as $$
  select u.id, u.name, r.id, r.name, coalesce(x.st, 'not_cleaned'), x.mid, x.staff, x.started_at, x.completed_at,
         x.progress, x.staff_note, coalesce(x.photos, 0), coalesce(x.is_reclean, false), x.mstatus
  from public.rooms r
  join public.units u on u.id = r.unit_id and u.active
  left join lateral (
    select m.id as mid, m.status as mstatus, m.started_at, m.completed_at, m.progress, m.staff_note, m.is_reclean,
      public.mission_staff_names(m.id) as staff,
      (select count(*)::int from public.mission_photos ph where ph.mission_id = m.id) as photos,
      case when m.status in ('in_progress','paused') then 'cleaning'
           when (m.is_reclean and m.status <> 'completed') or m.status = 'revision_required' then 'needs_reclean'
           when m.status = 'completed' then 'cleaned' else 'not_cleaned' end as st
    from public.missions m
    where m.room_id = r.id and m.job_type = 'Room Cleaning' and m.status <> 'cancelled'
      and ((m.created_at at time zone 'Asia/Makassar')::date = p_date
        or (m.completed_at at time zone 'Asia/Makassar')::date = p_date
        or (m.started_at at time zone 'Asia/Makassar')::date = p_date
        or (p_date = (now() at time zone 'Asia/Makassar')::date and m.status not in ('completed','cancelled')))
    order by case when m.status in ('in_progress','paused') then 1
                  when (m.is_reclean and m.status <> 'completed') or m.status = 'revision_required' then 2
                  when m.status = 'completed' then 3 else 4 end,
             coalesce(m.completed_at, m.started_at, m.created_at) desc
    limit 1
  ) x on true
  where public.is_owner() or public.is_active_staff()
  order by u.name, r.name $$;

create or replace function public.monitor_mission(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not (public.is_owner() or public.is_active_staff()) then raise exception 'Tidak diizinkan'; end if;
  select jsonb_build_object('id', m.id, 'title', m.title, 'status', m.status, 'progress', m.progress,
    'started_at', m.started_at, 'completed_at', m.completed_at, 'created_at', m.created_at, 'staff_note', m.staff_note,
    'is_reclean', m.is_reclean, 'revision_reason', m.revision_reason, 'staff', public.mission_staff_names(m.id),
    'checklist', coalesce((select jsonb_agg(jsonb_build_object('label', c.label, 'done', c.done, 'required', c.required) order by c.sort_order)
                           from public.mission_checklists c where c.mission_id = m.id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('kind', ph.kind, 'path', ph.path) order by ph.created_at)
                        from public.mission_photos ph where ph.mission_id = m.id), '[]'::jsonb))
  into r from public.missions m where m.id = p_id;
  return r;
end $$;

create or replace function public.room_history(p_room_id uuid)
returns table (mission_id uuid, title text, status text, is_reclean boolean, staff_name text, started_at timestamptz,
  completed_at timestamptz, created_at timestamptz, staff_note text, photo_count int)
language sql stable security definer set search_path = public as $$
  select m.id, m.title, m.status, m.is_reclean, public.mission_staff_names(m.id), m.started_at, m.completed_at, m.created_at, m.staff_note,
         (select count(*)::int from public.mission_photos ph where ph.mission_id = m.id)
  from public.missions m
  where m.room_id = p_room_id and m.job_type = 'Room Cleaning' and m.status <> 'cancelled'
    and (public.is_owner() or public.is_active_staff())
  order by coalesce(m.completed_at, m.started_at, m.created_at) desc limit 100 $$;

grant execute on function public.room_monitoring(date), public.monitor_mission(uuid), public.room_history(uuid) to authenticated;
revoke execute on function public.room_monitoring(date), public.monitor_mission(uuid), public.room_history(uuid) from anon;

-- Pembersihan ulang (owner) -> membuat misi baru, riwayat lama tidak disentuh
create or replace function public.request_reclean(p_room_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rm public.rooms; mid uuid; v_items jsonb;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into rm from public.rooms where id = p_room_id;
  if rm.id is null then raise exception 'Kamar tidak ditemukan'; end if;
  if exists (select 1 from public.missions m where m.room_id = p_room_id and m.job_type = 'Room Cleaning' and m.status not in ('completed','cancelled'))
    then raise exception 'Kamar ini sudah punya misi pembersihan aktif'; end if;
  select t.items into v_items from public.mission_templates t where t.name = 'Room Cleaning';
  insert into public.missions (title, description, unit_id, room_id, area_category, job_type, priority, mission_type, is_reclean, created_by)
  values ('Pembersihan Ulang - ' || rm.name, p_reason, rm.unit_id, rm.id, 'Guest Room', 'Room Cleaning', 'high', 'open', true, auth.uid())
  returning id into mid;
  insert into public.mission_checklists (mission_id, label, sort_order)
    select mid, t.v, t.i from jsonb_array_elements_text(coalesce(v_items, '["Membersihkan ulang kamar"]'::jsonb)) with ordinality as t(v, i);
  perform public.log_mission(mid, 'created', null, 'available', 0, 0, 'Pembersihan ulang: ' || coalesce(p_reason, '-'));
  insert into public.notifications (user_id, title, body)
    select a.user_id, 'Pembersihan ulang', rm.name from public.staff_unit_access a
    join public.profiles pr on pr.id = a.user_id and pr.status = 'approved' where a.unit_id = rm.unit_id;
  return mid;
end $$;
grant execute on function public.request_reclean(uuid, text) to authenticated;

-- ===== create_mission dengan kamar =====
drop function if exists public.create_mission(text, text, uuid, text, text, text, text, timestamptz, uuid, jsonb);
create or replace function public.create_mission(p_title text, p_description text, p_unit_id uuid, p_area text, p_job_type text,
  p_priority text, p_type text, p_deadline timestamptz, p_assigned_to uuid, p_items jsonb, p_room_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  if p_type = 'assigned' and p_assigned_to is null then raise exception 'Pilih staf untuk misi ini'; end if;
  if p_room_id is not null then
    if not exists (select 1 from public.rooms where id = p_room_id and unit_id = p_unit_id) then raise exception 'Kamar tidak termasuk unit ini'; end if;
    if p_job_type = 'Room Cleaning' and exists (select 1 from public.missions m where m.room_id = p_room_id and m.job_type = 'Room Cleaning'
        and m.status not in ('completed','cancelled')) then raise exception 'Kamar ini sudah punya misi pembersihan aktif'; end if;
  end if;
  insert into public.missions (title, description, unit_id, room_id, area_category, job_type, priority, mission_type, deadline, assigned_to, created_by)
  values (p_title, p_description, p_unit_id, p_room_id, p_area, p_job_type, p_priority, p_type, p_deadline,
          case when p_type = 'assigned' then p_assigned_to end, auth.uid())
  returning id into mid;
  insert into public.mission_checklists (mission_id, label, sort_order)
    select mid, t.v, t.i from jsonb_array_elements_text(coalesce(p_items, '[]'::jsonb)) with ordinality as t(v, i);
  perform public.log_mission(mid, 'created', null, 'available', 0, 0);
  if p_type = 'assigned' then
    insert into public.notifications (user_id, title, body) values (p_assigned_to, 'Misi ditugaskan', p_title);
  else
    insert into public.notifications (user_id, title, body)
      select a.user_id, 'Misi baru', p_title from public.staff_unit_access a
      join public.profiles pr on pr.id = a.user_id and pr.status = 'approved' where a.unit_id = p_unit_id;
  end if;
  return mid;
end $$;
grant execute on function public.create_mission(text, text, uuid, text, text, text, text, timestamptz, uuid, jsonb, uuid) to authenticated;

-- ===== Notifikasi tambahan: diambil, bergabung, dimulai =====
create or replace function public.take_mission(p_mission_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  update public.missions set status = 'accepted', assigned_to = auth.uid(), taken_at = now()
   where id = p_mission_id and status = 'available' and (
     (mission_type = 'open' and exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = missions.unit_id))
     or (mission_type = 'assigned' and assigned_to = auth.uid()))
  returning * into m;
  if m.id is null then raise exception 'Misi tidak tersedia atau sudah diambil'; end if;
  perform public.log_mission(m.id, 'taken', 'available', 'accepted', m.progress, m.progress);
  perform public.notify_owners('Misi diambil', m.title || ' - ' || public.actor_name());
end $$;

create or replace function public.join_mission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  select * into m from public.missions where id = p_id for update;
  if m.id is null or m.mission_type <> 'team' or m.status in ('completed','cancelled') then raise exception 'Misi tim tidak tersedia'; end if;
  if not exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = m.unit_id) then raise exception 'Anda tidak punya akses unit ini'; end if;
  insert into public.mission_assignments (mission_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  if found then
    perform public.log_mission(p_id, 'joined', m.status, m.status, m.progress, m.progress);
    perform public.notify_owners('Staf bergabung', m.title || ' - ' || public.actor_name());
    if m.status = 'available' then
      update public.missions set status = 'accepted', assigned_to = auth.uid(), taken_at = now() where id = p_id;
    end if;
  end if;
end $$;

create or replace function public.start_mission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  select * into m from public.missions where id = p_id for update;
  if m.id is null or not public.is_mission_member(p_id) then raise exception 'Anda bukan anggota misi ini'; end if;
  if m.status not in ('accepted','paused','revision_required') then raise exception 'Misi tidak bisa dimulai dari status %', m.status; end if;
  update public.missions set status = 'in_progress', started_at = coalesce(started_at, now()) where id = p_id;
  perform public.log_mission(p_id, 'started', m.status, 'in_progress', m.progress, m.progress);
  perform public.notify_owners('Misi dimulai', m.title || ' - ' || public.actor_name());
end $$;

-- ===== Pengingat (deadline, terlambat, absensi, check-out); idempotent lewat dedupe_key =====
create or replace function public.generate_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare total int := 0; n int; rules jsonb; st time; en time;
  nowt time := (now() at time zone 'Asia/Makassar')::time; today date := (now() at time zone 'Asia/Makassar')::date;
begin
  select value into rules from public.settings where key = 'work_rules';
  st := coalesce((rules->>'start')::time, '08:00'); en := coalesce((rules->>'end')::time, '17:00');

  insert into public.notifications (user_id, title, body, dedupe_key)
  select x.uid, 'Misi hampir deadline', m.title, 'near:' || m.id || ':' || x.uid
  from public.missions m
  cross join lateral (
    select unnest(array_cat(array[m.assigned_to], array(select user_id from public.mission_assignments where mission_id = m.id))) as uid
    union select user_id from public.user_roles where role = 'owner'
    union select a.user_id from public.staff_unit_access a where m.status = 'available' and a.unit_id = m.unit_id
  ) x
  where m.status not in ('completed','cancelled') and m.deadline is not null and m.deadline > now()
    and m.deadline <= now() + interval '1 hour' and x.uid is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count; total := total + n;

  insert into public.notifications (user_id, title, body, dedupe_key)
  select x.uid, 'Misi terlambat', m.title, 'late:' || m.id || ':' || x.uid
  from public.missions m
  cross join lateral (
    select unnest(array_cat(array[m.assigned_to], array(select user_id from public.mission_assignments where mission_id = m.id))) as uid
    union select user_id from public.user_roles where role = 'owner'
    union select a.user_id from public.staff_unit_access a where m.status = 'available' and a.unit_id = m.unit_id
  ) x
  where m.status not in ('completed','cancelled') and m.deadline is not null and m.deadline < now() and x.uid is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count; total := total + n;

  if nowt >= st + interval '30 minutes' then
    insert into public.notifications (user_id, title, body, dedupe_key)
    select ur.user_id, 'Pengingat absensi', 'Anda belum absen hari ini', 'att:' || ur.user_id || ':' || today
    from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.status = 'approved'
    where ur.role = 'staff' and not exists (select 1 from public.attendance a where a.user_id = ur.user_id and a.work_date = today)
    on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count; total := total + n;
  end if;
  if nowt >= en then
    insert into public.notifications (user_id, title, body, dedupe_key)
    select a.user_id, 'Pengingat check-out', 'Jangan lupa check-out hari ini', 'out:' || a.user_id || ':' || today
    from public.attendance a where a.work_date = today and a.check_in is not null and a.check_out is null
    on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count; total := total + n;
  end if;
  return total;
end $$;
grant execute on function public.generate_reminders() to authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('wina-reminders', '*/10 * * * *', 'select public.generate_reminders()');
exception when others then raise notice 'pg_cron tidak aktif; pengingat dijalankan dari aplikasi (tiap 5 menit saat aplikasi dibuka).';
end $$;

-- ===== Akun: registrasi (tanggal mulai), login username, profil, foto =====
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, username, whatsapp, start_date)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'Tanpa Nama'),
          lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))),
          new.raw_user_meta_data->>'whatsapp', nullif(new.raw_user_meta_data->>'start_date', '')::date);
  insert into public.user_roles (user_id, role) values (new.id, 'staff');
  return new;
end $$;

create or replace function public.login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select u.email::text from public.profiles p join auth.users u on u.id = p.id where p.username = lower(trim(p_username)) $$;
grant execute on function public.login_email(text) to anon, authenticated;

create or replace function public.update_my_profile(p_whatsapp text default null, p_photo_path text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if p_photo_path is not null and p_photo_path not like auth.uid()::text || '/%' then raise exception 'Path foto tidak valid'; end if;
  update public.profiles set whatsapp = coalesce(p_whatsapp, whatsapp), photo_path = coalesce(p_photo_path, photo_path) where id = auth.uid();
end $$;
grant execute on function public.update_my_profile(text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('profile-photos', 'profile-photos', false, 2097152, array['image/jpeg','image/png','image/webp']),
  ('attendance-photos', 'attendance-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy pp_insert on storage.objects for insert to authenticated with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy pp_update on storage.objects for update to authenticated using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy pp_select on storage.objects for select to authenticated using (bucket_id = 'profile-photos'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_owner() or public.is_active_staff()));
create policy ap_insert on storage.objects for insert to authenticated with check (bucket_id = 'attendance-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy ap_select on storage.objects for select to authenticated using (bucket_id = 'attendance-photos'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_owner()));

-- Absensi dengan foto opsional (waktu tetap dari server)
drop function if exists public.attendance_check_in(uuid, text);
create or replace function public.attendance_check_in(p_unit_id uuid, p_note text default null, p_photo_path text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Makassar')::date; nowt time := (now() at time zone 'Asia/Makassar')::time;
  rules jsonb; start_t time; tol int; late boolean; ex public.attendance;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  if not exists (select 1 from public.staff_unit_access where user_id = auth.uid() and unit_id = p_unit_id) then raise exception 'Anda tidak punya akses ke unit ini'; end if;
  if p_photo_path is not null and p_photo_path not like auth.uid()::text || '/%' then raise exception 'Path foto tidak valid'; end if;
  select value into rules from public.settings where key = 'work_rules';
  start_t := coalesce((rules->>'start')::time, '08:00'); tol := coalesce((rules->>'late_tolerance_min')::int, 15);
  late := nowt > start_t + make_interval(mins => tol);
  select * into ex from public.attendance where user_id = auth.uid() and work_date = today;
  if ex.id is not null and ex.check_in is not null then raise exception 'Anda sudah check-in hari ini'; end if;
  insert into public.attendance (user_id, work_date, status, unit_id, check_in, note, is_late, photo_path)
  values (auth.uid(), today, 'working', p_unit_id, now(), p_note, late, p_photo_path)
  on conflict (user_id, work_date) do update
    set status = 'working', unit_id = excluded.unit_id, check_in = now(), note = excluded.note, is_late = excluded.is_late, photo_path = excluded.photo_path;
end $$;
grant execute on function public.attendance_check_in(uuid, text, text) to authenticated;
