begin;

-- A fixed true primary key permits exactly one administrator.
create table public.admins (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;
create policy "Admin can read own membership" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category text not null check (category in ('Cà phê', 'Ẩm thực', 'Không gian xanh', 'Văn hóa')),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  address text not null check (char_length(btrim(address)) between 1 and 300),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index places_public_created on public.places (published, created_at desc);
alter table public.places enable row level security;
revoke all on public.places from anon, authenticated;
grant select on public.places to anon, authenticated;
grant insert (name, category, city, address, description, latitude, longitude, published)
  on public.places to authenticated;
grant update (name, category, city, address, description, latitude, longitude, published)
  on public.places to authenticated;

create policy "Guests read published places" on public.places
  for select to anon, authenticated using (published = true);
create policy "Admin reads drafts" on public.places for select to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy "Admin inserts places" on public.places for insert to authenticated
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy "Admin updates places" on public.places for update to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));

-- No DELETE permission: hide a place by saving it as a draft.
-- Membership cannot be inserted or changed through the browser API.
commit;
