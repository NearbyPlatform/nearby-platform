# Demo API v1

All responses are JSON except the static browser preview. Error envelope: { "error": { "code": "...", "message": "..." } }. POST endpoints accept application/json. The random, HttpOnly, SameSite=Strict demo session cookie scopes records. No real login exists.

| Method | Route (prefix /api/v1) | Purpose |
|---|---|---|
| GET | /health | Demo mode, memory persistence, integration status |
| GET | /modules | Twelve-module lifecycle registry |
| GET | /demo/session | Current preview role or null |
| POST | /demo/session | Create or change preview role: {"role":"customer"} |
| POST | /demo/logout | Remove demo session |
| POST | /quotes | Sample quote for origin, destination and parcelType |
| POST | /bookings | Book quoteId + providerId; requires Idempotency-Key header |
| GET | /bookings | List current customer/merchant session bookings |
| GET | /bookings/:id | Retrieve current session booking |
| POST | /demo/bookings/:id/advance | Move synthetic tracking one state forward |
| GET | /admin/summary | Aggregate demo activity (admin preview role) |
| GET | /partner/overview | Partner preview concept status |

Roles: customer, merchant, rider, owner, outlet, carrier, transport_partner, administrator.

Supported sample cities: Lagos, Abuja, Ibadan, Port Harcourt, Enugu, Benin City. Parcel types: documents, small, medium. Quote expiry: 15 minutes. Example amount {"minor":180000,"currency":"NGN"} is NGN 1,800.00. Quotes explicitly identify source=demo. Booking amount comes from stored offer, not caller input. Demo statuses: booked → picked_up → in_transit → delivered. No payment is collected. Records belong to the demo session and are not persistent; this API is not production-ready.
