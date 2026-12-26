# Nearby demonstration and release acceptance

Use the existing protected Vercel pilot URL. Sign in with the assigned tester account for each role; never share passwords in slides or recordings. Present the central customer experience first, then independently open the eight portals. Use only synthetic parcels; no real money or physical collection occurs.

## Demonstration sequence

1. Public home: local road, air and international options; workspace selection and role-specific URLs.
2. Customer: enter a route, parcel dimensions/weight, compare itemized road pricing and create a pilot booking.
3. Courier: accept and allocate; vehicle owner: register/check fleet and confirm readiness; rider: collect.
4. Hub: scan intake/release; transport partner: accept a reference, receive directly if eligible, depart and report arrival. Destination hub and final rider: confirm custody and PIN delivery.
5. Merchant: batch orders and fulfilment.
6. Administrator: tariff versions, dispatch roster, partner approval, storage reconciliation, settlement controls.
7. Air/international freight: approve a **synthetic** partner and corridor tariff in a dedicated disposable test environment. Compare air, cross-border road or sea estimates for the same city pair using chargeable weight, request partner review and see partner feedback. No carrier reservation, customs clearance, insurance quote, live freight booking or funds transfer.
8. Show Realtime and role isolation using separate authenticated sessions; verify that each account sees only assigned records.

## Acceptance

- Existing Foundation CI: browser widths 320px, 390px and desktop; independent routes, touch targets, keyboard focus, role-specific dashboards, overflow, auth, state and error handling.
- Expanded browser checks: freight desk entry, clear pilot disclosures, role-specific presentation, no overflow.
- PostgreSQL: private freight tables; role isolation; approved corridor only; volumetric weight; immutable estimates; itemized total; quote ownership, expiry and pause gates; review and cancellation.
- Actual local Supabase: eight portal accounts, custody lifecycle, Realtime, ledger.
- Commercial gates: provider agreements, licences, insurance, real tariffs, payment credentials, reconciliation/refunds, independent field testing, customs and overseas last-mile coverage.
- Do not label the pilot as fully operational. International rates are NGN estimates only; taxes, duties, insurance and exchange differences are excluded pending confirmed quotes.

### Minimal experience refinement
The public homepage keeps a single primary booking action, independent workspace links, a finite-motion photographic hero and a compact road/air/international explorer. Freight remains estimate-only. In authenticated development workspaces, a role-scoped "Find a tool" command sheet (Ctrl/Cmd+K on desktop) opens existing pages and connected desks without exposing additional permissions. Sample and planned tools are collapsed by default, separated from actual assigned pilot records, and remain expandable. The design deliberately defers decorative dashboards and dark mode until accessibility and physical-device acceptance can be verified.

### Receiver details & simple onboarding
Single-parcel connected customer/merchant bookings collect a recipient's full name, normalized telephone and street delivery address at confirmation, with an optional alternate number and handover note. No contact data is included in a quote, a bulk operation projection, a tracking response or a realtime event. The booking and recipient contact commit atomically; contact is visible separately only to the sending account and active authorized delivery-side rider/hub before completion. Legacy bookings, bulk merchant batches and freight estimates are intentionally handled separately; recipient notifications and public no-account tracking are not enabled. The invite form remains a short email request with manual role approval, not unrestricted workforce activation. Pilot users must enter fictional information.

### Guest delivery-estimate entry

The standalone /estimate page accepts only two existing service areas, parcel size and kg. A bounded anonymous RPC uses the same marketplace pricing logic as authenticated preview and returns only the price range, route classification and approximate straight-line distance. It does not create a booking, reserve a provider, identify staff or collect receiver information. A 30-minute tab-local draft carries these non-sensitive fields into a customer booking after invited sign-in. Real street geocoding, automatic account activation, live payments and third-party carrier activation remain gated. Invite request pages explain the role-specific verification that follows approval without collecting unnecessary personal data.

### Receiver tracking
Senders can create, rotate or revoke a seven-day status-only link. The URL token is kept in the fragment and only its SHA-256 hash is stored; public lookup is a same-origin POST. No receiver name, phone, precise route, PIN, price, parcel contents, rider position or account ID is disclosed. No SMS or WhatsApp is sent; the sender shares the link manually.

### Batch and freight receiver contacts
Merchant batch confirmation requires a distinct validated receiver record for each order (one atomic write with all bookings). Freight contact is collected only when the sender requests partner review; it is not part of estimates, bulk lists or public tracking. Only the sender and currently assigned approved partner can read an active freight contact. Cancellation/decline revokes partner access. This is not a freight reservation or real carrier integration.

### Guest-first road booking
Public road entry points now open the four-step guest journey: route and anonymous estimate, parcel description and optional photo, receiver details, then review and account access. Sensitive draft information is held only in the current document, never in browser storage, the URL or guest estimate requests. Leaving or refreshing discards it. A successful customer sign-in creates a fresh authenticated quote, preserves the draft, and requires a separate delivery-option selection and confirmation. A new customer may request an invitation at review; automatic identity activation remains unavailable until email verification and commercial onboarding are commissioned. Guest air/international price discovery and live partner comparison are still gated. No real parcel or payment is processed.

### Public itemized road estimates
The anonymous price-discovery response also projects a capped set of distinct estimated price options, each with exact integer-kobo charge lines summing to the displayed amount. No provider ID, private roster, contract, precise coordinates, customer data or capacity reservations are returned. If no journey tariff is configured, the existing sample base/route/parcel amounts remain visibly sample pricing; all bookings still require an authenticated re-quote and confirmation.
