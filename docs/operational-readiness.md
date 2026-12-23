# Operational readiness release — private pilot

This release builds on the existing authenticated eight-role synthetic pilot. It does not authorize public enrollment, real payments, unreviewed tariffs, or native store publication. The database readiness feature is opt-in and initially disabled; existing vehicles retain legacy pilot readiness until an owner records a check. New vehicles registered while enabled begin offline.

| Workstream | Private-pilot capability in this release | Remaining production gate |
|---|---|---|
| Intelligent dispatch | Accepted-shipment queue, oldest eligible first, explained ranking; server serializes allocations and rechecks duty, region and capacity | Multiple vetted riders/providers per organization, actual route ETAs, load/stress and concurrent allocation acceptance |
| Fleet operations | Owner readiness self-check, explicit maintenance hold, repair-to-pending-to-check transition; availability and inspection changes cannot bypass active reservations | Verified registration, insurance, inspections, real maintenance procedures, safe incident reassignment |
| GPS and routing | Consentful foreground sharing, one shipment per watch, throttled writes; scope and 5-minute TTL enforced on server; declared stops and map | Physical device tests, real driving route/ETA provider, background permissions & native lifecycle |
| Commercial infrastructure | Existing simulated allocation/reconciliation/CSV; open parcel or payment cases block an unsettled test settlement, resolved cases release the hold | Approved tariffs/revenue rules, regulated payment/payout provider, KYC, signed webhooks, reconciliation and refund acceptance; no real funds handled |
| Notifications and support | Private empty-payload realtime invalidation, existing in-app read receipts, scoped support cases, administrator review and recorded resolution | Staffing/SLA, production retention and external channels with delivery and opt-in tests |
| Web and native | Responsive install-manifest and branded home-screen icons; no service worker caches authenticated responses | Real iOS and Android native apps, signing, physical-device tests and store review; installable web metadata is not a native binary |
| Security and production testing | Existing grants and scope, private RLS tables, no client grants on underlying RPCs, opt-in controls; SQL fixture tests positive and denied paths | CI and staging acceptance, independent penetration and concurrency tests, legal/privacy/incident procedures and operational sign-off |

## Rollout

1. Run `npm ci`, `npm run verify`, `npm run build:hosted` and all GitHub CI jobs including PostgreSQL isolation and disposable Supabase integration.
2. Use the existing dedicated private pilot project only. Investigate migration history and compare catalog before applying **only** the new migration. Do not reapply earlier manually applied migrations. Leave readiness disabled during rollout.
3. Confirm private/internal tables are not accessible by authenticated or anonymous clients; verify auth grants, existing journeys and the hosted protected deployment. Then explicitly enable `nearby_private.readiness_config.enabled` in the private development pilot. Use synthetic cases and vehicles only.
4. Verify vehicle pending/pass/hold/repair transitions and server allocation checks, support role boundaries and idempotent retry, settlement hold/resolution, foreground GPS consent/stop/expiry, and Android/iOS browser installation. Do not advance any production or paid integration until the gates above are met.

If the release is disabled, existing recorded pending/held vehicles remain blocked from activation and unresolved payment/parcel cases still block unsettled test settlement. This avoids fail-open behavior. Only the new tools are hidden. No automatic funds movement is enabled.
