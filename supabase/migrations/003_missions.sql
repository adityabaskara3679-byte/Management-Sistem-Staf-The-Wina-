-- Tahap 6: manajemen misi. Semua perubahan status/progres staf lewat fungsi (tidak ada update langsung).
alter table public.missions add column if not exists staff_note text;
alter table public.missions add column if not exists revision_reason text;
alter table public.mission_checklists add column if not exists sort_order int not null default 0;

create table public.mission_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  job_type text not null,
  items jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table public.mission_photos (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  kind text not null check (kind in ('before','after','other')),
  path text not null,
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.mission_templates enable row level security;
alter table public.mission_photos enable row level security;

create or replace function public.is_mission_member(p_id uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.missions m where m.id = p_id and (m.assigned_to = auth.uid()
    or exists (select 1 from public.mission_assignments a where a.mission_id = m.id and a.user_id = auth.uid()))) $$;

-- Policies
drop policy if exists missions_select on public.missions;
drop policy if exists missions_staff_update on public.missions;
drop policy if exists checklist_staff_update on public.mission_checklists;
drop policy if exists history_select on public.mission_history;
drop policy if exists history_insert on public.mission_history;
create policy missions_select on public.missions for select using (
  public.is_owner() or (public.is_active_staff() and (
    assigned_to = auth.uid() or public.is_mission_member(id) or
    (mission_type <> 'assigned' and exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = missions.unit_id)))));
create policy history_select on public.mission_history for select using (public.is_owner() or public.is_mission_member(mission_id));
create policy profiles_staff_view on public.profiles for select using (public.is_active_staff() and status = 'approved');
create policy tpl_select on public.mission_templates for select using (public.is_owner() or public.is_active_staff());
create policy tpl_owner_all on public.mission_templates for all using (public.is_owner()) with check (public.is_owner());
create policy photos_select on public.mission_photos for select using (public.is_owner() or public.is_mission_member(mission_id));
create policy photos_insert on public.mission_photos for insert with check (uploaded_by = auth.uid() and (public.is_owner() or public.is_mission_member(mission_id)));

-- Storage (bucket privat)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mission-photos', 'mission-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy mp_select on storage.objects for select using (bucket_id = 'mission-photos'
  and (public.is_owner() or public.is_mission_member(((storage.foldername(name))[1])::uuid)));
create policy mp_insert on storage.objects for insert with check (bucket_id = 'mission-photos'
  and (public.is_owner() or public.is_mission_member(((storage.foldername(name))[1])::uuid)));

-- Fungsi internal (tidak bisa dipanggil klien)
create or replace function public.log_mission(p_id uuid, p_action text, p_os text, p_ns text, p_op int, p_np int, p_note text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.mission_history (mission_id, user_id, action, old_status, new_status, old_progress, new_progress, note)
  values (p_id, auth.uid(), p_action, p_os, p_ns, p_op, p_np, p_note) $$;

create or replace function public.finish_if_done(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare tot int; dn int; m public.missions; np int;
begin
  select * into m from public.missions where id = p_id;
  select count(*) filter (where required), count(*) filter (where required and done) into tot, dn
    from public.mission_checklists where mission_id = p_id;
  if tot = 0 then return; end if;
  np := case when dn = tot then 100 else (floor(dn::numeric / tot * 4)::int) * 25 end;
  if np <> m.progress then
    update public.missions set progress = np where id = p_id;
    perform public.log_mission(p_id, 'progress', m.status, m.status, m.progress, np);
  end if;
  if dn = tot and m.status = 'in_progress' then
    update public.missions set status = 'completed', completed_at = now() where id = p_id;
    perform public.log_mission(p_id, 'completed', 'in_progress', 'completed', np, np);
    insert into public.notifications (user_id, title, body)
      select user_id, 'Misi selesai', m.title from public.user_roles where role = 'owner';
  end if;
end $$;
revoke execute on function public.log_mission(uuid, text, text, text, int, int, text) from public, anon, authenticated;
revoke execute on function public.finish_if_done(uuid) from public, anon, authenticated;

-- Fungsi untuk klien
create or replace function public.create_mission(p_title text, p_description text, p_unit_id uuid, p_area text, p_job_type text,
  p_priority text, p_type text, p_deadline timestamptz, p_assigned_to uuid, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  if p_type = 'assigned' and p_assigned_to is null then raise exception 'Pilih staf untuk misi ini'; end if;
  insert into public.missions (title, description, unit_id, area_category, job_type, priority, mission_type, deadline, assigned_to, created_by)
  values (p_title, p_description, p_unit_id, p_area, p_job_type, p_priority, p_type, p_deadline,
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
  if m.status not in ('accepted','paused','revision_required') then raise exception 'Misi tidak bisa dimulai dari status % ', m.status; end if;
  update public.missions set status = 'in_progress', started_at = coalesce(started_at, now()) where id = p_id;
  perform public.log_mission(p_id, 'started', m.status, 'in_progress', m.progress, m.progress);
end $$;

create or replace function public.pause_mission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  select * into m from public.missions where id = p_id for update;
  if m.id is null or not public.is_mission_member(p_id) or m.status <> 'in_progress' then raise exception 'Tidak bisa dijeda'; end if;
  update public.missions set status = 'paused' where id = p_id;
  perform public.log_mission(p_id, 'paused', 'in_progress', 'paused', m.progress, m.progress);
end $$;

create or replace function public.set_checklist(p_item uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare it public.mission_checklists; m public.missions;
begin
  select * into it from public.mission_checklists where id = p_item;
  if it.id is null or not public.is_mission_member(it.mission_id) then raise exception 'Tidak diizinkan'; end if;
  select * into m from public.missions where id = it.mission_id;
  if m.status <> 'in_progress' then raise exception 'Mulai misi terlebih dahulu'; end if;
  update public.mission_checklists set done = p_done, done_by = case when p_done then auth.uid() end,
    done_at = case when p_done then now() end where id = p_item;
  perform public.log_mission(m.id, 'checklist', m.status, m.status, m.progress, m.progress,
    (case when p_done then 'Selesai: ' else 'Dibatalkan: ' end) || it.label);
  perform public.finish_if_done(m.id);
end $$;

create or replace function public.set_progress(p_id uuid, p_progress int) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  select * into m from public.missions where id = p_id for update;
  if m.id is null or not public.is_mission_member(p_id) or m.status <> 'in_progress' then raise exception 'Tidak diizinkan'; end if;
  if exists (select 1 from public.mission_checklists where mission_id = p_id and required) then raise exception 'Gunakan checklist untuk misi ini'; end if;
  if p_progress not in (0,25,50,75,100) then raise exception 'Progres tidak valid'; end if;
  update public.missions set progress = p_progress,
    status = case when p_progress = 100 then 'completed' else status end,
    completed_at = case when p_progress = 100 then now() else completed_at end where id = p_id;
  perform public.log_mission(p_id, case when p_progress = 100 then 'completed' else 'progress' end, m.status,
    case when p_progress = 100 then 'completed' else m.status end, m.progress, p_progress);
  if p_progress = 100 then
    insert into public.notifications (user_id, title, body) select user_id, 'Misi selesai', m.title from public.user_roles where role = 'owner';
  end if;
end $$;

create or replace function public.complete_mission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  select * into m from public.missions where id = p_id for update;
  if m.id is null or not public.is_mission_member(p_id) or m.status <> 'in_progress' then raise exception 'Tidak diizinkan'; end if;
  if exists (select 1 from public.mission_checklists where mission_id = p_id and required and not done) then raise exception 'Checklist wajib belum selesai'; end if;
  update public.missions set status = 'completed', progress = 100, completed_at = now() where id = p_id;
  perform public.log_mission(p_id, 'completed', 'in_progress', 'completed', m.progress, 100);
  insert into public.notifications (user_id, title, body) select user_id, 'Misi selesai', m.title from public.user_roles where role = 'owner';
end $$;

create or replace function public.set_note(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_mission_member(p_id) then raise exception 'Tidak diizinkan'; end if;
  update public.missions set staff_note = p_note where id = p_id;
  perform public.log_mission(p_id, 'note', null, null, null, null, p_note);
end $$;

create or replace function public.request_revision(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into m from public.missions where id = p_id for update;
  if m.status <> 'completed' then raise exception 'Hanya misi Completed yang bisa direvisi'; end if;
  update public.missions set status = 'revision_required', revision_reason = p_reason where id = p_id;
  perform public.log_mission(p_id, 'revision', 'completed', 'revision_required', m.progress, m.progress, p_reason);
  insert into public.notifications (user_id, title, body)
    select distinct u, 'Misi direvisi', m.title from unnest(array_cat(array[m.assigned_to],
      array(select user_id from public.mission_assignments where mission_id = p_id))) as u where u is not null;
end $$;

create or replace function public.cancel_mission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  if not public.is_owner() then raise exception 'Hanya owner'; end if;
  select * into m from public.missions where id = p_id for update;
  if m.status in ('completed','cancelled') then raise exception 'Misi sudah selesai atau dibatalkan'; end if;
  update public.missions set status = 'cancelled' where id = p_id;
  perform public.log_mission(p_id, 'cancelled', m.status, 'cancelled', m.progress, m.progress);
end $$;

grant execute on function public.create_mission(text,text,uuid,text,text,text,text,timestamptz,uuid,jsonb) to authenticated;
grant execute on function public.take_mission(uuid), public.join_mission(uuid), public.start_mission(uuid), public.pause_mission(uuid),
  public.set_checklist(uuid, boolean), public.set_progress(uuid, int), public.complete_mission(uuid), public.set_note(uuid, text),
  public.request_revision(uuid, text), public.cancel_mission(uuid) to authenticated;

-- Template checklist bawaan
insert into public.mission_templates (name, job_type, items) values
('Room Cleaning','Room Cleaning','["Membersihkan tempat tidur","Mengganti linen","Mengganti sarung bantal","Membersihkan meja","Membersihkan lantai","Membersihkan kaca","Membersihkan kamar mandi","Membersihkan toilet","Mengisi amenities","Memeriksa handuk","Memeriksa AC","Memeriksa lampu","Memeriksa sampah","Memastikan kamar siap","Foto hasil pekerjaan"]'),
('Laundry','Laundry','["Mengambil linen kotor","Mengambil handuk kotor","Memisahkan cucian","Mencuci","Mengeringkan","Melipat","Memeriksa noda","Menyimpan linen","Mengirim linen ke unit","Mencatat linen rusak"]'),
('Garden Cleaning','Garden Cleaning','["Menyapu daun","Membersihkan rumput","Memotong rumput","Memotong tanaman","Menyiram tanaman","Membersihkan pot","Mengumpulkan sampah","Membersihkan area outdoor","Memeriksa tanaman","Foto hasil pekerjaan"]'),
('General Cleaning','General Cleaning','["Membersihkan lobby","Membersihkan koridor","Membersihkan tangga","Membersihkan dapur umum","Membersihkan parkir","Membersihkan tempat sampah","Membersihkan area umum"]'),
('Maintenance','Maintenance','["Memeriksa AC","Memeriksa lampu","Memeriksa shower","Memeriksa keran","Memeriksa toilet","Memeriksa pintu","Memeriksa kunci","Memeriksa furnitur","Melaporkan kerusakan","Foto kondisi"]')
on conflict (name) do nothing;
