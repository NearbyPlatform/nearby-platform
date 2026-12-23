# Nearby Platform

Nearby's company-owned logistics, commerce and mobility ecosystem. This repository is the **Phase One foundation and internal demonstration** based on the Nearby Master Development Roadmap v1.0, dated 14 December 2026. The separate signed Phase One agreement, when supplied, governs acceptance.

## Run the prototype

Requirements: Node.js 24 and npm. No third-party runtime dependencies are required.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm start
```

Open http://127.0.0.1:3000 in a browser, or use the [public Glass V3.1 design preview](https://nearbyplatform.github.io/nearby-platform/apps/web/glass-v31.html). Start with the welcome and sample-account flow, or choose Explore the demo. No personal details are collected; verification uses the displayed demo code. The UI-first design review uses local synthetic fixtures independent of the HTTP API and Supabase. Explore the home, route, comparison, review, confirmation, tracking, service and account screens. Choose one of eight workspaces in Account. Merchant, rider, vehicle owner, outlet, carrier, transport partner and administrator have their own synthetic queues, record details, filters and ordered sample actions. Changing roles or refreshing clears local sample data. Existing API/domain tests remain in place for the next integration milestone. Run npm run preview:export to create a self-contained offline HTML review in dist/.

**Demo only:** no real providers, users, payments, personal addresses, routes or delivery operations. This is not a public commercial product or secure authentication system. A non-loopback bind requires explicit ALLOW_PUBLIC_DEMO=true; HTTPS behind a correctly configured proxy requires SECURE_COOKIES=true. Do not deploy the API publicly until hosting restrictions and abuse controls are reviewed. GitHub Pages serves only the static design preview.

## Repository layout

| Directory | Purpose |
|---|---|
| apps/api | Versioned modular Node HTTP demo API |
| apps/web | Responsive web preview and shared design tokens |
| packages/core | Module registry, role checks, quotes, booking, tracking and money rules |
| supabase/migrations | Proposed additive PostgreSQL data and RLS baseline |
| supabase/tests | SQL access-control test for a disposable local database |
| test | Automated domain and HTTP tests |
| docs | Architecture, API, roadmap/backlog, deployment and operational guides |
| .github | CI, Dependabot, issue and pull request templates |

## Status

- All twelve business lines have detailed roadmap-linked service concepts, and eight role-specific dashboards expose 49 capability areas, including 42 dedicated sample record screens (84 fictional examples) and seven existing demo queues. Logistics is an internal demonstration; eleven are Coming Soon.
- Core domain and HTTP tests and syntax checks are runnable without external accounts.
- Supabase migration and SQL tests are prepared, not applied or executed. Live identity, persistence, tenant writes and integration adapters remain to be implemented.
- Real payments, money movement, settlements, ledger posting and carrier integrations are not implemented. Financial data structures are draft-only.
- Production deployment and native mobile apps are not yet built; a static responsive design preview is hosted on GitHub Pages. Flutter, Next.js and NestJS are the proposed long-term stack; the independent Node/browser preview avoids external package requirements and preserves portable domain boundaries.
- Browser smoke automation is configured for GitHub-hosted Ubuntu Chrome/ChromeDriver; the local runner has no browser executable. Check the current CI run before claiming browser acceptance.
- Browser accessibility and reflow regression checks are included. [Physical-device and UI acceptance checklist](docs/frontend-acceptance.md) remains open until iPhone/Android and stakeholder review. In Account, **Review this device** records a local nine-item manual checklist and allows copying a report; the draft is not submitted to a server.
- UI design review is the immediate priority; real Auth, persistence, integrations and production mobile builds are deferred until the UX is approved.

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
