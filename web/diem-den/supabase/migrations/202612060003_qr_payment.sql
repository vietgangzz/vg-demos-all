begin;
-- Payment methods now include 'QR Code' (VietQR / NAPAS 247) next to the card networks.
do $$
declare c record;
begin
  for c in select conrelid::regclass as tbl, conname from pg_constraint
    where contype = 'c' and (
      (conrelid = 'public.places'::regclass and pg_get_constraintdef(oid) like '%accepted_cards%')
      or (conrelid = 'public.reviews'::regclass and pg_get_constraintdef(oid) like '%card_network%'))
  loop execute format('alter table %s drop constraint %I', c.tbl, c.conname); end loop;
end $$;
alter table public.places add constraint places_accepted_cards_check check (
  accepted_cards <@ array['Visa', 'Mastercard', 'JCB', 'UnionPay', 'American Express', 'NAPAS', 'QR Code']::text[]
  and array_position(accepted_cards, null) is null);
alter table public.reviews add constraint reviews_card_network_check
  check (card_network in ('Visa', 'Mastercard', 'JCB', 'UnionPay', 'American Express', 'NAPAS', 'QR Code'));
commit;
