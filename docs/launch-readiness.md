# Private-pilot launch readiness

Administrator → Account → **Launch readiness** displays live, read-only configuration and pickup coverage diagnostics. The designated administrator grant is checked server-side. It reports tariff and roster versions, duty counts, available vehicles, service switches, and each catalog region's eligible team counts for a representative 5 kg package. A region may have no eligible owner at 5 kg while having capacity for a smaller item. Counts are limited to authorized roster members for coverage; global availability counts include authorized pilot members. The dashboard does not certify road coverage, destination custody, staffing safety, live funds, or commercial readiness.

Customers and merchants see an advisory availability indicator in price previews and newly issued quotes. Private staff identities, duty counts and fleet details are not exposed by these responses. The indicator uses the same candidate predicate as the booking trigger. It is not an inventory reservation, ETA, or a promise of successful booking, and the booking transaction still rechecks actual eligibility under the allocation lock. Existing quotes and bookings are unchanged; disabled pooling explicitly remains fixed-account pilot mode.

## Commissioning order

1. Review and publish manager-approved **test** tariffs; verify distance and weight pricing.
2. Configure previously authorized staff and regional workload caps. Have owners pass readiness checks and activate their fleet, and riders go on duty. Enable the dispatch pool only after reviewing coverage. Validate local and intrastate handovers with synthetic parcels; verify service availability disappears when duty or capacity runs out.
3. Establish destination hub and linehaul coverage before public interstate deliveries. The region report evaluates **pickup** service only.
4. Approve the dedicated road provider, data sharing, limits and operating budget. The current straight-line estimates must not be represented as road kilometres.
5. Connect a dedicated payment sandbox, complete secure reconciliation and settlement acceptance, obtain operational and legal/accounting approval and perform physical device testing before accepting real shipments or funds.

No tariff, roster membership, service enablement, new user, provider, payment, or subscription is changed by this release.

### Commercial commissioning facts
The administrator's launch readiness view also reports actual journey policy revision, approved active partners and corridor rates, freight rates, database payment mode, payout switch, counts of active test/live recipients, confirmed test collections and unresolved payout records. No credential, beneficiary code, individual payment or private shipment data is returned. These checks are read-only and cannot enable commercial launch. Provider account approval, messaging/identity onboarding, real partner contracts, insurance and field acceptance remain outside this diagnostic.
