begin;
-- Partner places (Petrolimex, FPT Shop…) are trusted by agreement; admin-only like every places column.
alter table public.places add column partner boolean not null default false;
grant insert (partner) on public.places to authenticated;
grant update (partner) on public.places to authenticated;

-- Points: bonus (admin/service only) + earned from approved reviews, readiness votes and verifications.
create table public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bonus_points integer not null default 0 check (bonus_points between 0 and 100000)
);
alter table public.member_profiles enable row level security;
revoke all on public.member_profiles from anon, authenticated;

-- One 1–5 star readiness vote per member per place; the displayed star is the most-voted value.
create table public.readiness_votes (
  place_id uuid not null references public.places(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
alter table public.readiness_votes enable row level security;
revoke all on public.readiness_votes from anon, authenticated;
grant select on public.readiness_votes to authenticated;
grant insert (place_id, user_id, stars) on public.readiness_votes to authenticated;
grant update (stars) on public.readiness_votes to authenticated;
create policy "Members read own votes" on public.readiness_votes for select to authenticated using (user_id = (select auth.uid()));
create policy "Verified members vote on public places" on public.readiness_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.can_submit_review())
    and exists (select 1 from public.places where id = place_id and published));
create policy "Members change own votes" on public.readiness_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create function public.touch_vote() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
create trigger touch_vote before update on public.readiness_votes for each row execute function public.touch_vote();

-- Baseline counts imported from partner data (not tied to a member account). Service role only.
create table public.readiness_seed (
  place_id uuid not null references public.places(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  votes integer not null check (votes >= 0),
  primary key (place_id, stars)
);
alter table public.readiness_seed enable row level security;
revoke all on public.readiness_seed from anon, authenticated;

-- Verifications by moderator-level members (level 3+) or the admin.
create table public.verifications (
  place_id uuid not null references public.places(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
alter table public.verifications enable row level security;
revoke all on public.verifications from anon, authenticated;
grant select, delete on public.verifications to authenticated;
grant insert (place_id, user_id) on public.verifications to authenticated;

create function public.points_of(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select bonus_points from public.member_profiles where user_id = uid), 0)
    + 10 * (select count(*) from public.reviews where author_id = uid and status = 'approved')
    + 2 * (select count(*) from public.readiness_votes where user_id = uid)
    + 5 * (select count(*) from public.verifications where user_id = uid))::integer;
$$;
revoke all on function public.points_of(uuid) from public, anon, authenticated;

-- Level thresholds (keep in sync with src/levels.ts): 1 = 0, 2 = 20, 3 = 80 (moderator), 4 = 250.
create function public.level_of(points integer) returns integer language sql immutable as $$
  select case when points >= 250 then 4 when points >= 80 then 3 when points >= 20 then 2 else 1 end;
$$;
create function public.is_verifier() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
    or public.level_of(public.points_of((select auth.uid()))) >= 3;
$$;
create function public.my_stats() returns table(points integer, level integer)
language sql stable security definer set search_path = '' as $$
  select public.points_of((select auth.uid())), public.level_of(public.points_of((select auth.uid())));
$$;
revoke all on function public.level_of(integer), public.is_verifier(), public.my_stats() from public, anon;
grant execute on function public.level_of(integer), public.is_verifier(), public.my_stats() to authenticated;

create policy "Members read own verifications" on public.verifications for select to authenticated using (user_id = (select auth.uid()));
create policy "Moderators verify public places" on public.verifications for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_verifier())
    and exists (select 1 from public.places where id = place_id and published));
create policy "Members retract own verification" on public.verifications for delete to authenticated using (user_id = (select auth.uid()));

-- Public aggregates only: no individual votes or voters are exposed, and drafts stay hidden.
create view public.place_readiness_counts as
  select s.place_id, s.stars::integer as stars, sum(s.votes)::integer as votes from (
    select place_id, stars, 1 as votes from public.readiness_votes
    union all select place_id, stars, votes from public.readiness_seed) s
  join public.places p on p.id = s.place_id and p.published
  group by s.place_id, s.stars;
create view public.place_verification_counts as
  select v.place_id, count(*)::integer as verifiers from public.verifications v
  join public.places p on p.id = v.place_id and p.published group by v.place_id;
revoke all on public.place_readiness_counts, public.place_verification_counts from public;
grant select on public.place_readiness_counts, public.place_verification_counts to anon, authenticated;
commit;
