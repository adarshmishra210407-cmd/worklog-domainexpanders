-- =====================================================================
-- WorkLog Team — Supabase Database Schema, RLS, Triggers & Realtime
-- Run this once in your NEW Supabase project: SQL Editor -> New Query -> Run
-- =====================================================================

-- 1. Private (non-exposed) schema for privileged helper functions
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- 2. Profiles table (one row per auth.users account)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  department text not null default '' check (char_length(department) <= 80),
  phone text not null default '' check (char_length(phone) <= 30),
  dob date,
  role text not null default 'member' check (role in ('member', 'admin')),
  is_active boolean not null default true,
  approval_status text not null default 'approved' check (approval_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_approval_status_idx on public.profiles (approval_status);

-- 3. Work Updates table (daily entries submitted by team, reviewed by admin)
create table if not exists public.work_updates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  work_date date not null default current_date,
  title text not null check (char_length(trim(title)) between 1 and 160),
  category text not null default '' check (char_length(category) <= 60),
  status text not null default 'done' check (status in ('done', 'in_progress', 'blocked')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  hours numeric(4,2) not null default 0 check (hours >= 0 and hours <= 24),
  notes text not null default '' check (char_length(notes) <= 2000),
  blockers text not null default '' check (char_length(blockers) <= 1000),
  next_plan text not null default '' check (char_length(next_plan) <= 1000),
  review_status text not null default 'pending' check (review_status in ('pending', 'reviewed', 'needs_attention')),
  admin_comment text not null default '' check (char_length(admin_comment) <= 1000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for foreign keys and common team/admin queries
create index if not exists work_updates_user_id_idx on public.work_updates (user_id);
create index if not exists work_updates_reviewed_by_idx on public.work_updates (reviewed_by);
create index if not exists work_updates_date_idx on public.work_updates (work_date desc, updated_at desc);
create index if not exists work_updates_user_date_idx on public.work_updates (user_id, work_date desc);
create index if not exists work_updates_review_status_idx on public.work_updates (review_status);

-- 4. Private admin check helper (avoids RLS recursion & never trusts user_metadata)
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- 5. Safe automatic profile creation on signup
--    The very first user to sign up becomes 'admin'. Everyone after becomes 'member'.
--    Role is NEVER read from user-editable raw_user_meta_data.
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
begin
  -- Serialize first-admin bootstrap to prevent race conditions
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

  insert into public.profiles (id, email, full_name, department, role)
  values (
    new.id,
    coalesce(new.email, ''),
    v_full_name,
    v_department,
    case when v_has_admin then 'member' else 'admin' end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 6. Guard triggers to prevent privilege escalation & protect review fields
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

  -- Allow direct SQL editor / service_role administration when auth.uid() is null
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

  -- Prevent removing/deactivating the last active admin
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

drop trigger if exists trg_guard_profile_update on public.profiles;
create trigger trg_guard_profile_update
  before update on public.profiles
  for each row execute function private.guard_profile_update();

create or replace function private.guard_work_update_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_admin boolean := (select private.is_admin());
begin
  new.updated_at := now();

  if v_uid is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Members always insert their own rows with pending review state
    if not v_is_admin then
      new.user_id := v_uid;
      new.review_status := 'pending';
      new.admin_comment := '';
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
    return new;
  end if;

  -- On UPDATE: prevent reassigning ownership
  if new.user_id is distinct from old.user_id and not v_is_admin then
    raise exception 'Cannot transfer ownership of an update.';
  end if;

  -- Only admins can change review fields
  if not v_is_admin then
    if new.review_status is distinct from old.review_status
       or new.admin_comment is distinct from old.admin_comment
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'Only admins can update review fields.';
    end if;
  else
    -- Stamp reviewer metadata whenever an admin sets a review state/comment
    if new.review_status is distinct from old.review_status
       or new.admin_comment is distinct from old.admin_comment then
      if new.review_status = 'pending' and trim(new.admin_comment) = '' then
        new.reviewed_by := null;
        new.reviewed_at := null;
      else
        new.reviewed_by := v_uid;
        new.reviewed_at := now();
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.guard_work_update_write() from public, anon;
grant execute on function private.guard_work_update_write() to authenticated;

drop trigger if exists trg_guard_work_update_write on public.work_updates;
create trigger trg_guard_work_update_write
  before insert or update on public.work_updates
  for each row execute function private.guard_work_update_write();

-- 7. Explicit Grants (Data API exposure with least privilege — zero anon access)
revoke all on table public.profiles from public, anon;
revoke all on table public.work_updates from public, anon;

grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.work_updates to authenticated;

-- 8. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.work_updates enable row level security;

-- Profiles policies
drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
  on public.profiles for update
  to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
  )
  with check (
    id = (select auth.uid())
    or (select private.is_admin())
  );

-- Work Updates policies
drop policy if exists "work_updates_select_own_or_admin" on public.work_updates;
create policy "work_updates_select_own_or_admin"
  on public.work_updates for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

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

drop policy if exists "work_updates_update_own_or_admin" on public.work_updates;
create policy "work_updates_update_own_or_admin"
  on public.work_updates for update
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  )
  with check (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists "work_updates_delete_own_or_admin" on public.work_updates;
create policy "work_updates_delete_own_or_admin"
  on public.work_updates for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

-- 9. Enable Realtime updates for live Admin & Member syncing
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.work_updates;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.profiles;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
