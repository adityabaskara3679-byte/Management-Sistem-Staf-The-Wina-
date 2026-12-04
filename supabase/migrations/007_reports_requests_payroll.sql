-- Laporan misi, reset kebersihan 72 jam, pengajuan pembersihan, penggajian. Aman di atas data lama; tidak menghapus data.
-- Semua perubahan oleh staf lewat fungsi; tabel gaji hanya dapat diakses owner.

insert into public.settings (key, value) values ('cleaning_reset_hours', '72') on conflict (key) do nothing;

-- ===== Bucket foto laporan/pengajuan (privat) dan bukti pembayaran (owner saja) =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('report-photos', 'report-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('payroll-proofs', 'payroll-proofs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
create policy rph_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy rph_select on storage.objects for select to authenticated
  using (bucket_id = 'report-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_owner()));
create policy pay_insert on storage.objects for insert to authenticated with check (bucket_id = 'payroll-proofs' and public.is_owner());
create policy pay_select on storage.objects for select to authenticated using (bucket_id = 'payroll-proofs' and public.is_owner());

-- =====================================================================
-- 1. LAPORAN MISI STAF
-- =====================================================================
create table public.mission_reports (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete restrict,
  reporter_id uuid not null references auth.users(id),
  unit_id uuid not null references public.units(id),
  reason text not null,
  details text check (char_length(details) <= 1000),
  photo_path text,
  progress_snapshot int not null default 0,
  mission_status_snapshot text not null,
  status text not null default 'reported' check (status in ('reported','in_progress','resolved')),
  owner_note text,
  handled_by uuid references auth.users(id),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.mission_reports (mission_id);
create index on public.mission_reports (status, created_at desc);
alter table public.mission_reports enable row level security;
create policy mr_select on public.mission_reports for select using (public.is_owner() or reporter_id = auth.uid());

create or replace function public.report_mission(p_mission_id uuid, p_reason text, p_details text default null, p_photo_path text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare m public.missions; rid uuid;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  select * into m from public.missions where id = p_mission_id;
  if m.id is null or not public.is_mission_member(p_mission_id) then raise exception 'Anda bukan anggota misi ini'; end if;
  if m.status in ('completed','cancelled','available') then raise exception 'Misi berstatus % tidak bisa dilaporkan', m.status; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Alasan laporan wajib diisi'; end if;
  if p_photo_path is not null and p_photo_path not like auth.uid()::text || '/%' then raise exception 'Path foto tidak valid'; end if;
  if exists (select 1 from public.mission_reports where mission_id = p_mission_id and reporter_id = auth.uid()
             and reason = p_reason and created_at > now() - interval '1 minute') then
    raise exception 'Laporan yang sama baru saja dikirim';
  end if;
  insert into public.mission_reports (mission_id, reporter_id, unit_id, reason, details, photo_path, progress_snapshot, mission_status_snapshot)
  values (p_mission_id, auth.uid(), m.unit_id, trim(p_reason), p_details, p_photo_path, m.progress, m.status) returning id into rid;
  perform public.log_mission(m.id, 'report', m.status, m.status, m.progress, m.progress, 'Laporan: ' || trim(p_reason));
  perform public.notify_owners('Laporan staf', m.title || ' - ' || public.actor_name() || ': ' || trim(p_reason));
  return rid;
end $$;

create or replace function public.update_report(p_id uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.mission_reports; t text;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  if p_status not in ('reported','in_progress','resolved') then raise exception 'Status tidak valid'; end if;
  select * into r from public.mission_reports where id = p_id for update;
  if r.id is null then raise exception 'Laporan tidak ditemukan'; end if;
  update public.mission_reports set status = p_status, owner_note = coalesce(p_note, owner_note), handled_by = auth.uid(), handled_at = now() where id = p_id;
  select title into t from public.missions where id = r.mission_id;
  insert into public.notifications (user_id, title, body)
  values (r.reporter_id, 'Laporan ditindaklanjuti', coalesce(t, 'Misi') || ': ' || case p_status when 'in_progress' then 'Dalam proses' when 'resolved' then 'Selesai ditindaklanjuti' else 'Dilaporkan' end);
end $$;
grant execute on function public.report_mission(uuid, text, text, text), public.update_report(uuid, text, text) to authenticated;

-- =====================================================================
-- 3. PENGAJUAN PEMBERSIHAN KAMAR
-- =====================================================================
create table public.cleaning_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete restrict,
  unit_id uuid not null references public.units(id),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  note text check (char_length(note) <= 500),
  photo_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled','completed')),
  owner_note text,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  mission_id uuid references public.missions(id) on delete set null,
  completed_at timestamptz
);
create unique index cleaning_requests_one_pending on public.cleaning_requests (room_id) where status = 'pending';
create index on public.cleaning_requests (requested_by, requested_at desc);
create index on public.cleaning_requests (status, requested_at desc);
alter table public.cleaning_requests enable row level security;
create policy cr_select on public.cleaning_requests for select using (public.is_owner() or requested_by = auth.uid());

create or replace function public.request_cleaning(p_room_id uuid, p_note text default null, p_photo_path text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare rm public.rooms; rid uuid;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  select r.* into rm from public.rooms r join public.units u on u.id = r.unit_id and u.active where r.id = p_room_id;
  if rm.id is null then raise exception 'Kamar tidak ditemukan'; end if;
  if p_photo_path is not null and p_photo_path not like auth.uid()::text || '/%' then raise exception 'Path foto tidak valid'; end if;
  if exists (select 1 from public.missions m where m.room_id = p_room_id and m.job_type = 'Room Cleaning' and m.status not in ('completed','cancelled'))
    then raise exception 'Kamar ini sudah punya misi pembersihan aktif'; end if;
  begin
    insert into public.cleaning_requests (room_id, unit_id, requested_by, note, photo_path)
    values (p_room_id, rm.unit_id, auth.uid(), p_note, p_photo_path) returning id into rid;
  exception when unique_violation then
    raise exception 'Kamar ini sudah memiliki pengajuan yang menunggu konfirmasi';
  end;
  perform public.notify_owners('Pengajuan pembersihan', rm.name || ' - ' || public.actor_name());
  return rid;
end $$;

create or replace function public.decide_cleaning_request(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cr public.cleaning_requests; rm public.rooms; mid uuid; v_items jsonb;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into cr from public.cleaning_requests where id = p_id for update;
  if cr.id is null then raise exception 'Pengajuan tidak ditemukan'; end if;
  if cr.status <> 'pending' then raise exception 'Pengajuan sudah diproses'; end if;
  select * into rm from public.rooms where id = cr.room_id;

  if not p_approve then
    if coalesce(trim(p_note), '') = '' then raise exception 'Alasan penolakan wajib diisi'; end if;
    update public.cleaning_requests set status = 'rejected', owner_note = trim(p_note), decided_by = auth.uid(), decided_at = now() where id = p_id;
    insert into public.notifications (user_id, title, body) values (cr.requested_by, 'Pengajuan ditolak', rm.name || ': ' || trim(p_note));
    return;
  end if;

  if exists (select 1 from public.missions m where m.room_id = cr.room_id and m.job_type = 'Room Cleaning' and m.status not in ('completed','cancelled'))
    then raise exception 'Kamar sudah punya misi pembersihan aktif'; end if;
  select t.items into v_items from public.mission_templates t where t.name = 'Room Cleaning';
  insert into public.missions (title, description, unit_id, room_id, area_category, job_type, priority, mission_type, status, assigned_to, taken_at, created_by)
  values ('Pembersihan Kamar - ' || rm.name, cr.note, cr.unit_id, cr.room_id, 'Guest Room', 'Room Cleaning', 'normal', 'assigned', 'accepted',
          cr.requested_by, now(), auth.uid()) returning id into mid;
  insert into public.mission_checklists (mission_id, label, sort_order)
    select mid, t.v, t.i from jsonb_array_elements_text(coalesce(v_items, '["Membersihkan kamar"]'::jsonb)) with ordinality as t(v, i);
  perform public.log_mission(mid, 'created', null, 'accepted', 0, 0, 'Dari pengajuan pembersihan yang disetujui');
  update public.cleaning_requests set status = 'approved', owner_note = nullif(trim(coalesce(p_note, '')), ''), decided_by = auth.uid(), decided_at = now(), mission_id = mid where id = p_id;
  insert into public.notifications (user_id, title, body) values (cr.requested_by, 'Pengajuan disetujui', rm.name || ': silakan mulai pembersihan');
end $$;

create or replace function public.cancel_cleaning_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cr public.cleaning_requests;
begin
  select * into cr from public.cleaning_requests where id = p_id for update;
  if cr.id is null then raise exception 'Pengajuan tidak ditemukan'; end if;
  if not (public.is_owner() or cr.requested_by = auth.uid()) then raise exception 'Tidak diizinkan'; end if;
  if cr.status <> 'pending' then raise exception 'Hanya pengajuan yang menunggu yang bisa dibatalkan'; end if;
  update public.cleaning_requests set status = 'cancelled', decided_by = auth.uid(), decided_at = now() where id = p_id;
end $$;
grant execute on function public.request_cleaning(uuid, text, text), public.decide_cleaning_request(uuid, boolean, text), public.cancel_cleaning_request(uuid) to authenticated;

-- Pengajuan otomatis 'completed' ketika misinya selesai; monitoring ikut diperbarui lewat ping
create or replace function public.trg_request_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    update public.cleaning_requests set status = 'completed', completed_at = new.completed_at where mission_id = new.id and status = 'approved';
  end if;
  return null;
end $$;
drop trigger if exists request_done on public.missions;
create trigger request_done after update of status on public.missions for each row execute function public.trg_request_done();

create or replace function public.trg_ping_requests() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.ping_unit(coalesce(new.unit_id, old.unit_id)); return null; end $$;
drop trigger if exists ping_requests on public.cleaning_requests;
create trigger ping_requests after insert or update or delete on public.cleaning_requests for each row execute function public.trg_ping_requests();

do $$ begin alter publication supabase_realtime add table public.cleaning_requests; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.mission_reports; exception when others then null; end $$;

-- =====================================================================
-- 2. MONITORING: reset otomatis 72 jam (dihitung dari waktu server saat dibaca; histori tidak disentuh)
-- =====================================================================
drop function if exists public.room_monitoring(date);
create or replace function public.room_monitoring(p_date date)
returns table (unit_id uuid, unit_name text, room_id uuid, room_name text, status text, mission_id uuid, staff_name text,
  started_at timestamptz, completed_at timestamptz, progress int, staff_note text, photo_count int, is_reclean boolean, mission_status text,
  last_cleaned_at timestamptz, last_cleaned_by text, valid_until timestamptz, request_id uuid, request_staff text)
language sql stable security definer set search_path = public as $$
  with p as (
    select least(now(), ((p_date + 1)::timestamp at time zone 'Asia/Makassar')) as asof,
           (now() at time zone 'Asia/Makassar')::date as today,
           coalesce((select (s.value #>> '{}')::int from public.settings s where s.key = 'cleaning_reset_hours'), 72) as rh
  )
  select x.uid, x.uname, x.rid, x.rname, x.st, m2.id, public.mission_staff_names(m2.id), m2.started_at, m2.completed_at, m2.progress, m2.staff_note,
         coalesce((select count(*)::int from public.mission_photos ph where ph.mission_id = m2.id), 0), coalesce(m2.is_reclean, false), m2.status,
         x.last_at, x.last_by, case when x.st = 'cleaned' then x.last_at + make_interval(hours => x.rh) end, x.qid, x.qstaff
  from (
    select u.id as uid, u.name as uname, r.id as rid, r.name as rname,
      case when a.rk = 1 then 'cleaning' when a.rk = 2 then 'needs_reclean' when q.id is not null then 'cleaning_request'
           when l.valid then 'cleaned' else 'not_cleaned' end as st,
      case when a.rk in (1, 2) then a.mid when a.rk is null and q.id is null and l.valid then l.mid end as shown,
      l.completed_at as last_at, public.mission_staff_names(l.mid) as last_by, q.id as qid, q.staff as qstaff, p.rh
    from p
    cross join public.rooms r
    join public.units u on u.id = r.unit_id and u.active
    left join lateral (
      select t.mid, t.rk from (
        select m.id as mid, m.created_at as ca,
          case when (m.status in ('in_progress','paused') and m.started_at <= p.asof)
                 or (m.status = 'accepted' and m.created_at <= p.asof and exists (select 1 from public.cleaning_requests cr where cr.mission_id = m.id))
                 or (m.started_at is not null and m.started_at <= p.asof and m.completed_at > p.asof) then 1
               when (m.is_reclean and m.status not in ('completed','cancelled') and m.created_at <= p.asof)
                 or (m.status = 'revision_required' and p_date = p.today) then 2 end as rk
        from public.missions m
        where m.room_id = r.id and m.job_type = 'Room Cleaning' and m.status <> 'cancelled'
      ) t where t.rk is not null order by t.rk, t.ca desc limit 1
    ) a on true
    left join lateral (
      select m.id as mid, m.completed_at, (m.completed_at > p.asof - make_interval(hours => p.rh)) as valid
      from public.missions m
      where m.room_id = r.id and m.job_type = 'Room Cleaning' and m.status = 'completed' and m.completed_at <= p.asof
      order by m.completed_at desc limit 1
    ) l on true
    left join lateral (
      select cr.id, pr.full_name as staff
      from public.cleaning_requests cr join public.profiles pr on pr.id = cr.requested_by
      where cr.room_id = r.id and cr.requested_at <= p.asof and (cr.status = 'pending' or cr.decided_at > p.asof)
      order by cr.requested_at desc limit 1
    ) q on true
    where public.is_owner() or public.is_active_staff()
  ) x
  left join public.missions m2 on m2.id = x.shown
  order by x.uname, x.rname $$;
grant execute on function public.room_monitoring(date) to authenticated;
revoke execute on function public.room_monitoring(date) from anon;

-- =====================================================================
-- 4. PENGGAJIAN (khusus owner)
-- =====================================================================
create table public.salary_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_rate numeric(14,2) not null default 0 check (daily_rate >= 0),
  commission_type text not null default 'manual' check (commission_type in ('manual','per_mission','job_count')),
  commission_per_mission numeric(14,2) not null default 0 check (commission_per_mission >= 0),
  job_count_target int not null default 0 check (job_count_target >= 0),
  job_count_amount numeric(14,2) not null default 0 check (job_count_amount >= 0),
  default_bonus numeric(14,2) not null default 0 check (default_bonus >= 0),
  default_deduction numeric(14,2) not null default 0 check (default_deduction >= 0),
  paid_statuses text[] not null default array['working'] check (paid_statuses <@ array['working','off','izin','sick','emergency']),
  updated_at timestamptz not null default now()
);

create table public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  period_type text not null default 'custom' check (period_type in ('weekly','monthly','custom')),
  status text not null default 'draft' check (status in ('draft','pending_payment','paid','cancelled')),
  attendance_days int not null default 0,
  attendance_dates date[] not null default '{}',
  daily_rate numeric(14,2) not null default 0,
  base_salary numeric(14,2) not null default 0,
  commission_total numeric(14,2) not null default 0,
  bonus numeric(14,2) not null default 0 check (bonus >= 0),
  bonus_note text,
  deduction numeric(14,2) not null default 0 check (deduction >= 0),
  deduction_note text,
  total numeric(14,2) not null default 0 check (total >= 0),
  cancel_reason text,
  paid_at date,
  paid_amount numeric(14,2),
  payment_method text check (payment_method in ('cash','transfer')),
  payment_note text,
  proof_path text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payroll_runs_unique on public.payroll_runs (user_id, period_start, period_end) where status <> 'cancelled';
create index on public.payroll_runs (user_id, period_start desc);

create table public.payroll_commissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  run_id uuid references public.payroll_runs(id) on delete set null,
  source text not null check (source in ('manual','per_mission','job_count')),
  mission_id uuid references public.missions(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  description text,
  commission_date date not null default ((now() at time zone 'Asia/Makassar')::date),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
-- Satu misi hanya menghasilkan satu komisi per staf (anti hitung ganda)
create unique index payroll_commission_mission_once on public.payroll_commissions (mission_id, user_id) where source = 'per_mission' and mission_id is not null;
create index on public.payroll_commissions (user_id, commission_date);
create index on public.payroll_commissions (run_id);

alter table public.salary_settings enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payroll_commissions enable row level security;
create policy ss_owner_all on public.salary_settings for all using (public.is_owner()) with check (public.is_owner());
create policy pr_owner_select on public.payroll_runs for select using (public.is_owner());
create policy pc_owner_select on public.payroll_commissions for select using (public.is_owner());
-- Tidak ada policy insert/update/delete untuk runs & komisi: hanya fungsi di bawah (SECURITY DEFINER, cek owner).

create or replace function public.payroll_refresh(p_run uuid) returns void
language sql security definer set search_path = public as $$
  update public.payroll_runs r set
    commission_total = coalesce((select sum(c.amount) from public.payroll_commissions c where c.run_id = r.id), 0),
    total = r.base_salary + coalesce((select sum(c.amount) from public.payroll_commissions c where c.run_id = r.id), 0) + r.bonus - r.deduction,
    updated_at = now()
  where r.id = p_run $$;
revoke execute on function public.payroll_refresh(uuid) from public, anon, authenticated;

create or replace function public.payroll_compute(p_user uuid, p_start date, p_end date, p_type text default 'custom') returns uuid
language plpgsql security definer set search_path = public as $$
declare ss public.salary_settings; run public.payroll_runs; rid uuid; dates date[]; days int; cnt int; v_total numeric;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  if p_end < p_start then raise exception 'Periode tidak valid'; end if;
  if p_type not in ('weekly','monthly','custom') then raise exception 'Jenis periode tidak valid'; end if;
  select * into ss from public.salary_settings where user_id = p_user;
  if ss.user_id is null then raise exception 'Atur gaji staf terlebih dahulu'; end if;

  select * into run from public.payroll_runs where user_id = p_user and period_start = p_start and period_end = p_end and status <> 'cancelled' for update;
  if run.id is not null and run.status <> 'draft' then raise exception 'Periode ini berstatus % dan tidak bisa dihitung ulang', run.status; end if;
  if exists (select 1 from public.payroll_runs o where o.user_id = p_user and o.status <> 'cancelled' and o.id is distinct from run.id
             and daterange(o.period_start, o.period_end, '[]') && daterange(p_start, p_end, '[]'))
    then raise exception 'Periode tumpang tindih dengan penggajian lain staf ini'; end if;

  -- Kehadiran dibayar: status sesuai aturan staf; 'working' hanya jika benar-benar check-in
  select coalesce(array_agg(a.work_date order by a.work_date), '{}'::date[]), count(*)::int into dates, days
    from public.attendance a
   where a.user_id = p_user and a.work_date between p_start and p_end
     and a.status = any (ss.paid_statuses) and (a.status <> 'working' or a.check_in is not null);

  if run.id is null then
    insert into public.payroll_runs (user_id, period_start, period_end, period_type, daily_rate, bonus, deduction, created_by)
    values (p_user, p_start, p_end, p_type, ss.daily_rate, ss.default_bonus, ss.default_deduction, auth.uid()) returning id into rid;
  else rid := run.id; end if;

  -- Komisi per misi (otomatis, sekali per misi)
  if ss.commission_type = 'per_mission' and ss.commission_per_mission > 0 then
    insert into public.payroll_commissions (user_id, source, mission_id, amount, description, commission_date, created_by)
    select p_user, 'per_mission', m.id, ss.commission_per_mission, 'Komisi misi: ' || m.title,
           (m.completed_at at time zone 'Asia/Makassar')::date, auth.uid()
      from public.missions m
     where m.status = 'completed' and m.completed_at is not null
       and (m.completed_at at time zone 'Asia/Makassar')::date between p_start and p_end
       and (m.assigned_to = p_user or exists (select 1 from public.mission_assignments a where a.mission_id = m.id and a.user_id = p_user))
    on conflict do nothing;
  end if;

  -- Komisi target jumlah pekerjaan (dibuat ulang tiap hitung ulang draft; satu baris per periode)
  delete from public.payroll_commissions where run_id = rid and source = 'job_count';
  if ss.commission_type = 'job_count' and ss.job_count_target > 0 and ss.job_count_amount > 0 then
    select count(*)::int into cnt from public.missions m
     where m.status = 'completed' and m.completed_at is not null
       and (m.completed_at at time zone 'Asia/Makassar')::date between p_start and p_end
       and (m.assigned_to = p_user or exists (select 1 from public.mission_assignments a where a.mission_id = m.id and a.user_id = p_user));
    if cnt >= ss.job_count_target then
      insert into public.payroll_commissions (user_id, run_id, source, amount, description, commission_date, created_by)
      values (p_user, rid, 'job_count', ss.job_count_amount, 'Target ' || ss.job_count_target || ' pekerjaan tercapai (' || cnt || ')', p_end, auth.uid());
    end if;
  end if;

  -- Klaim komisi yang belum terpakai dalam periode (manual + per misi)
  update public.payroll_commissions set run_id = rid where user_id = p_user and run_id is null and commission_date between p_start and p_end;

  update public.payroll_runs set attendance_days = days, attendance_dates = dates, daily_rate = ss.daily_rate,
         base_salary = days * ss.daily_rate, period_type = p_type where id = rid;
  perform public.payroll_refresh(rid);
  select total into v_total from public.payroll_runs where id = rid;
  return rid;
end $$;

create or replace function public.payroll_adjust(p_run uuid, p_bonus numeric, p_bonus_note text, p_deduction numeric, p_deduction_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.payroll_runs;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'Data tidak ditemukan'; end if;
  if r.status <> 'draft' then raise exception 'Hanya draft yang bisa diubah'; end if;
  if p_bonus < 0 or p_deduction < 0 then raise exception 'Nominal tidak boleh negatif'; end if;
  if r.base_salary + r.commission_total + p_bonus - p_deduction < 0 then raise exception 'Total gaji tidak boleh negatif'; end if;
  update public.payroll_runs set bonus = p_bonus, bonus_note = p_bonus_note, deduction = p_deduction, deduction_note = p_deduction_note where id = p_run;
  perform public.payroll_refresh(p_run);
end $$;

create or replace function public.payroll_add_commission(p_user uuid, p_amount numeric, p_date date, p_desc text) returns void
language plpgsql security definer set search_path = public as $$
declare dr public.payroll_runs; cid uuid;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal komisi harus lebih dari 0'; end if;
  if exists (select 1 from public.payroll_runs r where r.user_id = p_user and r.status in ('pending_payment','paid') and p_date between r.period_start and r.period_end)
    then raise exception 'Tanggal tersebut berada di periode yang sudah final; pilih tanggal di periode lain'; end if;
  insert into public.payroll_commissions (user_id, source, amount, description, commission_date, created_by)
  values (p_user, 'manual', p_amount, nullif(trim(coalesce(p_desc, '')), ''), p_date, auth.uid()) returning id into cid;
  select * into dr from public.payroll_runs r where r.user_id = p_user and r.status = 'draft' and p_date between r.period_start and r.period_end;
  if dr.id is not null then
    update public.payroll_commissions set run_id = dr.id where id = cid;
    perform public.payroll_refresh(dr.id);
  end if;
end $$;

create or replace function public.payroll_delete_commission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.payroll_commissions; st text;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into c from public.payroll_commissions where id = p_id for update;
  if c.id is null then raise exception 'Komisi tidak ditemukan'; end if;
  if c.source <> 'manual' then raise exception 'Komisi otomatis tidak bisa dihapus; ubah pengaturan komisi staf'; end if;
  if c.run_id is not null then
    select status into st from public.payroll_runs where id = c.run_id;
    if st <> 'draft' then raise exception 'Komisi pada periode final tidak bisa dihapus'; end if;
  end if;
  delete from public.payroll_commissions where id = p_id;
  if c.run_id is not null then perform public.payroll_refresh(c.run_id); end if;
end $$;

create or replace function public.payroll_set_status(p_run uuid, p_status text, p_paid_at date default null, p_paid_amount numeric default null,
  p_method text default null, p_note text default null, p_proof text default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.payroll_runs;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'Data penggajian tidak ditemukan'; end if;
  if r.status in ('paid','cancelled') then raise exception 'Penggajian berstatus % tidak bisa diubah', r.status; end if;

  if p_status = 'pending_payment' and r.status = 'draft' then
    update public.payroll_runs set status = 'pending_payment', updated_at = now() where id = p_run;
  elsif p_status = 'draft' and r.status = 'pending_payment' then
    update public.payroll_runs set status = 'draft', updated_at = now() where id = p_run;
  elsif p_status = 'paid' and r.status = 'pending_payment' then
    if p_paid_at is null or p_paid_amount is null or p_paid_amount <= 0 or coalesce(p_method, '') not in ('cash','transfer')
      then raise exception 'Tanggal, nominal, dan metode pembayaran wajib diisi'; end if;
    if p_proof is not null and p_proof not like p_run::text || '/%' then raise exception 'Path bukti tidak valid'; end if;
    update public.payroll_runs set status = 'paid', paid_at = p_paid_at, paid_amount = p_paid_amount, payment_method = p_method,
           payment_note = p_note, proof_path = p_proof, updated_at = now() where id = p_run;
  elsif p_status = 'cancelled' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Alasan pembatalan wajib diisi'; end if;
    update public.payroll_runs set status = 'cancelled', cancel_reason = trim(p_reason), updated_at = now() where id = p_run;
    update public.payroll_commissions set run_id = null where run_id = p_run;
  else
    raise exception 'Perubahan status tidak valid';
  end if;
end $$;
grant execute on function public.payroll_compute(uuid, date, date, text), public.payroll_adjust(uuid, numeric, text, numeric, text),
  public.payroll_add_commission(uuid, numeric, date, text), public.payroll_delete_commission(uuid),
  public.payroll_set_status(uuid, text, date, numeric, text, text, text, text) to authenticated;
