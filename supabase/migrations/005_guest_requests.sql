-- Tahap 7: Guest Request via QR. Tamu tidak login; semua lewat fungsi yang memvalidasi token.
grant usage on schema public to anon;

create table public.qr_locations (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete set null,
  label text not null,
  area_category text not null default 'Guest Room',
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (unit_id, label)
);

create table public.guest_requests (
  id uuid primary key default gen_random_uuid(),
  location_id uuid references public.qr_locations(id) on delete set null,
  unit_id uuid not null references public.units(id),
  room_id uuid references public.rooms(id) on delete set null,
  request_type text not null check (request_type in ('Room Cleaning','Clean Towels','New Bed Sheets','Drinking Water','Amenities','Room Service Assistance','Maintenance','Report Problem','Other Request')),
  message text check (char_length(message) <= 500),
  photo_path text,
  mission_id uuid references public.missions(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.guest_requests (created_at desc);
create index on public.guest_requests (location_id, created_at desc);

alter table public.qr_locations enable row level security;
alter table public.guest_requests enable row level security;
create policy qr_owner_all on public.qr_locations for all using (public.is_owner()) with check (public.is_owner());
create policy gr_select on public.guest_requests for select using (
  public.is_owner() or (public.is_active_staff() and exists (
    select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = guest_requests.unit_id)));

-- Bucket foto tamu (privat). Tamu hanya boleh mengunggah; melihat hanya owner/staf.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-photos', 'guest-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy gp_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'guest-photos' and name ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$');
create policy gp_select on storage.objects for select to authenticated
  using (bucket_id = 'guest-photos' and (public.is_owner() or public.is_active_staff()));

create or replace function public.get_guest_location(p_token text)
returns table (unit_name text, label text) language sql security definer set search_path = public stable as $$
  select u.name, l.label from public.qr_locations l join public.units u on u.id = l.unit_id
  where l.token = p_token and l.active and u.active $$;

create or replace function public.submit_guest_request(p_token text, p_type text, p_message text default null, p_photo_path text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare loc public.qr_locations; mid uuid; rid uuid; v_items jsonb; prio text; recent int;
begin
  if p_type not in ('Room Cleaning','Clean Towels','New Bed Sheets','Drinking Water','Amenities','Room Service Assistance','Maintenance','Report Problem','Other Request')
    then raise exception 'Invalid request type'; end if;
  if p_message is not null and char_length(p_message) > 500 then raise exception 'Message too long (max 500)'; end if;
  if p_photo_path is not null and p_photo_path !~ '^[0-9a-f-]{36}\.(jpg|png|webp)$' then raise exception 'Invalid photo'; end if;

  select l.* into loc from public.qr_locations l join public.units u on u.id = l.unit_id
   where l.token = p_token and l.active and u.active;
  if loc.id is null then raise exception 'This QR code is not valid'; end if;

  select count(*) into recent from public.guest_requests where location_id = loc.id and created_at > now() - interval '10 minutes';
  if recent >= 5 then raise exception 'Too many requests. Please wait a few minutes.'; end if;

  v_items := case when p_type = 'Room Cleaning'
    then coalesce((select t.items from public.mission_templates t where t.name = 'Room Cleaning'), '["Menyelesaikan permintaan tamu"]'::jsonb)
    else '["Menyelesaikan permintaan tamu"]'::jsonb end;
  prio := case when p_type in ('Maintenance','Report Problem') then 'high' else 'normal' end;

  insert into public.missions (title, description, unit_id, room_id, area_category, job_type, priority, mission_type)
  values (p_type || ' - ' || loc.label, p_message, loc.unit_id, loc.room_id, loc.area_category, p_type, prio, 'open')
  returning id into mid;
  insert into public.mission_checklists (mission_id, label, sort_order)
    select mid, t.v, t.i from jsonb_array_elements_text(v_items) with ordinality as t(v, i);
  insert into public.guest_requests (location_id, unit_id, room_id, request_type, message, photo_path, mission_id)
  values (loc.id, loc.unit_id, loc.room_id, p_type, p_message, p_photo_path, mid) returning id into rid;
  perform public.log_mission(mid, 'created', null, 'available', 0, 0, 'Dibuat dari Guest Request');

  insert into public.notifications (user_id, title, body)
    select user_id, 'Guest Request baru', p_type || ' - ' || loc.label from public.user_roles where role = 'owner';
  insert into public.notifications (user_id, title, body)
    select a.user_id, 'Misi baru', p_type || ' - ' || loc.label from public.staff_unit_access a
    join public.profiles pr on pr.id = a.user_id and pr.status = 'approved' where a.unit_id = loc.unit_id;
  return rid;
end $$;

grant execute on function public.get_guest_location(text) to anon, authenticated;
grant execute on function public.submit_guest_request(text, text, text, text) to anon, authenticated;
