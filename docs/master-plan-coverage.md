# Master plan coverage and acceptance

Source of truth: **Nearby Master Development Roadmap v1.0, 14 December 2026**, sections 1–13. The first-month scope remains governed by the separately signed Phase One agreement (not yet supplied). This matrix supplements the existing 62-milestone master progress checklist; it does not change its weights, declare a feature live, replace the signed agreement, commit funding or promise release dates.

## 1. One connected ecosystem, not a delivery-only application

Every module has a named service concept in the public browser preview, a planned capability list, an end-to-end journey, participating workspaces and an activation gate. Every role has its own dashboard with role-specific capability areas. The 42 non-queue areas now have dedicated sample-record screens with two distinct fictional records each (84 total), alongside the seven existing sample queues. These review examples are navigation and design-review artifacts, not live services or complete implementations of every capability.

| Roadmap business line | Stage | Prototype / design scope | Production milestones |
|---|---:|---|---|
| Logistics | 3 | Address-level sample selection for intracity, intrastate/FCT and interstate; default MapLibre/OpenFreeMap map with approximate sample pins and map error/retry state; sample quote/comparison, booking, pickup and tracking; concepts for dispatch, custody, proof, claims, returns, settlement | S3-01–09 |
| Market | 4 | Storefront, catalogue, inventory, split cart/order, checkout, allocation, fulfilment, refunds, merchant reporting concepts; merchant sample order queue | S4-01–05 |
| Spaces | 5 | Outlet, capacity, secure release and uncollected-parcel concepts; outlet sample intake/storage/release queue | S5-01–02, S5-05 |
| Transport | 5 | Operators, routes, schedules, vehicles, consolidation and manifest/custody concepts; transport partner sample manifest queue | S5-03–05 |
| Mobility | 6 | Owner/rider verification, ownership, inspection, availability, agreements, maintenance, incidents, handover/return and termination concepts; owner sample vehicle queue | S6-01–03, S6-10 |
| Packaging | 6 | Packing catalogue, materials, merchant supply orders and services concept | S6-04 |
| Fulfilment | 6 | Merchant storage, stock ledger, pick/pack, dispatch and returns concept | S6-05 |
| Returns | 6 | Authorization, reverse collection, inspection, exchange and refund concept (logistics claims in Stage 3; Market return integration in Stage 4) | S3-06, S4-05, S6-06 |
| Business Tools | 6 | Staff, roles, branches, bulk shipments, analytics, exports, future API concept | S2-04, S6-09 |
| Protection | 6 | Licensed-provider referrals only; no claim that Nearby is an insurer | S6-08 |
| AutoCare | 6 | Maintenance, repair, spare-parts partners, service and inspection records concept | S6-07 |
| Intelligence | 7 | Recommendations, delivery analytics, heatmaps, demand forecasts, capacity, route optimization, exception and fraud signals with human review | S7-01–05 |

The lifecycle is Planned → Coming Soon → Internal Preview → Pilot → Live → Paused/Retired. The actual service registry remains **Logistics: Internal Preview; other eleven: Coming Soon**. Sample role queues are browser-only design demonstrations of selected interactions and do not promote those module lifecycle states. Every real activation requires a scoped owner, funding, dependencies, acceptance evidence, security/privacy review, operating procedures, support and rollback plan.

## 2. Dashboard coverage

Use Account → Switch workspace to review every dashboard. In each row, the existing local workflow remains interactive; the listed future areas are detailed, clearly labelled design concepts with role-specific sample records. These review screens do not implement complete business workflows or confer authorization.

| Role | Current interactive samples | Individual dashboard expansion |
|---|---|---|
| Customer | Welcome/account, quote, booking, tracking, activity | Shopping/orders, collection points, packing, returns/support, protection |
| Merchant | Orders, prepare/handover, shipments | Order operations, storefront/stock, fulfilment, bulk shipments/staff, returns/refunds, sales/settlements, supplies |
| Rider | Job queue, pickup, delivery | Assignments, vehicle/agreements, custody/proof, earnings, maintenance/incidents, protection referrals |
| Vehicle owner | Fleet registration, inspection, agreement review, handover | Fleet/inspection, availability/agreements, earnings, maintenance/incidents, protection referrals, fleet performance |
| Outlet / Space | Expected parcels, intake, storage, release | Intake/collection, storage/capacity, returns, packing, fulfilment, staff/statements |
| Carrier | Dispatch request/review/assignment/completion | Dispatch, coverage/pricing, tracking/exceptions, interstate connections, settlements/staff, performance |
| Transport partner | Manifest/review/departure/arrival | Routes/manifests, terminals/schedules, custody/arrivals, vehicle service, statements/permissions, capacity planning |
| Administrator | Sample partner reviews, module registry, draft financial visibility | Partner reviews, operations, commerce, outlets/custody, mobility/service network, finance/access controls, intelligence |

Every concept is reviewable independently; all twelve service cards describe the larger connected journey and production prerequisites. The shared service registry also exposes modules not highlighted on an individual home dashboard.

## 3. Cross-module dependencies and integration acceptance

| Connected journey (Roadmap §4) | Acceptance at production integration |
|---|---|
| Commerce → delivery | Split cart into vendor orders; allocate and reconcile payment; prepare stock; create Logistics shipment; verify custody, proof and settlement. Test cancellation/refund and partial fulfilment. |
| Neighbourhood collection | Book eligible Space; verify intake, storage, notification, collection authorization, release and uncollected policy. |
| Interstate movement | Local pickup/drop-off, consolidation, capacity, manifest, custody transfer, arrival and final delivery/collection; recover exceptions. |
| Mobility | Verify owner, rider and vehicle; inspect and document agreement; record handover, payment, maintenance, incident, return/termination. |

These are durable end-to-end gate requirements, not demo test results. Underlying identities, references, money, events and support records must be shared, not copied per dashboard.

## 4. Shared foundations and governance (Roadmap §§5, 8–11)

| Required foundation | Checklist links | Required production proof |
|---|---|---|
| Identity, MFA, sessions, permissions, tenant isolation | S1-09, S1-13–15, S2-01–02 | Real Auth, server-enforced access, RLS denial tests and session security |
| Organizations, branches, staff, partner registry, verification and agreements | S2-04, S3-01, S4-01, S5-01/03, S6-01–02 | Verified membership, permissions, controlled documents and onboarding |
| Geospatial addresses, coverage, routes and catalogue | S2-05, S3-02, S4-02, S5-04 | Validated mapping/catalogue inputs and provider eligibility |
| Quotes and transparent pricing | S1-06, S2-05, S3-02 | Proven source, components, expiry, eligibility, server-calculated exact amounts |
| Order/workflow, assignments, custody and proof | S2-06, S3-03–06, S4-03–05, S5-02/04, S6-03/05–06 | Durable transactional states, idempotency, exceptions, immutable audit and handover evidence |
| Payments, refunds, ledger, commissions, balances, settlement and payouts | S2-07, S3-07, S4-03/05, S6-02 | Sandbox webhook verification, correct minor-unit money, balanced double-entry, reconciliation, partner liabilities separated from revenue |
| Notifications, receipts, documents, support, disputes, audit and reporting | S2-08–09, S3-08, S6-09 | Retryable notifications, controlled file access, support procedures, exports, logging and retention |
| Native and web release, testing and recovery | S2-03/09–10 | Approved architecture, build verification on devices, monitoring, backups and tested restore, rollback and runbooks |
| Commercial model and unit economics | S2-10, S3-09, S4-05, S5-05, S6-10, S7-05 | Approved funding and documented acquisition, margin, support, payment fees, claims, partner payouts and contribution margin. No inferred revenue from demo data. |
| Trust, compliance and insurance | S2-09–10, S3-09, S4-05, S5-05, S6-02/08/10, S7-05 | Qualified legal, tax/accounting, privacy, transport, liability, employment and insurance reviews where relevant; incident response and tested controls before activation |
| Intelligence | S7-01–05 | Lawful reliable data, quality, explainability, capacity and route constraints, false-positive review, human oversight, monitoring and rollback |

Retain modular monolith boundaries, stable IDs, versioned APIs, additive migrations, transactions and idempotency, replaceable provider adapters, integer minor-unit money, server permissions independent of feature flags, and separate development/demo/staging/production environments. Do not publish private credentials or collect real user data in the public preview.

## 5. Seven release gates, tracked independently of concept coverage

| Stage | Master checklist group | Exit |
|---|---|---|
| 1. Foundation and prototype | S1-01–18 | Documented architecture, all 12 services/8 role previews, sample logistics journey, data baseline, verified demo, known limitations, signed scope and handover. Physical-device/UI acceptance and dedicated development database/demo hosting still pending. |
| 2. Production foundation | S2-01–10 | Secure shared platform, data integrity, identity, finance, notifications, monitoring, backups, native/web build and staging acceptance |
| 3. Logistics | S3-01–09 | Integrated verified providers and end-to-end approved local pilot |
| 4. Market | S4-01–05 | Approved vendor cohort, commerce-to-delivery and payment allocation |
| 5. Spaces/Transport | S5-01–05 | Selected verified outlets/routes, capacity and custody |
| 6. Mobility/service network | S6-01–10 | Restricted independently approved pilots, agreements, liability, services and compliance |
| 7. Intelligence | S7-01–05 | Lawful reliable operations data, measured supervised rollout |

The checklist percentage counts only accepted milestones; increasing concept detail does not earn production points. Do not skip release gates because a dashboard or mock transition looks complete.

## 6. Frontend acceptance and regression evidence

- Unit tests assert all twelve records match the backend/frontend module registries, all eight dashboard roles match the role registry, every dashboard capability links to a valid service and permitted concept participant, and all modules remain in the correct preview lifecycle.
- Chrome smoke tests exercise capability dialogs for every module and dashboard, all 42 sample-record screens, record detail and review confirmation, search/filter, reset, keyboard focus and Escape restoration, preview-vs-concept states, and the existing sample queues. Unit tests check role isolation, one-time example review and reset. No real financial, identity or operational actions are available. Existing booking, role transitions and responsive/accessibility checks remain required.
- Review every dashboard on mobile and desktop, including conceptual sections, plus real iPhone/Android and VoiceOver/TalkBack sessions per [frontend acceptance](frontend-acceptance.md).
- For subsequent UI stages, define screen-level user stories, empty/loading/error/permission states, acceptance tests and dependencies for each capability before promoting it from concept to working preview. Only then connect approved real services.
