begin;
-- Upgrade the generic location scaffold to merchant payment profiles.
alter table public.places drop constraint places_category_check;
update public.places set category = case category
  when 'Cà phê' then 'Ẩm thực' when 'Không gian xanh' then 'Dịch vụ'
  when 'Văn hóa' then 'Dịch vụ' else category end;
alter table public.places add constraint places_category_check
  check (category in ('Xăng dầu', 'Siêu thị', 'Điện tử', 'Điện máy', 'Ẩm thực', 'Dịch vụ'));
alter table public.places
  add column chain text not null default '' check (char_length(chain) <= 120),
  add column accepted_cards text[] not null default '{}' check (
    accepted_cards <@ array['Visa', 'Mastercard', 'JCB', 'UnionPay', 'American Express', 'NAPAS']::text[]
    and array_position(accepted_cards, null) is null),
  add column readiness integer not null default 0 check (readiness between 0 and 5),
  add column surcharge text not null default 'unknown' check (surcharge in ('unknown', 'none_reported', 'reported')),
  add column payment_conditions text not null default '' check (char_length(payment_conditions) <= 1000),
  add column verification_source text not null default 'unverified'
    check (verification_source in ('unverified', 'chain_policy', 'merchant', 'community')),
  add column source_note text not null default '' check (char_length(source_note) <= 500),
  add column source_url text not null default '' check (char_length(source_url) <= 1000 and (source_url = '' or source_url ~ '^https://[^[:space:]]+$')),
  add column last_verified_on date check (last_verified_on <= current_date),
  add constraint verification_evidence_required check (
    (verification_source = 'unverified' and last_verified_on is null)
    or (verification_source <> 'unverified' and last_verified_on is not null and char_length(btrim(source_note)) > 0)),
  add constraint chain_policy_source_required check (verification_source <> 'chain_policy' or source_url <> '');

grant insert (chain, accepted_cards, readiness, surcharge, payment_conditions, verification_source, source_note, source_url, last_verified_on)
  on public.places to authenticated;
grant update (chain, accepted_cards, readiness, surcharge, payment_conditions, verification_source, source_note, source_url, last_verified_on)
  on public.places to authenticated;
-- Existing admin-only RLS policies also protect all added columns.
commit;
