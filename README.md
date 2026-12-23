# Nearby Platform

Nearby's company-owned logistics, commerce and mobility ecosystem. This repository is the **Phase One foundation and internal demonstration** based on the Nearby Master Development Roadmap v1.0, dated 14 December 2026. The separate signed Phase One agreement, when supplied, governs acceptance.

## Run the prototype

Requirements: Node.js 24 and npm. No third-party runtime dependencies are required.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm start
```

Open the [public Nearby preview](https://nearbyplatform.github.io/nearby-platform/apps/web/role-pilot-v1.html) (Glass V3.1), or run the same UI locally at http://127.0.0.1:3000/platform-v1.html?mode=server to exercise real HTTP Logistics quote, booking and tracking requests. With no mode parameter, the public/static design preview runs the same shared domain rules entirely in the browser. Start with the welcome/sample account flow or Explore the demo. All identities, providers and addresses are synthetic. The seven partner/administrative workspaces expose local sample queues and capabilities, not live cross-role assignments. Role changes and refresh start new demo sessions. Run `npm run preview:export` to create the self-contained offline design review. See [one-platform pilot architecture](docs/pilot-architecture.md) for the environment ladder, integration requirements and release gates.

**Demo only:** no real providers, users, payments, personal addresses, routes or delivery operations. This is not a public commercial product or secure authentication system. A non-loopback bind requires explicit ALLOW_PUBLIC_DEMO=true; HTTPS behind a correctly configured proxy requires SECURE_COOKIES=true. Do not deploy the API publicly until hosting restrictions and abuse controls are reviewed. GitHub Pages serves only the static design preview.

## Separate tester portals

Run `npm run pilot:local` to provision eight independent synthetic tester logins. The local console provides role-specific URLs and private random access codes. The customer, rider and hub can exercise one shared server-side booking and handoff in separate browser profiles. Other role operations remain samples. Tester records are memory-only; the host is loopback-only. Do not share codes publicly or expose this exercise as a commercial hosted service. See [role pilot guide](docs/pilot-architecture.md#role-specific-sign-in-and-shared-handoff-pilot).

## Supabase-connected development mode

Follow [the Supabase integration handoff](docs/supabase-setup.md) for migration validation, eight invited identities, explicit role grants, and `npm run pilot:database`. Both migrations have been applied to the dedicated hosted Supabase development project; pilot access is disabled until invited identities are provisioned. The public GitHub Pages preview cannot authenticate real accounts. For a secure Vercel development deployment, follow the [hosted pilot runbook](docs/hosted-pilot.md). The separate hosted build forces database mode and blocks sign-in until the approved deployment is explicitly enabled.

## Repository layout

| Directory | Purpose |
|---|---|
| apps/api | Versioned local demo API and restricted hosted database adapter |
| api | Vercel Web Request entry point |
| apps/web | Responsive web preview and shared design tokens |
| packages/core | Module registry, role checks and shared domain facade; canonical browser-safe logistics rules in apps/web/logistics-contract.js |
| supabase/migrations | Proposed additive PostgreSQL data and RLS baseline |
| supabase/tests | SQL access-control test for a disposable local database |
| test | Automated domain and HTTP tests |
| docs | Architecture, API, roadmap/backlog, deployment and operational guides |
| .github | CI, Dependabot, issue and pull request templates |

## Status

- All twelve business lines have detailed roadmap-linked service concepts, and eight role-specific dashboards expose 49 capability areas, including 42 dedicated sample record screens (84 fictional examples) and seven existing demo queues. Logistics is an internal demonstration; eleven are Coming Soon.
- Core domain, HTTP and connected adapter tests are runnable without external accounts. Browser and API use the same logistics engine.
- Additive Supabase development integration: portal grants, durable Logistics quotes/bookings/assignments/tracking and a user-JWT-only adapter. See [Supabase setup](docs/supabase-setup.md) and current CI evidence. The dedicated hosted schema is deployed and audited; a protected Vercel development deployment is verified with the pilot disabled; invited accounts, security activation and actual cross-device acceptance remain pending. Other modules and commercial provider operations remain unconnected.
- Real payments, money movement, settlements, ledger posting and carrier integrations are not implemented. Financial data structures are draft-only.
- Production deployment and native mobile apps are not yet built; a static responsive design preview is hosted on GitHub Pages. Flutter, Next.js and NestJS are the proposed long-term stack; the independent Node/browser preview avoids external package requirements and preserves portable domain boundaries.
- Browser smoke automation is configured for GitHub-hosted Ubuntu Chrome/ChromeDriver; check the current CI run before claiming browser acceptance.
- Browser accessibility and reflow regression checks are included. [Physical-device and UI acceptance checklist](docs/frontend-acceptance.md) remains open until iPhone/Android and stakeholder review. In Account, **Review this device** records a local nine-item manual checklist and allows copying a report; the draft is not submitted to a server.
- Real Auth and durable logistics are the first connected development slice. Live deployment and multi-device validation are next; further integrations and native production mobile builds remain gated by the roadmap.

## Start here

- [Master plan coverage and release gates](docs/master-plan-coverage.md)
- [Architecture](docs/architecture.md)
- [Versioned API](docs/api.md)
- [Supabase setup](docs/supabase-setup.md)
- [GitHub and security setup](docs/github-setup.md)
- [Phase One backlog and release gates](docs/phase-one.md)
- [Security policy](SECURITY.md)

### Door-to-door route preview

Logistics supports independent pickup and delivery area selection within the same city, within the same state/FCT or across states. MapLibre / OpenFreeMap loads automatically on map screens and preserves selected endpoints through quotes and tracking. Approximate sample pins appear on the real basemap; no API key is needed. If the map is unavailable, retry or continue using the address fields. Exact address autocomplete and road routing remain pending; Google Maps is a future production option under a dedicated Nearby project. See [the mapping provider plan](docs/google-maps-integration.md).

### Native development builds

The separate, read-only synthetic Android and iOS clients are documented in [Native development pilot](docs/native-development-pilot.md). They use the local-only fixture and are not connected to the protected hosted pilot. The durable local commercial journal is documented in [Commercial and routing gates](docs/commercial-and-routing-gates.md).
