-- Checklist Tambahan (Opsional) untuk misi "Room Cleaning". Tidak menghapus/mengubah histori yang sudah selesai.
-- Daftar item opsional disimpan di settings (bisa diubah owner); item ditandai required=false saat checklist dibuat.

insert into public.settings (key, value) values
  ('optional_checklist_labels', '["Mengganti linen","Mengganti sarung bantal","Membersihkan kaca","Mengisi amenities","Memeriksa handuk","Memeriksa AC","Memeriksa lampu"]'::jsonb)
on conflict (key) do nothing;

-- Setiap checklist baru pada misi Room Cleaning otomatis opsional jika labelnya ada di daftar (semua jalur pembuatan misi tercakup)
create or replace function public.trg_checklist_optional() returns trigger
language plpgsql security definer set search_path = public as $$
declare jt text; labels jsonb;
begin
  select job_type into jt from public.missions where id = new.mission_id;
  if jt = 'Room Cleaning' then
    select value into labels from public.settings where key = 'optional_checklist_labels';
    if labels is not null and exists (select 1 from jsonb_array_elements_text(labels) l where lower(btrim(l)) = lower(btrim(new.label))) then
      new.required := false;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists checklist_optional on public.mission_checklists;
create trigger checklist_optional before insert on public.mission_checklists for each row execute function public.trg_checklist_optional();

-- Misi pembersihan yang masih aktif ikut menjadi opsional (misi Completed/Cancelled tidak disentuh)
update public.mission_checklists c set required = false
from public.missions m
where m.id = c.mission_id and m.job_type = 'Room Cleaning' and m.status not in ('completed','cancelled')
  and exists (select 1 from public.settings s, jsonb_array_elements_text(s.value) l
              where s.key = 'optional_checklist_labels' and lower(btrim(l)) = lower(btrim(c.label)));

-- Progres dihitung dari checklist WAJIB saja. Jika misi punya item opsional, misi TIDAK selesai otomatis
-- (agar staf sempat mencentang item tambahan); staf menekan "Selesaikan Misi" (complete_mission hanya memeriksa item wajib).
create or replace function public.finish_if_done(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare tot int; dn int; opt int; m public.missions; np int;
begin
  select * into m from public.missions where id = p_id;
  select count(*) filter (where required), count(*) filter (where required and done), count(*) filter (where not required)
    into tot, dn, opt from public.mission_checklists where mission_id = p_id;
  if tot = 0 then return; end if;
  np := case when dn = tot then 100 else (floor(dn::numeric / tot * 4)::int) * 25 end;
  if np <> m.progress then
    update public.missions set progress = np where id = p_id;
    perform public.log_mission(p_id, 'progress', m.status, m.status, m.progress, np);
  end if;
  if dn = tot and opt = 0 and m.status = 'in_progress' then
    update public.missions set status = 'completed', completed_at = now() where id = p_id;
    perform public.log_mission(p_id, 'completed', 'in_progress', 'completed', np, np);
    insert into public.notifications (user_id, title, body)
      select user_id, 'Misi selesai', m.title from public.user_roles where role = 'owner';
  end if;
end $$;
revoke execute on function public.finish_if_done(uuid) from public, anon, authenticated;

-- Histori: pekerjaan tambahan (item opsional yang dicentang) ikut tampil
create or replace view public.cleaning_history as
select
  m.id as mission_id, m.title, m.job_type, m.area_category, m.mission_type, m.unit_id, u.name as unit_name,
  m.assigned_to as staff_id, coalesce(p.full_name, '-') as staff_name,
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

drop function if exists public.room_history(uuid);
create or replace function public.room_history(p_room_id uuid)
returns table (mission_id uuid, title text, status text, is_reclean boolean, staff_name text, started_at timestamptz,
  completed_at timestamptz, created_at timestamptz, staff_note text, photo_count int, extras_done text)
language sql stable security definer set search_path = public as $$
  select m.id, m.title, m.status, m.is_reclean, public.mission_staff_names(m.id), m.started_at, m.completed_at, m.created_at, m.staff_note,
         (select count(*)::int from public.mission_photos ph where ph.mission_id = m.id),
         coalesce((select string_agg(c.label, ', ' order by c.sort_order) from public.mission_checklists c
                   where c.mission_id = m.id and not c.required and c.done), '')
  from public.missions m
  where m.room_id = p_room_id and m.job_type = 'Room Cleaning' and m.status <> 'cancelled'
    and (public.is_owner() or public.is_active_staff())
  order by coalesce(m.completed_at, m.started_at, m.created_at) desc limit 100 $$;
grant execute on function public.room_history(uuid) to authenticated;
revoke execute on function public.room_history(uuid) from anon;
