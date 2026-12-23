# Phase One backlog and acceptance gates

Basis: Nearby Master Development Roadmap v1.0 (14 Dec 2026). The separate signed agreement remains the scope authority and has not been supplied. These are proposed milestones, not a new contract or guaranteed completion date.

| Priority | Epic | Acceptance evidence | State |
|---|---|---|---|
| P0 | Ownership and repository | Dedicated company repository; secure onboarding checklist; CI and reviewed source | Foundation present; settings and hosted CI verify separately |
| P0 | Architecture and all module lifecycle states | Twelve services, shared boundaries, future dependencies, explicit demo labels | Prototype source and architecture |
| P0 | Roles and identity | Eight role previews; server denies disallowed demo routes; separate test portal credentials and role scope; real user identity and RLS tested for development | Local role pilot verified; Supabase user-JWT integration and grant migration prepared; hosted Auth pending |
| P0 | Data baseline | Versioned additive migration and disposable DB access-control tests; PostGIS decision | Additive SQL and real PostgreSQL CI; dedicated hosted project apply pending |
| P0 | Logistics demonstration | Route/parcel choice; sample quote components and expiry; idempotent booking; tracking events; safe errors | Shared domain/HTTP, connected adapter, independent role and handoff tests pass; hosted and real-device acceptance pending |
| P1 | Design system and responsive workspaces | Desktop/mobile view; accessible controls; review empty, error, loading states | Glass V3.1 responsive design; real-device and assistive-technology acceptance pending |
| P1 | Admin concept | Module lifecycle, sample providers, demo operations and fee visibility | Read-only demo aggregate API and UI; real operators not connected |
| P1 | Hosted demo | Access-controlled environment, TLS, synthetic test roles, restart behavior and stakeholder test | Pending host decision/deployment |
| P1 | Handover and evidence | Local test and CI results, known limitations, docs, prioritized backlog | Started; complete once CI, browser, database and hosted demo verified |

## Release gates

Foundation acceptance requires actual test evidence, not merely code. First month demonstration does not establish production readiness. Before production foundation: real Auth and MFA, tenant/role enforcement, migration/rollback testing, server-side transactions, provider eligibility, webhook verification, payment reconciliation, immutable financial ledger, retention/consent review, monitoring, rate limits, incident plan, backups/restore. Before a pilot: verified partners, region/service coverage, liability and compliance, payment/accounting approvals, support procedures. Before every module activation: approved scope, owner, funding, dependencies, acceptance, safety review and rollback.

## Test evidence

Local `npm run verify` executes syntax checks, a static RLS-presence check and 56 automated tests. PostgreSQL migration and policy CI executes both SQL migrations with a disposable Auth-claim shim; separate local Supabase integration CI exercises actual Auth/RPCs. Hosted project and physical phone acceptance remain pending. CI runs Chrome browser smoke tests for all role workspaces, sample workflows and the connected Logistics UI; confirm the current commit's GitHub Actions result. No live carrier/payment/geocoding integration, hosted connected environment or production build exists. See [pilot architecture](pilot-architecture.md).
