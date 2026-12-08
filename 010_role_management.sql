-- Manajemen peran akun (Owner <-> Staf) oleh owner. Peran hanya bisa diubah lewat fungsi ini (tabel user_roles tetap tertutup untuk tulis langsung).

-- Riwayat perubahan peran (append-only: hanya dibaca owner; ditulis oleh fungsi)
create table if not exists public.role_changes (
  id bigint generated always as identity primary key,
  target_user uuid not null,
  target_name text,
  old_role text not null check (old_role in ('owner','staff')),
  new_role text not null check (new_role in ('owner','staff')),
  changed_by uuid,
  changed_by_name text,
  created_at timestamptz not null default now()
);
alter table public.role_changes enable row level security;
drop policy if exists rc_owner_select on public.role_changes;
create policy rc_owner_select on public.role_changes for select using (public.is_owner());
grant select on public.role_changes to authenticated;

create or replace function public.set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; pr public.profiles; owners int;
begin
  if not public.is_owner() then raise exception 'Hanya owner yang dapat mengubah peran akun'; end if;
  if p_role not in ('owner','staff') then raise exception 'Peran tidak valid'; end if;
  select * into pr from public.profiles where id = p_user;
  if pr.id is null then raise exception 'Akun tidak ditemukan'; end if;

  -- Kunci daftar owner agar dua perubahan bersamaan tidak bisa menyisakan nol owner
  perform 1 from public.user_roles where role = 'owner' for update;
  select role into cur from public.user_roles where user_id = p_user;
  cur := coalesce(cur, 'staff');
  if cur = p_role then raise exception 'Akun ini sudah berperan sebagai %', p_role; end if;

  if p_role = 'owner' and pr.status <> 'approved' then
    raise exception 'Hanya akun yang sudah disetujui yang bisa dijadikan owner';
  end if;
  if p_role = 'staff' then
    if p_user = auth.uid() then raise exception 'Anda tidak bisa menurunkan peran akun sendiri. Minta owner lain melakukannya.'; end if;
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

-- Perubahan peran terasa langsung di aplikasi pengguna yang bersangkutan (tanpa login ulang)
do $$ begin alter publication supabase_realtime add table public.user_roles; exception when others then null; end $$;
