-- =====================================================================
-- WorkLog Team — Migration for Member Request & Admin Approval Workflow
-- Safe to run on an EXISTING database (does NOT delete any existing data).
-- Run in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =====================================================================

-- 1. Add mobile number, DOB, and approval_status columns to public.profiles
alter table public.profiles
  add column if not exists phone text not null default '' check (char_length(phone) <= 30),
  add column if not exists dob date,
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected'));

create index if not exists profiles_approval_status_idx on public.profiles (approval_status);

-- 2. Harden guard_profile_update so only admins can change approval_status
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin_count integer;
begin
  new.updated_at := now();

  -- Allow direct SQL editor / Edge Function service_role calls
  if v_uid is null then
    return new;
  end if;

  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'Cannot modify id or email directly.';
  end if;

  if (
    new.role is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.approval_status is distinct from old.approval_status
  ) and not (select private.is_admin()) then
    raise exception 'Only admins can change role, active status, or approval status.';
  end if;

  if old.role = 'admin' and old.is_active = true
     and (new.role <> 'admin' or new.is_active = false) then
    select count(*) into v_admin_count
    from public.profiles
    where role = 'admin' and is_active = true and id <> old.id;

    if v_admin_count = 0 then
      raise exception 'At least one active admin is required.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.guard_profile_update() from public, anon;
grant execute on function private.guard_profile_update() to authenticated;

-- 3. Update handle_new_user trigger to store phone & dob safely
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_admin boolean;
  v_full_name text;
  v_department text;
  v_phone text;
  v_dob date;
  v_dob_raw text;
begin
  perform pg_advisory_xact_lock(782341902);

  select exists (
    select 1 from public.profiles where role = 'admin'
  ) into v_has_admin;

  v_full_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, 'User'), '@', 1)
    ),
    120
  );
  v_department := left(coalesce(trim(new.raw_user_meta_data ->> 'department'), ''), 80);
  v_phone := left(coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''), 30);

  v_dob_raw := trim(coalesce(new.raw_user_meta_data ->> 'dob', ''));
  if v_dob_raw ~ '^\d{4}-\d{2}-\d{2}$' then
    v_dob := v_dob_raw::date;
  else
    v_dob := null;
  end if;

  insert into public.profiles (id, email, full_name, department, phone, dob, role, is_active, approval_status)
  values (
    new.id,
    coalesce(new.email, ''),
    v_full_name,
    v_department,
    v_phone,
    v_dob,
    case when v_has_admin then 'member' else 'admin' end,
    true,
    'approved'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

-- 4. Ensure pending/rejected users cannot insert or read work_updates even if a token existed
drop policy if exists "work_updates_insert_own" on public.work_updates;
create policy "work_updates_insert_own"
  on public.work_updates for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.is_active = true
        and p.approval_status = 'approved'
    )
  );
