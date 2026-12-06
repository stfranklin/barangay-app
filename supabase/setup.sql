-- Run this once in Supabase: SQL Editor > New query > paste > Run.

create extension if not exists btree_gist;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text, email text, address text, contact text,
  role text not null default 'resident' check (role in ('resident','admin')),
  active boolean not null default true,
  created_at timestamptz default now()
);

create table requests (
  id bigint generated always as identity primary key,
  ref text unique,
  user_id uuid not null references profiles(id) on delete cascade,
  doc text not null, full_name text, address text, contact text, purpose text,
  status int not null default 0,
  created_at timestamptz default now()
);

create table bookings (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('court','clinic')),
  date date not null, time text not null, nurse text, service text,
  start_time time, end_time time, hours int, fee int,
  status text not null default 'Pending',
  created_at timestamptz default now(),
  constraint court_booking_fee_check check (kind <> 'court' or (start_time is not null and end_time > start_time and hours > 0 and hours = extract(epoch from (end_time - start_time)) / 3600 and fee = greatest(0, extract(epoch from (end_time - greatest(start_time, time '18:00'))) / 3600)::int * 100)),
  constraint court_bookings_no_overlap exclude using gist (kind with =, date with =, (tsrange(date + start_time, date + end_time)) with &&) where (kind = 'court'),
  constraint clinic_booking_time_check check (kind <> 'clinic' or (service is not null and nurse is not null and start_time >= time '08:00' and end_time <= time '16:00' and end_time - start_time = interval '1 hour' and extract(isodow from date) between 1 and 5)),
  constraint clinic_nurse_no_overlap exclude using gist (kind with =, date with =, nurse with =, (tsrange(date + start_time, date + end_time)) with &&) where (kind = 'clinic'),
  constraint clinic_resident_no_overlap exclude using gist (kind with =, user_id with =, date with =, (tsrange(date + start_time, date + end_time)) with &&) where (kind = 'clinic'),
  constraint booking_status_check check (status in ('Pending','Confirmed','Declined','Completed'))
);

-- Resident accounts created by the Edge Function carry this server-set app metadata flag.
create function require_admin_created_user() returns trigger language plpgsql security definer set search_path = auth, public as $$
begin
  if new.raw_app_meta_data->>'provisioned_by_admin' = 'true' then return new; end if;
  if not exists (select 1 from auth.users) then return new; end if;
  raise exception 'Accounts must be created by an administrator.';
end $$;
create trigger on_auth_user_require_admin before insert on auth.users
  for each row execute function require_admin_created_user();

-- Create a profile automatically when someone registers.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email, address, contact)
  values (new.id, new.raw_user_meta_data->>'full_name', new.email, new.raw_user_meta_data->>'address', new.raw_user_meta_data->>'contact');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

-- Admins can deactivate/reactivate resident accounts.
create or replace function public.set_resident_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can change account status.'; end if;
  update public.profiles set active = p_active
   where id = p_id and role = 'resident';
end $$;
revoke all on function public.set_resident_active(uuid, boolean) from public, anon;
grant execute on function public.set_resident_active(uuid, boolean) to authenticated;

alter table profiles enable row level security;
alter table requests enable row level security;
alter table bookings enable row level security;
grant select, insert, update, delete on public.bookings to authenticated;

-- Residents can only edit these columns of their own profile (not role).
revoke update on profiles from authenticated;
grant update (full_name, address, contact) on profiles to authenticated;

create policy "read own or admin" on profiles for select using (id = auth.uid() or is_admin());
create policy "update own" on profiles for update using (id = auth.uid());
grant update (active) on profiles to authenticated;
create policy "admin toggle active" on profiles for update using (is_admin()) with check (is_admin());

create policy "read own or admin" on requests for select using (user_id = auth.uid() or is_admin());
create policy "insert own" on requests for insert with check (user_id = auth.uid());
create policy "admin update" on requests for update using (is_admin());

-- Everyone signed in can see which slots are taken.
create policy "read all" on bookings for select using (auth.uid() is not null);
create policy "insert own" on bookings for insert with check (user_id = auth.uid());
create policy "admin update bookings" on bookings for update using (is_admin()) with check (is_admin());
create policy "delete own or admin" on bookings for delete using (user_id = auth.uid() or is_admin());

create table schedule_blocks (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('court','clinic')),
  date date not null,
  nurse text,
  reason text,
  created_at timestamptz default now()
);

alter table schedule_blocks enable row level security;
grant select, insert, update, delete on public.schedule_blocks to authenticated;
create policy "read all blocks" on schedule_blocks for select using (auth.uid() is not null);
create policy "admin write blocks" on schedule_blocks for all using (is_admin());
