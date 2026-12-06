-- Run AFTER creating a confirmed Auth user in the Supabase Dashboard.
-- Replace the email below. This script fails clearly if no matching user exists.
-- It cannot replace a different administrator silently.
do $$
declare
  admin_id uuid;
begin
  select id into admin_id from auth.users
  where lower(email) = lower('REPLACE_WITH_ADMIN_EMAIL');
  if admin_id is null then
    raise exception 'Create the admin in Authentication > Users first, then replace the email in this script.';
  end if;
  insert into public.admins (singleton, user_id) values (true, admin_id);
end $$;
