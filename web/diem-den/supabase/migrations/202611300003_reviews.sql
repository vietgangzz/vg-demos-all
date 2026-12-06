begin;

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  outcome text not null check (outcome in ('success', 'difficult', 'failed')),
  card_network text not null check (card_network in ('Visa', 'Mastercard', 'JCB', 'UnionPay', 'American Express', 'NAPAS')),
  surcharge text not null default 'unknown' check (surcharge in ('unknown', 'yes', 'no')),
  visited_on date not null check (visited_on <= current_date),
  comment text not null default '' check (char_length(comment) <= 500
    and comment !~ '([0-9][ -]?){13,19}'
    and comment !~* '(cvv|cvc|pin|otp)[[:space:]:=]*[0-9]{3,8}'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (author_id, place_id, visited_on)
);
create index reviews_place_status_created on public.reviews (place_id, status, created_at desc);
create index reviews_author_created on public.reviews (author_id, created_at desc);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
grant insert (place_id, author_id, outcome, card_network, surcharge, visited_on, comment) on public.reviews to authenticated;
grant update (status) on public.reviews to authenticated;

create function public.can_submit_review() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = (select auth.uid()) and email_confirmed_at is not null);
$$;
revoke all on function public.can_submit_review() from public, anon;
grant execute on function public.can_submit_review() to authenticated;

create policy "Guests read approved public reviews" on public.reviews for select to anon, authenticated
  using (status = 'approved' and exists (select 1 from public.places where id = place_id and published));
create policy "Members read own reviews" on public.reviews for select to authenticated
  using (author_id = (select auth.uid()));
create policy "Admin reads review moderation queue" on public.reviews for select to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy "Verified members submit pending reviews" on public.reviews for insert to authenticated
  with check (author_id = (select auth.uid()) and status = 'pending' and (select public.can_submit_review())
    and exists (select 1 from public.places where id = place_id and published));
create policy "Admin moderates other members reviews" on public.reviews for update to authenticated
  using (status = 'pending' and author_id <> (select auth.uid())
    and exists (select 1 from public.admins where user_id = (select auth.uid())))
  with check (author_id <> (select auth.uid())
    and exists (select 1 from public.admins where user_id = (select auth.uid())));

create function public.limit_review_submissions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize inserts by author so concurrent submissions cannot bypass the cap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.author_id::text, 0));
  if (select count(*) from public.reviews where author_id = new.author_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily review limit reached';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_review_submissions() from public, anon, authenticated;
create trigger limit_review_submissions before insert on public.reviews for each row execute function public.limit_review_submissions();

commit;
