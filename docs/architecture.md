# Architecture | Phase One

The mansion foundation principle means a modular monolith with common contracts, not a microservice per business line. The internal preview is intentionally dependency-free Node.js 24 and responsive HTML/CSS/JS. The proposed production target is NestJS/TypeScript backend, PostgreSQL/Supabase Auth/PostGIS, Next.js web/admin, and Flutter mobile. Migrating the portable domain layer into the proposed frameworks requires an explicit integration milestone, locked dependencies, build tests and architecture review.

## Context

Customer, merchant, rider, owner, outlet, carrier and transport-partner workspaces ultimately use a versioned API. The admin workspace is a separate permission boundary. A single API owns application-level validation, partner eligibility, workflows, transactions, idempotency, audit and integration adapters. PostgreSQL enforces tenant isolation and persistence; Auth supplies verified identities. External providers are replaceable adapters, not embedded in business rules.

## Module ownership and dependencies

| Module | Future domain aggregates | Shared dependencies |
|---|---|---|
| Logistics | Quote, booking, shipment, tracking, custody | Identity, address, providers, money, events |
| Market | Merchant catalogue, variants, cart, split order | Identity, catalogue, payments, Logistics |
| Spaces | Verified outlet, storage, acceptance, release | Partner registry, location, shipment custody |
| Transport | Route, schedule, manifest, capacity | Partner registry, shipment custody, location |
| Mobility | Vehicle, inspection, agreement, handover | Identity, verification, payments, maintenance |
| Packaging | Product, packing service | Catalogue, order, Logistics |
| Fulfilment | Inventory, storage, pick and pack | Market, Logistics, Spaces, events |
| Returns | Return authorization, collection, inspection | Market, Logistics, payment refunds |
| Business Tools | Workspaces, exports, reporting | Membership, RBAC, privacy, audit |
| Protection | Licensed provider referral | Agreements, compliance, incident records |
| AutoCare | Service partner, maintenance | Mobility, partners, catalogue |
| Intelligence | Operational signals, forecasts, recommendations | Reliable consented data, audit, supervision |

The module registry distinguishes planned, coming soon, internal preview, pilot, live, paused and retired. Lifecycle flags do not replace authorization. Only Logistics is an interactive module preview; eleven future modules are Coming Soon with detailed service concepts and selected role-specific sample queues. See [master plan coverage](master-plan-coverage.md) for role areas and release gates.

## Identity and data

- Real identities will be Supabase Auth users; profiles are distinct from memberships. Organizations can have many staff memberships; grant a role only via authorized backend flows. Individual role selection in the demo is synthetic and never a production identity assertion.
- Proposed schema includes organizations, memberships, module metadata, coordinates, providers, quotes, bookings, tracking events, draft ledger accounts/batches/entries. Branches, agreements, custody, documents, notifications, support and other aggregates require later migrations.
- All twelve created tables have RLS enabled. Public access is limited to module metadata; no browser writes. Owner-based reads for profiles/locations/quotes/bookings/events; organization membership reads for organization/provider data; ledger closed to browser clients. Test policies against actual Supabase and review role-specific provider access before activation.
- The demo uses memory only and scoped random session IDs. Both the local UI and API import the same browser-safe logistics module; the explicitly selected connected mode uses HTTP, not simulated local results. Changing role or restarting drops access to demo bookings. There is no real authentication, durable persistence or distributed idempotency.
- Quotes carry source, expiry and components. Monetary values use integer kobo; database bigint values need safe serialization. In-memory bookings use idempotency keys and validate provider/quote ownership. Durable booking acceptance must use transaction + uniqueness checks and server-generated totals.
- The ledger validation code checks balanced integer debits/credits; the SQL tables accept only draft batches. Implement posting, immutable entries, reconciliation, permissions and approval before any money movement.

## Environments

Local demo: synthetic data only; default loopback binding.
Hosted demo: access-controlled isolated demonstration, TLS and abuse limits; not yet deployed. See [pilot architecture](pilot-architecture.md) for eligible hosting plans and the environment ladder.
Development: dedicated Nearby Supabase project, synthetic fixtures only.
Staging: separate project and sandbox integrations, system verification.
Production: separate credentials, restricted administrators, monitoring, recovery and approved release.

## Integration boundaries

Carrier adapter: availability, quote, booking, tracking, cancel, webhook verification. No actual adapter connected.
Payment adapter: initialize, verify, reconcile, refund; no client-declared successful payment. No actual adapter connected.
Map adapter: geocoding, routing, distance, coverage; MapLibre map rendering for sample points exists; live address geocoding and route calculation are not connected.
Notification adapter: email, SMS, push, retries; no actual adapter connected.

## Decision record

ADR-001: One company-owned monorepository, modular monolith, stable IDs and API versions. Prevent duplicated payments/identity across modules.
ADR-002: Dependency-free browser/Node demonstration first. Local environment cannot fetch the production framework packages; domain boundaries can move to target stack. No production launch based on this preview.
ADR-003: Development database baseline is additive and client-deny-by-default. Apply after validating against a fresh local Supabase; never reset a remote database.
ADR-004: NGN minor units as integers; preserve partner liabilities versus revenue. No wallet or live payment simulation presented as real.
