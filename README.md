# Nearby Platform

Nearby's private, company-owned logistics, commerce and mobility ecosystem. This repository is the **Phase One foundation and internal demonstration** based on the Nearby Master Development Roadmap v1.0, dated 14 December 2026. The separate signed Phase One agreement, when supplied, governs acceptance.

## Run the prototype

Requirements: Node.js 24 and npm. No third-party runtime dependencies are required.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm start
```

Open http://127.0.0.1:3000 in a browser. Choose a role in the header. Compare synthetic delivery quotes, book without payment and advance the simulated tracking timeline. Admin shows aggregate demo activity; other partner roles show concepts only. Session switching abandons the previous demo session. Restarting the server clears all sample state.

**Demo only:** no real providers, users, payments, personal addresses, routes or delivery operations. This is not a public commercial product or secure authentication system. A non-loopback bind requires explicit ALLOW_PUBLIC_DEMO=true; HTTPS behind a correctly configured proxy requires SECURE_COOKIES=true. Do not deploy publicly until hosting restrictions and abuse controls are reviewed.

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

- All twelve business lines are represented. Logistics is an internal demonstration; eleven are Coming Soon.
- Core domain and HTTP tests and syntax checks are runnable without external accounts.
- Supabase migration and SQL tests are prepared, not applied or executed. Live identity, persistence, tenant writes and integration adapters remain to be implemented.
- Real payments, money movement, settlements, ledger posting and carrier integrations are not implemented. Financial data structures are draft-only.
- Production deployment, mobile apps, and hosted demo are not yet built. Flutter, Next.js and NestJS are the proposed long-term stack; the independent Node/browser preview avoids external package requirements and preserves portable domain boundaries.
- Browser automation is documented separately; local runner lacked its browser binary.

## Start here

- [Architecture](docs/architecture.md)
- [Versioned API](docs/api.md)
- [Supabase setup](docs/supabase-setup.md)
- [GitHub and security setup](docs/github-setup.md)
- [Phase One backlog and release gates](docs/phase-one.md)
- [Security policy](SECURITY.md)
