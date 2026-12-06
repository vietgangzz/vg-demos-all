begin;
-- One row per place (v1..v5 = votes for 1..5 stars) so the app needs a single small request.
create view public.place_readiness_summary as
  select place_id,
    coalesce(sum(votes) filter (where stars = 1), 0)::integer as v1,
    coalesce(sum(votes) filter (where stars = 2), 0)::integer as v2,
    coalesce(sum(votes) filter (where stars = 3), 0)::integer as v3,
    coalesce(sum(votes) filter (where stars = 4), 0)::integer as v4,
    coalesce(sum(votes) filter (where stars = 5), 0)::integer as v5
  from public.place_readiness_counts group by place_id;
revoke all on public.place_readiness_summary from public;
grant select on public.place_readiness_summary to anon, authenticated;
commit;
