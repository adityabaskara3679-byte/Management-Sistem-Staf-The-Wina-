-- THE WINA: skema inti (Tahap 2). Tabel lain (templates, guest_requests, qr_locations, settings) menyusul di migration berikutnya.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  username text not null unique,
  whatsapp text,
  photo_path text,
  start_date date,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','staff'))
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  room_count int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  name text not null,
  area_category text not null default 'Guest Room',
  unique (unit_id, name)
);

create table public.staff_unit_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  primary key (user_id, unit_id)
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_date date not null,
  status text not null check (status in ('working','off','izin','sick','emergency')),
  unit_id uuid references public.units(id),
  check_in timestamptz,
  check_out timestamptz,
  note text,
  unique (user_id, work_date)
);

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  unit_id uuid not null references public.units(id),
  room_id uuid references public.rooms(id),
  area_category text,
  job_type text,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  mission_type text not null default 'open' check (mission_type in ('open','assigned','team')),
  status text not null default 'available' check (status in ('available','accepted','in_progress','paused','completed','revision_required','cancelled')),
  progress int not null default 0 check (progress in (0,25,50,75,100)),
  deadline timestamptz,
  assigned_to uuid references auth.users(id),
  taken_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on public.missions (status);
create index on public.missions (unit_id);

create table public.mission_assignments (
  mission_id uuid not null references public.missions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (mission_id, user_id)
);

create table public.mission_checklists (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  label text not null,
  required boolean not null default true,
  done boolean not null default false,
  done_by uuid references auth.users(id),
  done_at timestamptz
);

-- Append-only audit log
create table public.mission_history (
  id bigint generated always as identity primary key,
  mission_id uuid not null references public.missions(id) on delete cascade,
  user_id uuid references auth.users(id),
  action text not null,
  old_status text, new_status text,
  old_progress int, new_progress int,
  note text,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  body text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Helper functions
create or replace function public.is_owner() returns boolean
language sql security definer set search_path = public stable as
$$ select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'owner') $$;

create or replace function public.is_active_staff() returns boolean
language sql security definer set search_path = public stable as
$$ select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved') $$;

-- Profil otomatis saat registrasi (status pending, role staff)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, username, whatsapp)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', 'Tanpa Nama'),
          lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1))),
          new.raw_user_meta_data->>'whatsapp');
  insert into public.user_roles (user_id, role) values (new.id, 'staff');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Take Mission atomik (anti race condition)
create or replace function public.take_mission(p_mission_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  if not public.is_active_staff() then raise exception 'Akun belum disetujui'; end if;
  update public.missions
     set status = 'accepted', assigned_to = auth.uid(), taken_at = now()
   where id = p_mission_id and status = 'available' and mission_type <> 'assigned'
     and (exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = missions.unit_id))
  returning * into m;
  if m.id is null then raise exception 'Misi tidak tersedia atau sudah diambil'; end if;
  insert into public.mission_history (mission_id, user_id, action, old_status, new_status, old_progress, new_progress)
  values (m.id, auth.uid(), 'taken', 'available', 'accepted', m.progress, m.progress);
end $$;

-- RLS
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.units enable row level security;
alter table public.rooms enable row level security;
alter table public.staff_unit_access enable row level security;
alter table public.attendance enable row level security;
alter table public.missions enable row level security;
alter table public.mission_assignments enable row level security;
alter table public.mission_checklists enable row level security;
alter table public.mission_history enable row level security;
alter table public.notifications enable row level security;

create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_owner());
create policy profiles_owner_update on public.profiles for update using (public.is_owner());
create policy roles_select on public.user_roles for select using (user_id = auth.uid() or public.is_owner());

create policy units_select on public.units for select using (public.is_owner() or public.is_active_staff());
create policy units_owner_all on public.units for all using (public.is_owner()) with check (public.is_owner());
create policy rooms_select on public.rooms for select using (public.is_owner() or public.is_active_staff());
create policy rooms_owner_all on public.rooms for all using (public.is_owner()) with check (public.is_owner());
create policy access_select on public.staff_unit_access for select using (user_id = auth.uid() or public.is_owner());
create policy access_owner_all on public.staff_unit_access for all using (public.is_owner()) with check (public.is_owner());

create policy att_select on public.attendance for select using (user_id = auth.uid() or public.is_owner());
create policy att_insert on public.attendance for insert with check (user_id = auth.uid() and public.is_active_staff());
create policy att_update on public.attendance for update using (user_id = auth.uid() or public.is_owner());

create policy missions_select on public.missions for select using (
  public.is_owner() or (public.is_active_staff() and (
    assigned_to = auth.uid() or
    exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = missions.unit_id))));
create policy missions_owner_write on public.missions for all using (public.is_owner()) with check (public.is_owner());
create policy missions_staff_update on public.missions for update using (assigned_to = auth.uid() and public.is_active_staff());

create policy assign_select on public.mission_assignments for select using (user_id = auth.uid() or public.is_owner());
create policy checklist_select on public.mission_checklists for select using (public.is_owner() or public.is_active_staff());
create policy checklist_owner_all on public.mission_checklists for all using (public.is_owner()) with check (public.is_owner());
create policy checklist_staff_update on public.mission_checklists for update using (
  exists (select 1 from public.missions m where m.id = mission_id and m.assigned_to = auth.uid()));

-- history: hanya baca dan insert, tidak ada update/delete
create policy history_select on public.mission_history for select using (public.is_owner() or user_id = auth.uid());
create policy history_insert on public.mission_history for insert with check (user_id = auth.uid() or public.is_owner());

create policy notif_select on public.notifications for select using (user_id = auth.uid() or public.is_owner());
create policy notif_update on public.notifications for update using (user_id = auth.uid());

-- Seed unit usaha
insert into public.units (name, room_count) values
  ('The Wina Echo Beach Guest House', 6),
  ('The Wina Guest House 2', 4),
  ('The Wina Guest House 3', 12),
  ('The Wina Villa 2', 2);

-- BOOTSTRAP OWNER (jalankan manual SETELAH Anda mendaftar akun pertama, ganti email):
-- update public.user_roles set role='owner' where user_id = (select id from auth.users where email='EMAIL_ANDA');
-- update public.profiles set status='approved' where id = (select id from auth.users where email='EMAIL_ANDA');
