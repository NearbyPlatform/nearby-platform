-- Execute as a privileged test runner against local disposable Supabase only.
-- The rollback removes all synthetic test fixtures. Never run on production.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000001','sample-a@example.invalid'),
 ('00000000-0000-4000-8000-000000000002','sample-b@example.invalid');
insert into public.profiles(id,display_name) values
 ('00000000-0000-4000-8000-000000000001','Sample A'),
 ('00000000-0000-4000-8000-000000000002','Sample B');
insert into public.organizations(id,name) values
 ('00000000-0000-4000-8000-000000000003','Synthetic org A'),
 ('00000000-0000-4000-8000-000000000004','Synthetic org B');
insert into public.memberships(organization_id,user_id,role) values
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','staff'),
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','staff');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'Profile isolation failed'; end if;
  if (select count(*) from public.organizations) <> 1 then raise exception 'Organization isolation failed'; end if;
  if (select count(*) from public.memberships) <> 1 then raise exception 'Membership isolation failed'; end if;
  if (select count(*) from public.modules) <> 12 then raise exception 'Module registry missing entries'; end if;
  if has_table_privilege(current_user,'public.memberships','INSERT') then raise exception 'Membership escalation possible'; end if;
  if has_table_privilege(current_user,'public.ledger_entries','SELECT') then raise exception 'Ledger exposed'; end if;
end $$;
reset role;
set local role anon;
do $$
begin
  if (select count(*) from public.modules) <> 12 then raise exception 'Public module read failed'; end if;
  if has_table_privilege(current_user,'public.profiles','SELECT') then raise exception 'Anonymous profile access'; end if;
  if has_table_privilege(current_user,'public.bookings','INSERT') then raise exception 'Anonymous booking writes'; end if;
end $$;
reset role;
rollback;
