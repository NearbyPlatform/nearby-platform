# Nearby — one platform, gradual capacity

**Product principle:** The prototype is the small-scale first release of Nearby's intended platform, not a disposable visual mock. Quality, the brand, role-specific workflows, API contracts, security boundaries and information architecture are not reduced because the infrastructure is temporarily small. Design review may improve the shared interface; it must not become a separate fork. Synthetic data is visibly identified as such until a service is genuinely connected.

Use the [master roadmap coverage](master-plan-coverage.md) as the scope register. Eight workspaces and twelve service areas remain the full target. Ship working vertical slices rather than marking a concept screen as an operational service.

## Environment ladder

| Environment | Purpose | Infrastructure and data |
|---|---|---|
| Public design review | Explore the exact shared web design and deterministic sample Logistics workflow | GitHub Pages, browser-local data, fictional identities and area fixtures; no API connection |
| Local connected pilot | Exercise real HTTP requests, authoritative quotes, idempotent bookings and status changes | Same frontend, same shared domain, loopback Node API, volatile server memory; synthetic sessions only |
| Private hosted pilot | Demonstrate persistent end-to-end workflows at limited capacity | Eligible hosting trial/plan, isolated Nearby development Supabase project, synthetic data and approved sandbox integrations; access-controlled demo |
| Staging | Validate the release candidate | Separate Supabase project, scoped secrets, sandbox provider accounts, load/failure/restore testing and real device acceptance |
| Production | Commercial operations at approved capacity | Appropriately licensed paid hosting/database and provider services, verified Auth, transactional writes, monitored operations, real partner agreements and explicit rollout gates |

Plans, quotas and licensing must be checked at deployment. Vercel Hobby is restricted to personal/noncommercial use; do not treat a commercial business demonstration as automatically eligible. Use an eligible trial or approved hosting alternative; obtain approval before paid activation or renewal. Supabase Free is appropriate only for eligible low-risk development workloads; free projects may pause and limits apply. Upgrade before reliability is required. Never put production/customer data into the synthetic environments. No paid resource has been activated for this milestone.

## Current implementation

- UI: the existing mobile-first Glass V3.1 system is shared by both modes. Platform Preview v1 is the release entry and legacy URLs are maintained. Account identifies the data mode.
- Core: `apps/web/logistics-contract.js` is framework-independent browser-safe domain code imported by the Node API and static UI. Canonical sample point IDs determine route type and fare components; browser-provided amounts, labels or route types are never authoritative.
- Adapter: public/demo export uses `createPreviewStore`; opt-in `?mode=server` uses `createConnectedPreviewStore` with the same UI flow and API-generated results. Same-origin HTTP-only demo cookies, input validation, role/disclosure boundaries, quote expiry and bounded in-memory state remain. The connected UI does not quietly substitute local success when the server fails. Stable booking request keys and expected-status tracking requests make these retries safe. The server is deliberately not public or production-ready.
- Local run: `npm ci --ignore-scripts --no-audit --no-fund && npm run verify && npm start`. Open `http://127.0.0.1:3000/platform-v1.html?mode=server`; without the query use the local design review. GitHub Pages can serve the latter only.
- The seven operational partner dashboards and 42 capability samples are local interactive review workflows. They are not database-backed or cross-role assignments. Eleven non-Logistics modules are not operational services yet. Area pins use MapLibre when available; exact address lookup, routing, coverage and distance-based real prices are not active.

## Implementation order and evidence gates

1. Shared design and domain: test responsiveness, keyboard and touch, route selection, local/FCT/interstate price breakdowns, quote expiry, bookings, session isolation and retries. Review on real iPhone/Android with accessibility settings.
2. Durable pilot: use Nearby-owned Supabase project; validate proposed migrations against a disposable database, apply versioned changes only after review; implement verified Auth, membership and RLS rules, transactional quote/booking/event writes, unique idempotency, session expiry and recovery. Test two independent roles; never expose service-role credentials to browsers. Activate appropriate hosting only after authentication, persistence and abuse controls are demonstrated. The current volatile API must not be deployed as a serverless durable service.
3. Cross-role logistics: merchant order, booking, assigned carrier/rider/outlet, custody and status events, proof, exceptions, support, notifications. Test transactions, permissions and audit, not just UI navigation.
4. Provider sandbox adapters: map search/geocoding/route distance and coverage, quote/provider booking, verified webhook events, notification delivery, payment/refunds and reconciliation. Keep secrets server-side and provider configuration environment-scoped; sandbox or sample indicators remain explicit. MapLibre rendering is distinct from geocoding and routing; future Google Maps migration changes an adapter, not the booking flow.
5. Complete other roadmap modules in dependency order with shared identity, geography, orders, finance, audit, support and monitoring. Each service requires a real end-to-end acceptance suite.
6. Scale/launch: production host and database plan, signed partner and compliance requirements, provider live approvals, backups/restore drills, monitoring and rate limits, load tests, device tests, verified security and payment controls, stable native app builds, rollout and rollback. Scale through configuration and capacity, not separate disposable code.

## Progress reporting

Track design coverage, working pilot workflows, verified integrations and commercial readiness separately; a screen count cannot be a production-completion percentage. As of this release the catalog covers 12/12 service concepts and 8/8 workspaces. Logistics has a connected demo vertical slice; the remaining modules are planned. Real Supabase, provider, payment and production deployment gates are not yet achieved. See CI and the issue backlog for evidence.

## Role-specific sign-in and shared handoff pilot

The product requirement is one platform, eight distinct entry portals and server-assigned access. A person must never gain an operator or administrator role simply by selecting a UI option. In production, portal choice is a login destination only; Supabase Auth identity and authorized organization memberships determine permitted roles. One identity may have separately granted memberships, but a workspace selector never grants permissions.

The public static design preview supports `?portal=customer`, `rider`, `outlet`, `merchant`, `owner`, `carrier`, `transport_partner` and `administrator` to view the corresponding **sample** login. It does not authenticate real users.

Run `npm run pilot:local` for a distinct local exercise. It generates eight unique, server-only tester access codes and prints their corresponding localhost links. The dedicated role-pilot API is disabled by default, runs only in an explicitly provisioned test server, and is separate from the unrestricted design-review demo API and its data. Use separate browser profiles to sign in concurrently; the test role is assigned by matching the tester code server-side. A tester cannot switch roles in the pilot dashboard without signing out and using the other role's code. The exercise is one synthetic tester identity per role, memory-only and loopback-only; no public deployment, real authentication, rate-limit guarantee, password reset, production MFA or durable storage. Never expose tester codes or this local server publicly.

**Acceptance journey:** customer books; the same tracking record is visible to the one assigned test rider and hub. Rider confirms collection, hub confirms receipt, and rider confirms delivery. Each role's action is authorized on the server against the current stage. Customer uses Refresh to view updates; the other roles use Refresh to fetch newly assigned shipments. The customer cannot create operator events, and unrelated merchants cannot read the booking. A fresh customer sign-in sees the same record until the server restarts. Other roles retain their design-preview workflows for now; each actual business module will need its own authorized operations.

**Hosted multi-phone gate:** use a separated Nearby Supabase development project; provision individual invited Auth identities with server-controlled memberships and explicit per-shipment assignments. Apply reviewed migration and enforce RLS, transactions, event audit, retry keys, TLS, rate limits and session revocation. Support refresh/realtime subscriptions and test all three participants simultaneously on separate physical phones, including an unrelated tester who must be denied. Add further handoffs (carrier, transport partner, owner, merchant and administrator) in roadmap order. Only after the database, session and authorization gates pass should we expose a controlled hosted pilot on eligible hosting. This local exercise is not a substitute for that test.

## Persistent development database mode
The next additive phase implements invited Supabase identities, explicit portal grants, private pilot configuration and exact per-booking assignments. A generated catalog retains the same UX and synthetic route/price contract, while database RPC transactions persist authoritative quotes, bookings and tracking events in the original foundation tables. The browser uses the same-origin API and the user's Supabase JWT; no service-role key can bypass checks. Public static preview and isolated memory demo remain separate. See [integration handoff](supabase-setup.md) for disposable stack tests, project setup and hosted-release gate.
