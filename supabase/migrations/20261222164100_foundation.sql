-- Phase One baseline. Apply only to a fresh dedicated development project.
-- No demo personal data, privileged secrets, live payment handling or public writes.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','suspended')),
  created_at timestamptz not null default now()
);
create table public.memberships (
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references public.profiles(id),
  role text not null check (role in ('organization_admin','merchant','rider','owner','outlet','carrier','transport_partner','staff')),
  active boolean not null default true,
  primary key (organization_id,user_id,role)
);
create index memberships_user_idx on public.memberships(user_id) where active;

create schema if not exists nearby_private;
revoke all on schema nearby_private from public, anon, authenticated;
grant usage on schema nearby_private to authenticated;
create function nearby_private.is_member(org_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.memberships m
    where m.organization_id = org_id and m.user_id = (select auth.uid()) and m.active)
$$;
revoke all on function nearby_private.is_member(uuid) from public, anon, authenticated;
grant execute on function nearby_private.is_member(uuid) to authenticated;

create table public.modules (
  id text primary key,
  name text not null,
  status text not null check (status in ('planned','coming_soon','internal_preview','pilot','live','paused','retired'))
);
insert into public.modules(id,name,status) values
  ('logistics','Logistics','internal_preview'), ('market','Market','coming_soon'),
  ('spaces','Spaces','coming_soon'), ('transport','Transport','coming_soon'),
  ('mobility','Mobility','coming_soon'), ('packaging','Packaging','coming_soon'),
  ('fulfilment','Fulfilment','coming_soon'), ('returns','Returns','coming_soon'),
  ('business-tools','Business Tools','coming_soon'), ('protection','Protection','coming_soon'),
  ('autocare','AutoCare','coming_soon'), ('intelligence','Intelligence','coming_soon');

-- Coordinates are optional; introduce spatial indexes and coverage with PostGIS
-- at the integration milestone, after validating the hosted extension.
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  organization_id uuid references public.organizations(id),
  label text not null,
  country_code text not null default 'NG' check (country_code ~ '^[A-Z]{2}$'),
  locality text not null,
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  check ((latitude is null) = (longitude is null)),
  created_at timestamptz not null default now()
);
create index locations_owner_idx on public.locations(owner_id);
create table public.providers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  display_name text not null,
  module_id text not null references public.modules(id),
  status text not null default 'pending' check (status in ('pending','verified','paused')),
  created_at timestamptz not null default now()
);
create index providers_org_idx on public.providers(organization_id);
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  provider_id uuid not null references public.providers(id),
  origin_id uuid not null references public.locations(id),
  destination_id uuid not null references public.locations(id),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  pricing_components jsonb not null default '{}'::jsonb check (jsonb_typeof(pricing_components) = 'object'),
  source text not null check (source in ('demo','provider','manual')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  unique (id, customer_id, provider_id)
);
create index quotes_customer_idx on public.quotes(customer_id);
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  provider_id uuid not null references public.providers(id),
  quote_id uuid not null,
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  tracking_reference text not null unique,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'booked' check (status in ('booked','picked_up','in_transit','delivered','cancelled','exception')),
  created_at timestamptz not null default now(),
  foreign key (quote_id, customer_id, provider_id) references public.quotes(id, customer_id, provider_id),
  unique (customer_id,idempotency_key)
);
create index bookings_provider_idx on public.bookings(provider_id);
create table public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id),
  status text not null check (status in ('booked','picked_up','in_transit','delivered','cancelled','exception')),
  source text not null check (source in ('demo','provider','operator')),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now()
);
create index tracking_events_booking_idx on public.tracking_events(booking_id,occurred_at);
-- Reserved finance schema. Server-only, no live payment or balance APIs.
-- Transactional posting, balance invariants, immutable reconciliation and audit
-- are production-foundation work; no funds may be recorded in this baseline.
create table public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id),
  code text not null unique,
  category text not null check (category in ('asset','liability','equity','revenue','expense')),
  currency text not null default 'NGN' check (currency = 'NGN')
);
create table public.ledger_batches (
  id uuid primary key default gen_random_uuid(),
  external_reference text not null unique,
  state text not null default 'draft' check (state = 'draft'),
  created_at timestamptz not null default now()
);
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.ledger_batches(id),
  account_id uuid not null references public.ledger_accounts(id),
  side text not null check (side in ('debit','credit')),
  amount_minor bigint not null check (amount_minor > 0)
);
-- Prevent browser writes and default privileges from opening new surfaces.
revoke all on table public.profiles, public.organizations, public.memberships, public.modules,
 public.locations, public.providers, public.quotes, public.bookings, public.tracking_events,
 public.ledger_accounts, public.ledger_batches, public.ledger_entries from public, anon, authenticated;
grant select on public.modules to anon, authenticated;
grant select on public.profiles, public.organizations, public.memberships, public.locations,
 public.providers, public.quotes, public.bookings, public.tracking_events to authenticated;

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.modules enable row level security;
alter table public.locations enable row level security;
alter table public.providers enable row level security;
alter table public.quotes enable row level security;
alter table public.bookings enable row level security;
alter table public.tracking_events enable row level security;
alter table public.ledger_accounts enable row level security;
alter table public.ledger_batches enable row level security;
alter table public.ledger_entries enable row level security;

create policy profiles_self_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy organizations_member_read on public.organizations for select to authenticated using (nearby_private.is_member(id));
create policy memberships_self_read on public.memberships for select to authenticated using (user_id = (select auth.uid()) and active);
create policy modules_public_read on public.modules for select to anon,authenticated using (true);
create policy locations_owner_read on public.locations for select to authenticated using (owner_id = (select auth.uid()));
create policy providers_member_read on public.providers for select to authenticated using (nearby_private.is_member(organization_id));
create policy quotes_customer_read on public.quotes for select to authenticated using (customer_id = (select auth.uid()));
create policy bookings_customer_read on public.bookings for select to authenticated using (customer_id = (select auth.uid()));
create policy tracking_customer_read on public.tracking_events for select to authenticated using (
  exists (select 1 from public.bookings b where b.id = booking_id and b.customer_id = (select auth.uid()))
);
-- No policies for ledger tables, and no client write policies anywhere.
commit;
