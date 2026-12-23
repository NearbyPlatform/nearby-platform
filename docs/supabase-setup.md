# Nearby Supabase integration — development handoff

## Boundary and status

The public GitHub Pages portal is a static design review, not an authenticated backend and never a place to enter real passwords. The opt-in database mode uses the same premium UI, real Supabase Auth, a publishable/legacy anon application key and the individual user's JWT. Security-definer RPCs have pinned search paths, explicit role/ownership/assignment checks and restricted grants. Direct tables remain RLS protected; client writes and privilege grants are denied. Both migrations are additive. The new pilot is disabled until explicitly provisioned.

Database-backed functionality in this phase is **Logistics only**: sample local/same-state/interstate quotes, one transactional booking per quote, a server-selected individual rider/hub assignment, ordered event updates, retry protection, and persisted customer/partner views. Other dashboard tools remain design samples. Addresses, rate cards, assigned pilot partners and parcel tracking are synthetic; no funds, real dispatch, or live carrier integration. This is a controlled development release, not production.

## Hosted development deployment record — 2026-12-23

The Nearby-owned Free-plan Supabase project in EU West (Ireland) was recovered via the verified Nearby GitHub account. The signed-in dashboard and a read-only SQL preflight confirmed a fresh project (zero public tables, zero Nearby functions/private schema, zero Auth users).

Both migrations were applied manually through that project's SQL Editor, in order, from the exact tested main commit `8286d14fd35c754c05672c378251e9067bf7dedf`. Their SQL Editor selections were checked against the source SHA-256 before execution; both returned success.

| Migration | SHA-256 |
|---|---|
| `20261222164100_foundation.sql` | `7372afed33c5a0a2af47ee1aaada4f631c8e3689b8461aa7129fd5c5d6634ed9` |
| `20261223050000_persistent_logistics.sql` | `c9ae8d282706a26f5345b5cafd8a9e150f13bf61c1a91ec91903976d4826a70d` |

Verified against hosted database catalogs and dashboard:

- 13 public tables, all 13 with RLS enabled; 5 private tables; 10 public policies.
- 5 pilot RPCs: zero executable by anonymous callers, all 5 available to authenticated callers subject to explicit authorization.
- Zero client-writable tables across public and Nearby private schemas; neither anonymous nor authenticated callers can execute the privileged provisioning function.
- 12 module registry entries; zero Auth users, portal grants, bookings, or active pilots.
- Public signup disabled, email confirmation retained, anonymous sign-in disabled, Email provider enabled. No credentials, personal records, or paid service were created.

**Do not rerun either migration on this project.** SQL Editor execution applies the SQL but does not establish a CLI migration-history record. Before any future `supabase db push`, use the official CLI with the **verified Nearby development project**; inspect migration history and compare the hosted schema with the tested source. If both versions are still missing in history, use the CLI's documented `supabase migration repair --status applied` for exactly these existing versions, confirming the remote target and inspecting history afterward. Do not repair unverified migrations, reset hosted data, or bypass the review. Then run a dry-run for any new migrations. See https://supabase.com/docs/reference/cli/supabase-migration-repair.

**Remaining:** configure secure hosted application runtime; provision authorized distinct test identities; validate actual hosted Auth and logistics across phones. The pilot remains disabled until provisioning is complete. The public GitHub Pages site remains design-only. No paid plan was enabled. The project URL and publishable key can be configured in ignored local environment or authorized Nearby-owned hosting settings; never use an elevated key in the app.

## 1. Prepare the separate Nearby project

1. For a **new** deployment, create an isolated project such as `nearby-dev` in Nearby's dedicated Supabase account, not your personal project and not production. For the existing hosted development project, use the deployment record above instead; do not create a duplicate. Verify organization, region, ownership and billing plan. Use the free plan for eligible development usage. Keep real customer data out of it.
2. Connect the dedicated account to the development assistant where possible; share only the project ref or dashboard URL. Never paste a password, access token, secret/service-role key, JWT secret, or database connection string into chat or Git.
3. On a trusted workstation, install the Supabase CLI and an available Docker-compatible container runtime; install PostgreSQL client tools for `psql`. The CI integration uses CLI 3.8.0. Run `supabase init` in the repository if configuration has not yet been generated. Review the non-secret CLI-generated config; never commit local status output or secrets. Start a fresh disposable local project with `supabase start`. The migrations create and test the required schema. Never use a remote reset.

## 2. Verify before linking or applying to hosted development

- `npm ci --ignore-scripts --no-audit --no-fund && npm run verify`
- CI workflow `Database migration and access tests` executes both migrations on PostgreSQL 16 with a narrowly scoped Auth-claim shim. This checks real SQL, not the hosted Auth platform.
- CI workflow `Supabase Auth and persistence integration` runs a disposable full stack, real Auth account creation, actual RPC/role authorization, concurrency/retry and API-restart persistence. Verify the current commit result. This neither deploys nor accesses a hosted project.
- For a manual local full-stack exercise, run from the repository root after applying both migrations to a **fresh disposable local project**:

  ```sh
  umask 077
  supabase status -o env > /tmp/nearby-supabase-local.env
  NEARBY_DISPOSABLE_LOCAL=1 npm run test:supabase:local -- /tmp/nearby-supabase-local.env
  rm -f /tmp/nearby-supabase-local.env
  supabase stop --no-backup
  ```

  The test intentionally creates eight local-only Auth accounts and synthetic records; all local data is disposable. It checks correct role, wrong-role denial, independent sessions, server-authoritative pricing, duplicate booking, sequential handoff and recovery after restart. It refuses non-loopback API/database destinations and already provisioned pilots. Do not run it against hosted or valuable local data.

- After verified migration and access testing, sign in using the official CLI's secure login, verify the dedicated project reference and inspect its migration history. Then use `supabase link --project-ref <nearby-dev-ref>`, `supabase db push --dry-run`, and review the exact two migration files. Apply with `supabase db push` only once the chosen project and intended migration are confirmed. Do not reset or run privileged test fixtures against that hosted database.

## 3. Invite and grant test accounts (only after schema verification)

Invite or create eight distinct confirmed test identities using Supabase Auth in the development project's dashboard. Configure invite-only usage; disable public sign-up for this controlled pilot. Set credentials using the verified Auth flow and share each invite privately with the corresponding tester, not in source or a chat. Supabase Auth user IDs, not email strings or the frontend portal, determine permissions.

For a database administrator, the reviewed helper `supabase/provision/development-pilot.sql` atomically provisions **existing** identities, grants one role per account, creates a synthetic development organization/provider catalog, and designates the exact rider and hub. No account is automatically made an administrator. Fill all eight keys of a local JSON object with their distinct Auth UUIDs: customer, merchant, rider, owner, outlet, carrier, transport_partner, administrator. Use the project connection in a secure local environment:

```sh
psql -X -v ON_ERROR_STOP=1 -v accounts_json='<local JSON object of verified Auth user UUIDs>' -f supabase/provision/development-pilot.sql
```

Use a confirmed development database connection through protected environment variables or your secure SQL client. This helper refuses reprovisioning an existing pilot. For a subsequent test grant/revocation, review individual `public.portal_access` and exact assignment records as a database administrator; clients cannot write them. To pause the entire pilot: `update nearby_private.pilot_config set enabled=false where singleton;`. Role revocation denies new RPCs and direct pilot table reads. Never grant a privileged role merely because a user requests it.

## 4. Run the connected development app

Copy `.env.example` to ignored `.env`. Set `NEARBY_MODE=database`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the development project's publishable or legacy anon key). No elevated secret key is required or accepted by the app. Keep `HOST=127.0.0.1`.

```sh
npm run pilot:database
```

Open `http://127.0.0.1:3000/role-pilot-v1.html?mode=database&portal=customer` or replace customer with another granted role. The application submits email and password only to its same-origin development API, which contacts Supabase Auth and validates portal access through the user's token. It uses short-lived HTTP-only, SameSite=Strict cookies (Secure when using TLS); refresh tokens are not retained. A reload resumes while the token is valid; expiry requires sign-in again. Logout clears local cookies and requests scope-local sign out; already issued access tokens may remain valid until expiry. Server and database never create a role from browser input. The database pilot is loopback-only until the hosted security gate; public Pages cannot collect passwords.

## 5. Physical multi-phone rollout gate

Deploy to eligible Nearby-owned development hosting only after review: HTTPS, secure cookies, trusted host/origin settings, abuse limits, log redaction, verified invite-only Auth, secure recovery/MFA for privileged roles, project isolation, list pagination/capacity and backup/restore. Never put service-role keys in frontend code, Vercel public variables, or this API. The separate Vercel Web Request adapter and hosted UI build are prepared; actual Vercel routing, TLS and cookie delivery must still be validated on the approved hosted origin. See [Hosted pilot runbook](hosted-pilot.md). This phase stores real Auth sessions/records in development but rates and logistics are synthetic.

Then invite the three testers, have the customer compare/book, rider collect, hub receive and rider deliver. Refresh the customer's shipment activity on a separate phone. Validate unrelated accounts cannot see or act on the shipment, expired role access is blocked, and records survive the API restart. Future slices add real address search and routing, operator assignment management, notifications/realtime, provider sandbox/payment integrations and other roadmap modules. No commercial launch until all acceptance gates pass.

Official guidance: https://supabase.com/docs/guides/local-development/cli/getting-started · https://supabase.com/docs/guides/getting-started/api-keys · https://supabase.com/docs/guides/database/functions
