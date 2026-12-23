-- Review project identity first. Run only on an isolated development project:
-- psql -X -v ON_ERROR_STOP=1 -v accounts_json='<JSON role-to-Auth-UUID object>' -f supabase/provision/development-pilot.sql
-- Input must contain exactly eight distinct, already invited/confirmed test users.
\if :{?accounts_json}
  begin;
  select nearby_private.provision_pilot(:'accounts_json'::jsonb) as development_pilot_organization;
  commit;
\else
  \echo 'Missing accounts_json. Provision existing invited test users only.'
  \quit 1
\endif
