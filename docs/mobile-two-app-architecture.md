# ADR-005 (draft): Two Nearby mobile applications, one backend

## Decision
Build two independently installable, separately branded mobile apps in the existing Nearby-owned product foundation. Do not fork the business logic, user database, delivery lifecycle, payment ledger or partner registry. Retain the existing web experience and separate privileged web administration. This is a source-only design decision, not a mobile build or commercial release.

The current Node 24 web/API pilot and Supabase role model remain the starting point; the existing architecture identifies Flutter as the proposed native client. Reuse proven workflows and shared design tokens/API contracts. Native package identifiers below are proposals, subject to collision and publisher verification before signing; they must never be changed after publishing without a deliberate migration plan.

| Distribution | Working name | Proposed application ID | Audience |
|---|---|---|---|
| Customer mobile | Nearby | com.nearbyplatform.customer | Sender/customer and public account-free receiver tracking |
| Workforce/business mobile | Nearby Riders & Partners | com.nearbyplatform.partner | Verified transport and logistics operators, hubs, vehicle owners, carrier/transport partners and merchants |
| Web, restricted | Nearby Admin | No store app | Management, approvals, incident review, dispatch control, reconciliation, audit |

An approved user with multiple memberships may use different apps with one identity; app installation, selected role and app ID do not confer privileges. The app should discover only server-granted roles, show eligible workspace choices and keep organization scope explicit. Administrator-only actions stay in the restricted web experience. Existing invited-role and commercial activation gates must remain fail-closed. An unapproved provider may see onboarding status and supply the documents requested, but cannot accept assignments, access customer details, or view other providers' data.

## Workspace allocation (preserve all eight existing roles)
| Existing role ID | Customer app | Partner app / restricted web |
|---|---|---|
| customer | Guest quote and prepare parcel, sign-in at confirmation, saved addresses, orders, tracking, support | No partner privileges unless independently approved |
| rider | None by default | Walking/mobile dispatcher, bicycle, motorcycle, car/van/truck driver where eligible; active job queue, accept/decline, status, navigation, verification, POD, incident/SOS, earnings |
| merchant | Customer booking where independently authorized | Business shipments/orders, bulk booking, pickup readiness, returns, reconciliation readouts |
| owner | None by default | Vehicle/fleet records, authorized driver assignment, maintenance and availability |
| outlet | Public Nearby Points directory | Nearby Point receipt/release, scan custody, capacity, storage and exception records |
| carrier | None by default | Cargo/manifest acceptance, linehaul collection and arrival, custody handoff |
| transport_partner | None by default | Contracted local/interstate/air/international route, capacity, assignments and verified handoff |
| administrator | No privileged access | Restricted browser only; never auto-assign admin from a mobile selection |

Modes of transport (walking, bicycle, motorbike, car, van, truck, rail, air and sea where actually supported) are capabilities and eligible assignment types, not new login identities. Air/sea/rail carriers and other future providers remain disabled until an approved integration exists. One operator can hold multiple vetted capabilities without installing additional apps. Merchants and fleet owners can also continue richer desktop web workflows.

## Mobile UX
Nearby: Home, Send, Track, Orders, Account; guest-first route and itemized quote, parcel declaration and optional photo, receiver details, verify account before actual booking, pay only through approved enabled methods, account-free status-only receiver link. No unnecessary location permission or background tracking in the customer app.
Nearby Riders & Partners: role-specific home (Availability, Jobs, Scan/Handover, Earnings/Activity, Account/Help). Onboarding starts by selecting a requested role/capability; actual grants and assignment eligibility are checked server-side. Hub, merchant, fleet and carrier workspace navigation displays only relevant actions. Provide a compact offline/reconnecting indicator, large touch targets, visible back routes, low-data forms and shared brand glass accents. Represent disabled capabilities as unavailable rather than simulated success.
Shared: secure app links for exact shipment or partner invitation flows with allowlisted destinations, safe sign-in resume, accessible native dialogs, logout and expired-grant recovery. Public receiver links retain the restricted status-only projection.

## Architecture and implementation milestones
1. Freeze a versioned app-surface/role contract that wraps the existing eight-role model; validate it against the current grant API. Both apps use the same authoritative Nearby backend, shipment IDs, event sequencing, RLS and verified payment/settlement adapters. Keep server-side checks even if a client sends an asserted role or app surface. Do not expose service-role keys or reuse production web cookies insecurely; validate the proposed native Auth/session exchange and secure storage/revocation with real devices.
2. Establish a shared Flutter package for design tokens, accessible reusable components, API client, error/retry handling, localization/NGN formatting and shared domain types. Create two separately versioned app targets, build configurations and distinct package IDs, using one monorepo and existing web/API routes. Preserve existing public website and review existing upstream changes before branching. Pin dependencies; verify their platform support before selection.
3. Implement the customer app end-to-end: guest route and quote, account verification, authoritative booking, shipment list, status/receiver sharing, support. Use current APIs; never fabricate ETA, price, payment success or live assignment. Registration remains disabled until verification and abuse controls pass.
4. Implement partner onboarding and operating dashboard with server-granted role/capability scopes. Reuse custody records, idempotent stage transitions and approved assignment workflow: customer books → eligible assigned operator collects → Nearby Point receives / carrier accepts → final delivery → customer sees the same shipment. Test retry, reconnect, role revocation, disputed custody and missed delivery. Earnings/settlements reflect actual recorded states only.
5. Native features: camera for QR/POD and consented document capture; foreground permissions for customer-selected map/location when needed; partner active-duty location with visible status, explicit consent, stop-on-off-duty, minimum retention, least-privilege access and emergency escalation. Locked-screen/background GPS and delivery push notifications require platform-specific permissions, purpose disclosure, actual device and battery/network reviews. No tracking at home/off duty. No sensitive details in notification previews; authorized refetch only.
6. Android release: separate app icons, store descriptions, screenshots, privacy disclosures, content/data safety declarations, signed AABs, upload keys and separate internal/closed testing tracks. Physical Android acceptance on both apps simultaneously; do not upload or publish until store and commercial/pilot gates are met. iOS targets are prepared using the same contracts, independent signing and Apple enrollment later.

## Release acceptance criteria
- Customer has no route/API access to operator/administrator data, even if modified client requests it; malicious provider cannot see or act on unrelated shipments; multi-organization roles are isolated. Grants/revocation enforced by the service and RLS.
- Customer, assigned rider/hub/carrier and administrator web show one shipment status after valid handoffs. Duplicate requests or loss of response do not duplicate bookings, payments or custody events. An unrelated provider is denied. A cold restart and reconnection reconcile authorized state, remove revoked assignments and preserve pending actions safely.
- Device matrix: at least one real Android customer device and a separate real Android partner device, plus supported iPhone later. Verify accessibility, back/system navigation, permission denial, camera/QR, map, on-duty/off-duty GPS, locked screen, notification permissions, reconnect/offline, battery behavior and slow-network handling. No live customer data in development tests.
- Preserve safe rollout gates: authenticated pilot first; approved city, tariffs, suppliers/operators, dispatch roster, actual provider contracts, payment and payout verification, incident/support processes and supervised deliveries before commercial activation.
- Build status is not operational acceptance. Existing web/pilot evidence does not imply native builds have shipped. Document exact tested revision and failures; no production credentials, real partner records, paid services, or production DB changes in this draft.
