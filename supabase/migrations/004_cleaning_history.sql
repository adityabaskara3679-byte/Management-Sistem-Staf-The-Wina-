-- Histori Kebersihan: dibaca langsung dari misi berstatus 'completed' (tanpa tabel duplikat).
-- Karena sumbernya satu baris per misi, tidak mungkin tercatat ganda, dan tetap ada setelah logout/reload.
-- Waktu mulai dan selesai diisi otomatis oleh fungsi start_mission / finish_if_done / complete_mission.

create index if not exists missions_status_completed_idx on public.missions (status, completed_at desc);
create index if not exists missions_unit_completed_idx on public.missions (unit_id, completed_at desc) where status = 'completed';

-- Staf boleh melihat foto misi yang sudah selesai di unit yang menjadi aksesnya (hanya baca).
create or replace function public.can_view_history(p_id uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.missions m
    where m.id = p_id and m.status = 'completed' and public.is_active_staff()
      and exists (select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = m.unit_id)) $$;
grant execute on function public.can_view_history(uuid) to authenticated;

drop policy if exists photos_select on public.mission_photos;
create policy photos_select on public.mission_photos for select using (
  public.is_owner() or public.is_mission_member(mission_id) or public.can_view_history(mission_id));

drop policy if exists mp_select on storage.objects;
create policy mp_select on storage.objects for select using (bucket_id = 'mission-photos' and (
  public.is_owner()
  or public.is_mission_member(((storage.foldername(name))[1])::uuid)
  or public.can_view_history(((storage.foldername(name))[1])::uuid)));

-- View hanya-baca. Owner melihat semua unit; staf hanya unit yang diberi akses.
create or replace view public.cleaning_history as
select
  m.id as mission_id,
  m.title,
  m.job_type,
  m.area_category,
  m.mission_type,
  m.unit_id,
  u.name as unit_name,
  m.assigned_to as staff_id,
  coalesce(p.full_name, '-') as staff_name,
  coalesce((select string_agg(pp.full_name, ', ' order by a.joined_at)
            from public.mission_assignments a join public.profiles pp on pp.id = a.user_id
            where a.mission_id = m.id), '') as team_names,
  m.started_at,
  m.completed_at,
  (m.completed_at at time zone 'Asia/Makassar')::date as work_date,
  m.staff_note,
  (select count(*) from public.mission_photos ph where ph.mission_id = m.id)::int as photo_count
from public.missions m
join public.units u on u.id = m.unit_id
left join public.profiles p on p.id = m.assigned_to
where m.status = 'completed' and m.completed_at is not null and (
  public.is_owner() or (public.is_active_staff() and exists (
    select 1 from public.staff_unit_access a where a.user_id = auth.uid() and a.unit_id = m.unit_id)));

revoke all on public.cleaning_history from anon;
grant select on public.cleaning_history to authenticated;
