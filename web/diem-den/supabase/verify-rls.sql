-- Optional manual regression: run in a disposable project AFTER migration.
-- Everything is rolled back. A failure aborts the transaction.
begin;
insert into public.places (name, category, city, address, description, latitude, longitude, published)
values ('__rls_public_check__', 'Ẩm thực', 'Test', 'Test', 'RLS check', 0, 0, true),
       ('__rls_draft_check__', 'Ẩm thực', 'Test', 'Test', 'RLS check', 0, 0, false);
set local role anon;
do $$
begin
  if exists (select 1 from public.places where name = '__rls_draft_check__') then
    raise exception 'RLS failure: anonymous user can read a draft';
  end if;
  if not exists (select 1 from public.places where name = '__rls_public_check__') then
    raise exception 'RLS failure: anonymous user cannot read published places';
  end if;
  begin
    insert into public.places (name, category, city, address, description, latitude, longitude)
    values ('__unauthorized__', 'Ẩm thực', 'Test', 'Test', 'Test', 0, 0);
    raise exception 'RLS failure: anonymous user can insert';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
-- An authenticated role without a JWT subject must also have no write access.
set local role authenticated;
do $$
begin
  if exists (select 1 from public.places where name = '__rls_draft_check__') then
    raise exception 'RLS failure: non-admin can read draft';
  end if;
  begin
    insert into public.admins (singleton, user_id) values (true, gen_random_uuid());
    raise exception 'RLS failure: non-admin can grant admin access';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.places (name, category, city, address, description, latitude, longitude)
    values ('__unauthorized__', 'Ẩm thực', 'Test', 'Test', 'Test', 0, 0);
    raise exception 'RLS failure: non-admin can insert';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
