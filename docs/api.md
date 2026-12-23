# Demo API v1

All responses are JSON except the static browser preview. Error envelope: { "error": { "code": "...", "message": "..." } }. POST endpoints accept application/json. The random, HttpOnly, SameSite=Strict demo session cookie scopes records. No real login exists.

| Method | Route (prefix /api/v1) | Purpose |
|---|---|---|
| GET | /health | Demo mode, memory persistence, integration status |
| GET | /modules | Twelve-module lifecycle registry |
| GET | /demo/session | Current preview role or null |
| POST | /demo/session | Create or change preview role: {"role":"customer"} |
| POST | /demo/logout | Remove demo session |
| POST | /quotes | Sample quote for pickupId, dropoffId and parcelType (legacy city input supported) |
| POST | /bookings | Book quoteId + providerId; requires Idempotency-Key header |
| GET | /bookings | List current customer/merchant session bookings |
| GET | /bookings/:id | Retrieve current session booking |
| POST | /demo/bookings/:id/advance | Move synthetic tracking one state forward; send expectedStatus for safe retries |
| GET | /admin/summary | Aggregate demo activity (admin preview role) |
| GET | /partner/overview | Partner preview concept status |

Roles: customer, merchant, rider, owner, outlet, carrier, transport_partner, administrator.

Sample area IDs come from apps/web/location-preview.js. For example, {"pickupId":"abj-wuse","dropoffId":"abj-garki","parcelType":"small"}. The server resolves canonical points and distinguishes city, state/FCT and interstate routes. Legacy city-only routes are coarse. Parcel types: documents, small, medium. Quote expiry: 15 minutes. Example amount {"minor":180000,"currency":"NGN"} is NGN 1,800.00. Quotes explicitly identify source=demo. Booking amount comes from stored offer, not caller input. Demo statuses: booked → picked_up → in_transit → delivered. No payment is collected. Records belong to the demo session and are not persistent; this API is not production-ready. Open /platform-v1.html?mode=server on the local Node host for the connected demo. The shared engine is also used by the static frontend. For tracking, repeat the same expectedStatus after a lost response; a duplicate transition returns the current record without skipping forward.

## Opt-in local role pilot

`npm run pilot:local` creates separate synthetic role credentials and a distinct `/api/v1/pilot` cookie-scoped API. It is disabled on the default server. POST /login accepts {role,accessCode}; the code must match the server-provisioned role. POST /logout revokes the current session. POST /quotes and POST /bookings and GET /bookings are scoped to the signed-in customer/merchant tester identity. GET /shipments is only available to assigned rider/hub testers. POST /shipments/:id/advance requires expectedStatus and permits only the role responsible for that stage: rider collection, hub receipt, rider delivery. Duplicate retries return the already-recorded state. Customer reads but cannot create those events. This fixed single-rider/single-hub exercise is isolated from design-demo bookings and is not a production identity, assignment or persistence system.
