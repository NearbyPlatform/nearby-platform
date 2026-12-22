# Address-level, door-to-door delivery

Nearby must support delivery between two distinct addresses in the same city, between towns in the same state/FCT, or between states. Neither a state nor a city is itself sufficient to dispatch a parcel.

## Frontend preview (implemented)

- Independent pickup and destination area selectors with search, selectable numbered points, keyboard-accessible results, swap and confirmation. Examples: Wuse 2 → Garki Area 11 (within Abuja), Wuse 2 → Gwagwalada (within FCT), and Abuja → Ikeja (interstate).
- Route classification and endpoints survive comparison, quote, review, booking and tracking. Sample price and time depend on the route category; they do not represent road distance, actual prices or provider promises.
- The point diagram is explicitly schematic, not map tiles or GPS data. The Google Maps directions link opens the actual directions product with selected public area names, not verified house addresses. The user must choose to open it. No Maps API key or personal street address is collected.

## Live Maps integration (pending)

Create a Nearby-owned Google Cloud project and configure authorized billing, Maps JavaScript API, Places API (New) and Routes API. Configure geocoding/reverse geocoding as needed for map-pin selection. Do not enable billing or create secrets without the account owner's approval. Configure a map ID if using advanced markers. Restrict the browser key by authorized website referrers (preview host and production domain) and API allowlist; use separate restricted server credentials for server-side routing, never commit server secrets. Review quotas, budget alerts, billing, attribution, Terms and privacy obligations. Update CSP only for necessary Maps hosts.

### Selection contract
- Pickup and drop-off independently search Places suggestions within Nigeria; let users confirm a selected suggestion or drop/adjust a map pin. Show exact formatted address and geographic coordinates, and distinguish a verified geocoded address from a user-adjusted or approximate pin.
- Persist place ID (when provided), formatted address, latitude/longitude, country, administrative area (state or FCT), locality, and selection source. Allow optional building/unit, landmark and delivery instructions; handle addresses without street numbering. Collect recipient/contact details only after consent and authenticated booking. Apply Google Maps Platform data storage/attribution rules to provider-derived content.
- Compare validated endpoints and administrative areas rather than city dropdowns; allow different coordinates within one city. Do not dispatch when a required field or serviceable location is missing.
- Compute route geometry, road distance and estimated time through Routes API; display the road polyline and fit both endpoints, zooming from local streets to interstate scale. Failed route calculation must clearly show unavailable estimates; do not silently substitute straight-line distances.
- Use authoritative server-side route and carrier serviceability for actual quotes, delivery times and booking; never let a client edit prices or dispatch addresses on a confirmed quote. Actual driver tracking is separate, consented realtime data with stale-location indicators and access controls.

## Required live acceptance

Verify distinct street addresses within Abuja, different towns within FCT and interstate Lagos/Abuja; address ambiguity, no results, map pin outside service area, unreliable geocoding, unavailable route, permissions denied, no network, mobile pin controls, assistive technologies, and safe address handling. Confirm real Google Maps route, distance, and delivery quote only after project configuration and authorized backend tests. No live service is activated by this preview.

Official references:
- https://developers.google.com/maps/documentation/urls/get-started
- https://developers.google.com/maps/documentation/javascript/place-autocomplete-new
- https://developers.google.com/maps/api-security-best-practices
- https://developers.google.com/maps/documentation/routes/overview
