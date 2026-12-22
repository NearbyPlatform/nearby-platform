# Phase One backlog and acceptance gates

Basis: Nearby Master Development Roadmap v1.0 (14 Dec 2026). The separate signed agreement remains the scope authority and has not been supplied. These are proposed milestones, not a new contract or guaranteed completion date.

| Priority | Epic | Acceptance evidence | State |
|---|---|---|---|
| P0 | Ownership and repository | Dedicated company repository; secure onboarding checklist; CI and reviewed source | Foundation present; settings and hosted CI verify separately |
| P0 | Architecture and all module lifecycle states | Twelve services, shared boundaries, future dependencies, explicit demo labels | Prototype source and architecture |
| P0 | Roles and identity | Eight role previews; server denies disallowed demo routes; real user identity and RLS tested for development | Demo role tests pass; actual Auth pending |
| P0 | Data baseline | Versioned additive migration and disposable DB access-control tests; PostGIS decision | SQL prepared; DB test and apply pending |
| P0 | Logistics demonstration | Route/parcel choice; sample quote components and expiry; idempotent booking; tracking events; safe errors | Domain/HTTP tests pass; browser acceptance pending |
| P1 | Design system and responsive workspaces | Desktop/mobile view; accessible controls; review empty, error, loading states | Initial responsive source; visual acceptance pending |
| P1 | Admin concept | Module lifecycle, sample providers, demo operations and fee visibility | Read-only demo aggregate API and UI; real operators not connected |
| P1 | Hosted demo | Access-controlled environment, TLS, synthetic test roles, restart behavior and stakeholder test | Pending host decision/deployment |
| P1 | Handover and evidence | Local test and CI results, known limitations, docs, prioritized backlog | Started; complete once CI, browser, database and hosted demo verified |

## Release gates

Foundation acceptance requires actual test evidence, not merely code. First month demonstration does not establish production readiness. Before production foundation: real Auth and MFA, tenant/role enforcement, migration/rollback testing, server-side transactions, provider eligibility, webhook verification, payment reconciliation, immutable financial ledger, retention/consent review, monitoring, rate limits, incident plan, backups/restore. Before a pilot: verified partners, region/service coverage, liability and compliance, payment/accounting approvals, support procedures. Before every module activation: approved scope, owner, funding, dependencies, acceptance, safety review and rollback.

## Test evidence

Local npm run verify executes syntax checks, static RLS-presence check and 11 domain/HTTP tests. Database policy tests require a real disposable Supabase stack and are not part of these 11 tests. Local Chromium launch was blocked by a missing browser executable; browser smoke test instructions are in browser-checklist.md. Hosted CI must be checked in the GitHub Actions tab. No live carrier/payment/map integrations, deployed environment or production build exist.
