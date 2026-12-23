# Commercial settlement and road-estimate release gates

## Road estimates (disabled by default)

The hosted API supports a role-scoped, opt-in request for an OSRM driving distance and duration. The journey map keeps its declared-pin straight-line diagram; the result is an advisory driving estimate, not a road polyline, live traffic, quoted fare or guaranteed arrival time.

Deployment owner must approve a dedicated/private or contracted OSRM-compatible HTTPS origin, privacy/retention terms, usage limits and operating cost before adding `NEARBY_ROUTING_OSRM_URL` and setting `NEARBY_ROUTING_ENABLE=true`. Do not use a public demonstration router for customer addresses. No configuration is added by this release. Disable the flag to withdraw the capability. Use synthetic pins for first acceptance. Source: https://project-osrm.org/docs/v5.24.0/api/#route-service.

When enabled, an authenticated participant can explicitly request an estimate for a visible shipment. Only declared pickup/dropoff coordinates are sent, rounded to five decimal places; no addresses, rider/device GPS, tracking IDs, session tokens or customer metadata. The database snapshot is the authority for access. The server validates the stops and returned distances, waypoint proximity and durations, rejects redirects, limits response size and times out requests. Provider errors never silently substitute straight-line metrics. Before real operations: document retention, confirm authorization to share both pins, add distributed rate limits, review provider logging/egress, validate coverage and accuracy in target cities, and run hosted and field acceptance.

## Commercial sandbox aggregate

`packages/core/commercial-sandbox.js` is a server-side, provider-neutral sandbox reference implementation. It is **not** connected to a bank, checkout, production ledger, public endpoint or deployed payment account. It uses integer NGN minor units, balanced allocations, stable idempotency keys, verified-event normalization, duplicate-event protection and monotonic success. Payment confirmation, verified delivery, approved review and absence of a dispute are required before payout intents are prepared. An ambiguous outcome must be reconciled with the existing reference; failed transfers are excluded from automatic submission. In-flight confirmation is still recorded even if a dispute opens, but new commands remain blocked. Local tests use synthetic HMAC-signed evidence, not the eventual provider's signature scheme.

Remaining mandatory production steps:

1. Select and authorize a dedicated Nearby payment provider sandbox; never reuse another platform's key. Verify current official API, webhook signature, transaction verification, beneficiary validation, refunds, disputes, idempotency and payout rules.
2. Implement authenticated provider reconciliation with secrets stored exclusively server-side. Persist the aggregate/event journal and an outbox using atomic version checks, unique event/reference constraints, transactional state transitions and durable retry/reconciliation. Financial health, provider balance, fees/refunds and dispute accounting require separate verified treatment.
3. Integrate authorized operational evidence and beneficiary review, finance role separation, audit trails, reconciliation and payout limits. Do not expose the synthetic model as a public payment API. Run sandbox end-to-end tests including lost acknowledgments, concurrent workers, provider failure, rate limiting and reconciliation.
4. Complete financial, legal/compliance, provider and organizational acceptance before enabling live collections or payouts. The existing pilot simulated settlement remains unchanged.

## Mobile pilot

The current responsive web/PWA remains usable. A native shell is not interchangeable with the protected same-origin cookie transport. Before wrapping, select a supported mobile transport/authentication design; do not inject tokens into a webview, weaken CSRF, bypass access protection, or embed secrets. Android/iOS builds and physical acceptance require supported SDK/compiler tooling, authorized signing/placement, appropriate permissions and dedicated accounts if distribution is requested.

## Durable synthetic commercial journal

`packages/core/commercial-journal.js` implements a local file-backed SQLite journal on Node 24. It is an executable **synthetic-only** persistence adapter, not a Vercel/serverless database and not a production financial store. It requires a private regular file and a private directory; no service key or external provider is needed.

The journal commits versioned aggregates, globally unique verified event IDs and the stable outbox command in one transaction. Multiple independent workers contend through a single atomic lease. A lost acknowledgement or expired lease converts the existing reference to a reconciliation obligation; it cannot silently create another submission. Payouts that have not been claimed are blocked on an open dispute; already leased transfers must still be reconciled because they may have reached the provider. Verified terminal states suppress further commands. A provider failure, unresolved ambiguity or absent provider confirmation requires review; no automatic fresh transfer ID is generated.

Run `node --test test/commercial-journal.test.js` to exercise persistence, restart, four concurrently competing worker threads, lost acknowledgements, invalid evidence, global event-ID conflicts, atomic rollback, stale worker leases, exact payout amounts, failed transfer suppression and dispute holds. All fixtures are synthetic and are automatically removed after tests.

Before production provider integration, port the journal/outbox transaction and claim semantics to durable shared PostgreSQL, use restricted worker identity and RLS, handle provider-specific verification, reconcile fees/refunds, require authorized evidence before any external submission, and test concurrent recoveries in the dedicated provider sandbox. This local journal is not deployed to Vercel and does not change the existing test ledger.
