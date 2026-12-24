# Managed tariffs and dispatch pool (private pilot)

## Manager configuration

Sign in as the designated administrator and open Account. **Manage delivery tariffs** edits all three route categories:

- Local: different delivery points in the same city (intrastate).
- Intrastate: separate cities in the same state or FCT.
- Interstate: different state/FCT catalog regions.

Each ordered distance band has an inclusive upper kilometre limit, base fee, fee per kilometre, fee per kilogram, Standard premium and Express premium. Economy has no premium. The last band ends at 3000 km; the rate of the selected band applies to the entire estimated distance. All amounts are integer kobo in the database. An estimate is computed from registered area centres or two validated declared pins. This is **not road distance**. Prices remain sample catalog values until the designated administrator publishes approved test values. The read-only preview does not create a quote or location history. Actual quote creation computes and snapshots the server-side price, valid for 15 minutes; booking preserves that amount even after a tariff edit.

**Manage dispatch roster** lists existing authorized members of the dedicated pilot organization. Enable the team selection only after checking the roster and planning service coverage. Choose each member's pickup region (area) and an open-job cap. Only existing authorized roles can be selected; the editor does not invite or grant access. Owners register vehicles and explicitly pass readiness/availability checks; riders go on duty in the pickup region. When a new booking is submitted, the server selects eligible rider, owner and outlet in the pickup region by least concurrent assignments, then area-centre proximity. If any one is unavailable, the booking fails atomically and may be retried. Actual vehicle allocation remains a separate carrier-approved step, serialized with shared capacity and rechecked against current duty/availability. Existing assignments remain unchanged when roster settings change or the pool is disabled. The designated legacy pilot identities remain required.

## Launch constraints

- This is a protected development pilot, not a nationwide delivery network. The existing catalog only includes 21 sample service areas.
- A manager must approve actual tariff values and roster coverage. No actual road provider is activated by this release.
- The pilot assigns an origin-region hub and designated interstate transport partner; destination-hub/linehaul scheduling and nationwide routing remain outside this release.
- Ledger allocations are test records, not collected or payable funds. No payment credentials, live deliveries, new subscriptions or real customer accounts are created by this release.
- Pooled team selection checks job caps and available vehicle capacity at booking; capacity is reserved only during carrier allocation. Operators can still experience allocation blocks if available capacity or duty changes in the meantime.
- CI tests verify tariff validation, price previews, quote freeze, authorization, alternate participant assignments and capacity limits in rollback-only synthetic fixtures.
