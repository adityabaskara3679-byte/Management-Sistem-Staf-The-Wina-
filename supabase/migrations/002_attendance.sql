-- Tahap 5: absensi + aturan jam kerja. Waktu dicatat server (Asia/Makassar).
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
create policy settings_select on public.settings for select using (public.is_owner() or public.is_active_staff());
create policy settings_owner_all on public.settings for all using (public.is_owner()) with check (public.is_owner());
insert into public.settings (key, value) values
  ('work_rules', '{"start":"08:00","end":"17:00","late_tolerance_min":15}')
on conflict (key) do nothing;

alter table public.attendance add column if not exists is_late boolean not null default false;

-- Staf tidak boleh menulis absensi langsung (waktu bisa dimanipulasi); hanya lewat fungsi di bawah.
drop policy if exists att_insert on public.attendance;
drop policy if exists att_update on public.attendance;
create policy att_owner_update on public.attendance for update using (public.is_owner());

create or replace function public.attendance_check_in(p_unit_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Makassar')::date;
  nowt time := (now() at time zone 'Asia/Makassar')::time;
  rules jsonb; start_t time; tol int; late boolean; ex public.attendance;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  if not exists (select 1 from public.staff_unit_access where user_id = auth.uid() and unit_id = p_unit_id)
    then raise exception 'Anda tidak punya akses ke unit ini'; end if;
  select value into rules from public.settings where key = 'work_rules';
  start_t := coalesce((rules->>'start')::time, '08:00');
  tol := coalesce((rules->>'late_tolerance_min')::int, 15);
  late := nowt > start_t + make_interval(mins => tol);
  select * into ex from public.attendance where user_id = auth.uid() and work_date = today;
  if ex.id is not null and ex.check_in is not null then raise exception 'Anda sudah check-in hari ini'; end if;
  insert into public.attendance (user_id, work_date, status, unit_id, check_in, note, is_late)
  values (auth.uid(), today, 'working', p_unit_id, now(), p_note, late)
  on conflict (user_id, work_date) do update
    set status = 'working', unit_id = excluded.unit_id, check_in = now(), note = excluded.note, is_late = excluded.is_late;
end $$;

create or replace function public.attendance_check_out()
returns void language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Makassar')::date; n int;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  update public.attendance set check_out = now()
   where user_id = auth.uid() and work_date = today and check_in is not null and check_out is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Belum check-in atau sudah check-out'; end if;
end $$;

create or replace function public.attendance_set_status(p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Makassar')::date; ex public.attendance;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  if p_status not in ('off','izin','sick','emergency') then raise exception 'Status tidak valid'; end if;
  select * into ex from public.attendance where user_id = auth.uid() and work_date = today;
  if ex.id is not null and ex.check_in is not null then raise exception 'Sudah check-in, status tidak bisa diubah'; end if;
  insert into public.attendance (user_id, work_date, status, note)
  values (auth.uid(), today, p_status, p_note)
  on conflict (user_id, work_date) do update set status = excluded.status, note = excluded.note, unit_id = null, is_late = false;
end $$;

grant execute on function public.attendance_check_in(uuid, text) to authenticated;
grant execute on function public.attendance_check_out() to authenticated;
grant execute on function public.attendance_set_status(text, text) to authenticated;
