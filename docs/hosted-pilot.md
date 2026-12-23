# Hosted development pilot — Vercel
This is a small-scale, invite-only logistics pilot on the existing Nearby foundation. The public GitHub Pages design review stays unchanged and must never receive real passwords. Other dashboards remain illustrative, with no real dispatch, live rates, payments, or commercial transactions.

## Prepare the dedicated deployment
1. Sign in to the Nearby-owned Vercel account and confirm the correct GitHub repository, `NearbyPlatform/nearby-platform`. Do not use a personal project or account. Check plan eligibility: Hobby is restricted to personal, noncommercial use; do not start a paid plan or a trial that could incur charges without explicit owner approval. See https://vercel.com/docs/plans/hobby and https://vercel.com/docs/plans/pro.
2. Import the repository from the reviewed main branch. Keep repository root, Node.js 24, framework Other, and the checked-in `vercel.json` as source of truth. `npm run build:hosted` outputs only UI assets under `dist/hosted`. The Web handler in `api/v1/database/dispatch.js` serves only the allowlisted database pilot endpoints, not the local demo APIs.
3. Configure **only** the dedicated approved HTTPS deployment using Vercel environment variables. Never put secrets in source, browser code, or any public-prefixed variables. Do not copy keys from any other project.
   - `SUPABASE_URL=https://luagvdfbtywozdfclldu.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY`: use the dedicated project's publishable key (or legacy anon key); no secret/service-role key.
   - `NEARBY_HOSTED_ORIGIN`: exact stable HTTPS origin (no path, trailing slash, port, query or wildcard), after observing the deployed URL.
   - `NEARBY_HOSTED_ENABLE=false`: initial deploy. Leave disabled in untrusted preview branches; never activate those previews.
4. Validate the approved URL serves the hosted UI with no credential inputs while disabled, availability returns JSON with `ready:false`, API rejects other origins, legacy demo endpoints are unavailable, TLS and CSP work, and no private files are publicly served. Confirm the file-based dispatcher uses exactly one allowlisted route selector, especially shipment IDs and multiple Set-Cookie headers. No wildcard rewrite is required. If platform behavior differs from the tests, fix and retest before activation.
5. Configure distributed platform-wide abuse controls, including WAF per-IP rate limits on login and other API traffic (include rewritten endpoint where applicable), confirm Supabase Auth rate limits and logging privacy. Warm-instance limits in code are only supplemental, not a distributed limiter. No public signup; email verification remains enabled. Review privileged account recovery and MFA requirements, monitoring, deployment access, database capacity and backup strategy.
6. Create distinct authorized development identities in the dedicated Supabase project. Provision one role per selected identity using the reviewed SQL procedure in [Supabase setup](supabase-setup.md). No shared passwords, self-assigned roles, synthetic real-world identity or service-role key in the app. Confirm rider/hub assignments and explicit pilot enablement. Built-in email limits may prevent sending all invites together; check Auth settings before sending invitations.
7. Once the security gate is verified, enable `NEARBY_HOSTED_ENABLE=true` exclusively for the approved origin and redeploy. Confirm `/api/v1/database/dispatch?nearby_route=availability` is ready. The browser will show portal sign-in only then. Verify no browser-visible token or refresh token, two scoped Secure/HttpOnly/SameSite Strict cookies, role grant enforcement, logout and expiry. Review the disabled gate again on any alternate deployment.
8. Test actual devices: separate customer, merchant, rider, hub, vehicle owner, carrier, transport partner and administrator identities. At minimum, customer books a local route; rider collects; hub receives; rider delivers; customer refreshes on another phone. Test interstate route, unrelated merchant isolation, customer cannot access admin, duplicate booking retries, and persistence across deployment restart. Record results. Do not announce production readiness until all modules and commercial security gates are met.

## Verification
`npm run verify` includes Web Request adapter security, role, cookie and static-build tests; `npm run build:hosted` verifies the output. CI also exercises the adapter against a disposable actual local Supabase Auth/database stack. These checks do not substitute for live Vercel routing or physical-device acceptance.

## Rollback
Set `NEARBY_HOSTED_ENABLE=false` and redeploy the approved origin; disable pilot access in the database if necessary. Preserve existing test records. Do not delete accounts or reset the hosted database to roll back application code. No hosted accounts or grants are created by deploying this code. Never rerun previously applied migrations; reconcile migration history first as described in the Supabase handoff.

## Verified implementation record — 2026-12-23
The reviewed changes in pull request #25 passed 61 automated tests, the foundation (including browser smoke) workflow, database migration/access tests, and actual local Supabase integration. The hosted Web adapter against the disposable Supabase stack verified an interstate booking, separate secure sessions, unauthorized role denial, rider/hub handoffs, and persisted customer refresh across a fresh adapter instance. [Review PR and checks](https://github.com/NearbyPlatform/nearby-platform/pull/25). The deployed Vercel runtime and physical phones have not been verified; no hosted credentials or active pilot records were created.

## Initial hosted deployment record — 2026-12-23
- Dedicated Vercel team: `NEARBY` (`nearby10`), Hobby, no upgrade or paid subscription activated. Restricted to non-commercial development evaluation.
- Project: `nearby-platform`; verified stable origin: https://nearby-platform-nearby10.vercel.app
- The Git integration was rejected with `repo_no_access`; the GitHub namespaces list was empty. The existing dedicated repository stays authoritative. No account transfer or repository visibility change was made. Deployments currently use 25 explicitly allowlisted files, each checked against the exact Git blob hash and uploaded with a content digest. Until the Git integration is eligible and authorized, deploy only verified revisions manually.
- Final disabled runtime deployment: `dpl_Dp3gSEBK1r71dzbtuxAHFVgW8JMn`, exact runtime source from PR #26 commit `4e2e5f99ac5f649493ae78b354abde6d8639f29d`, merged after all three workflows passed (62/62 unit tests plus browser, database and actual local Supabase integration). A live routing discrepancy was corrected by replacing the wildcard rewrite with `/api/v1/database/dispatch?nearby_route=...`.
- Approved availability returned HTTP 200 with `ready:false`; session returned HTTP 503; alternate hostname HTTP 403; duplicate route selector and retired function HTTP 404. Static root, CSS and JS returned HTTP 200 with security/no-store headers; legacy demo route, environment file and migration SQL returned HTTP 404. No elevated keys or project data exposed.
- Production-scoped dedicated Supabase URL, publishable key and exact approved origin are configured; `NEARBY_HOSTED_ENABLE=false` for both preview and production. Default Vercel Authentication remains enabled and was observed redirecting an unauthenticated browser to Vercel sign-in.
- Firewall is enabled; one validated **log-only** rule observes the database API and retired internal endpoint. Enforcement, per-IP distributed rate limiting, review of WAF usage/costs, hosted tester invitation and actual device testing remain required before activation. The hosted database has not been provisioned with users or role grants in this phase.
- Do not weaken deployment protection or enable the pilot merely to make the URL publicly accessible. Validate controlled access, real Auth cookies, role isolation and WAF enforcement first.

## Connected operations (next additive release)
A new development-only coordination panel uses the same database shipment for customer, merchant, rider, vehicle owner, hub, carrier, transport partner and administrator. Local shipments omit linehaul; interstate shipments require manifest and arrival. Sender readiness, vehicle readiness and carrier acceptance precede collection; hub receipt precedes linehaul arrival; confirmed delivery precedes admin review. The SQL migration initially leaves enrollment disabled and preserves existing bookings. After migration tests pass, explicitly bind the four assigned existing participant accounts with `nearby_private.provision_connected_operations`, deploy the verified hosted build, and only then enable `connected_config.enroll_new`. New actions are access-checked and idempotent; no direct table writes are available to clients. Use Refresh to synchronize across devices. No real deliveries, payments, map geocoding or commercial dispatch are enabled. Other ecosystem modules remain clearly marked illustrative.

### Parcel declaration and private photo evidence

The customer and merchant booking forms require actual weight (0.01–25 kg, two decimals) and a 3–250 character contents description. Handling choices and optional packaging instructions are preserved in the authoritative quote and booked shipment. Pilot rate calculation remains the existing size-based illustrative rate; actual weight is not yet a commercial pricing input.

An optional mobile-selected image is decoded and re-encoded to a bounded JPEG in the browser (15 MB original limit, approximately 90 KB compressed maximum, metadata removed). The quote RPC accepts validated parcel information, stores the photo in the private quote row, and only exposes `hasPhoto` in ordinary booking and operation payloads. The separate photo RPC checks active portal grants and shipment-specific assignment/ownership; no public object URL is generated. A quote request may store a photo before booking; use synthetic packed-parcel images only during the pilot and never include IDs, address labels or private documents. A photo is a sender declaration, not verification, insurance, or proof of condition.

Deploy the additive parcel migration alongside the new API/UI and refresh any old browser tab: the old four-argument quote RPC is intentionally no longer callable by authenticated users. Existing bookings remain readable without a declaration. Production requires retention/expiry policy for abandoned quote evidence, file scanning, larger-payload storage and carrier-specific weight/size eligibility and tariffs.

### Department-specific operational command centres

The connected homepage now puts the authenticated portal's own work first and keeps disconnected practice records visually separate. The database remains authoritative; no new permissions or workflow transitions were introduced.

| Portal | Primary job surface | Operational stage filters |
|---|---|---|
| Customer | Quick send and tracking; parcel preparation desk | Prepare parcel / ready for pickup / on the move / delivered |
| Merchant | Packing and fulfilment; new shipment shortcut | To pack / ready for pickup / shipped |
| Rider | Next actionable assignment, pickup/delivery stops | To collect / hub handover / to deliver / delivered |
| Vehicle owner | Declared active parcel load and readiness queue (not actual fleet capacity) | Readiness requests / confirmed / journey complete |
| Hub / outlet | Intake and parcel evidence | Expected / awaiting receipt / receipt recorded |
| Courier / carrier | Dispatch acceptance and participant readiness | To accept / active coordination / delivered |
| Transport partner | Interstate route groups with actual manifest/arrival progress | Manifest pending / arrival pending / arrival confirmed |
| Administrator | Assigned shipment reviews, not global production analytics | In journey / review due / reviewed |

All stages and metrics come from the existing scoped operations response. Ready actions are derived only from server-authorized action flags, sorted first; old records without declared weight are counted separately. Each queue supports stage filters, search by shipment reference, area or description, refresh, and opening its next assignment. The connection panel explains the handover sequence. For interstate, manifest confirmation occurs before pickup; linehaul arrival after hub receipt. The original sample records and service concept areas remain accessible and explicitly labeled non-operational; sample capabilities use their relevant record facts and participating departments, rather than pretending to be fully integrated services.

Mobile/desktop browser acceptance covers all eight layouts, actual stage filtering, reference search, focus, participant actions, photo evidence, role isolation, and 42 existing sample capabilities. Physical device acceptance is still required.

### Connected network operations (pilot)

Apply `supabase/migrations/20261223190000_network_operations.sql` after the parcel/department migrations. It is additive and initially disabled for new enhanced enrollments. After the API and UI are deployed and tests pass, enable enrollment in the **development** project using the SQL editor:

```sql
update nearby_private.network_config set enabled=true where singleton;
select enabled from nearby_private.network_config where singleton;
```

To stop new enhanced enrollments, set enabled=false. Existing enhanced records retain their custody and delivery verification requirements; do not bypass them or delete the private tables. Historic shipments remain on the existing pilot workflow. Verify the migration in the disposable Supabase stack before enabling the development project.

The network desk connects the eight server-assigned roles using a scoped snapshot and automatic active-screen updates (12 seconds, backing off to 60 seconds on failure; no background push). Fleet owners register pilot capacity; the carrier reserves an eligible registered vehicle for the enrolled rider, and the rider reports duty and service region. Hub staff independently receive and release a matching reference. A recipient PIN is available to the sender, not the rider; repeated incorrect attempts are locked temporarily. Optional parcel-only delivery photo evidence remains private. QR codes are generated locally; supported browser image decoding and manual reference entry are provided. The customer and merchant may enter fictional precise addresses and select MapLibre pins, including within a single area. Distance is straight-line, not a driving ETA; device position is opt-in, one-shot, assignment-scoped and disappears from the snapshot after five minutes or when stopped/delivered. This is not background location tracking. No geocoding, route optimization, live multi-rider marketplace, SMS, email, or push provider is configured. In-app updates have per-user read receipts.

The ledger is a simulated, integer-kobo allocation only, recorded after verified delivery and review. Illustrative distribution: rider 25%, owner 20%, hub 10%, carrier 30% local/20% interstate, transport partner 10% interstate, platform remainder. No commercial tariff or commission has been approved, and no wallet cash, payment collection or payout is enabled. Use fictional addresses and parcel imagery for testing; do not enter real customer or recipient data. Physical-device/commercial readiness requires independent acceptance and additional production integrations, retention and operational policies.
