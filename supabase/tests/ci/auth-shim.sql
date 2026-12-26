-- Disposable PostgreSQL CI ONLY. This is NOT a Supabase migration or Auth implementation.
-- Mimic only role names, auth.users ID references and auth.uid claim lookup so the
-- actual Postgres engine executes the migrations, RLS, and RPC transactions.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create table auth.users (id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now(),is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
