# Nearby UI direction — role-based design review

## Decision
Prioritize user experience and visual acceptance before real service integration. This responsive browser prototype is not the final native application or production software. Supabase, real authentication, live providers and financial services are disconnected from the UI. No personal details are required.

## Brand
See [brand identity](brand-identity.md) for the supplied Nearby teal/orange mark, colour palette and approval requirements. The shared design system provides responsive navigation, visible focus, readable typography, warm neutral surfaces, and Nigerian lifestyle photography (illustrative, not actual staff). Final vector brand assets and native app icons remain future deliverables.

## Principal workspaces

| Role | Sample journey |
| --- | --- |
| Customer | Route/parcel → compare delivery options → price review → confirm sample booking → tracking timeline. |
| Merchant | Order queue → prepare → ready for collection → sample handover; separate local parcel booking and shipment activity. |
| Rider | Assigned job → accept → record sample pickup → record sample delivery. |
| Vehicle owner | Registration draft → sample inspection → conceptual agreement review → sample handover. |
| Outlet / space | Expected parcel → intake → prepare collection → simulated release. |
| Carrier | Dispatch request → review → assign → completion. |
| Transport partner | Manifest draft → review → sample departure → sample arrival. |
| Administrator | Sample partner review → start review → close review; module registry and financial readiness concept. |

Each role uses a dedicated home, role-based shell navigation, metrics derived from synthetic records, searchable/filterable queues, record details, ordered workflow stages, empty results and completed history. The customer journey and merchant's manual delivery booking retain their previous local behavior. Changing workspace or refreshing clears the local session.

The module lifecycle is unchanged: Logistics is the interactive customer preview and eleven module entries are Coming Soon. Partner workflow simulations do **not** activate these services.

## Review and acceptance
- Switch workspace in Account and inspect the role-specific home, queue, record details, action, and history.
- Verify mobile and desktop responsive layouts, search/filter behavior, status/metric updates and completion.
- Inspect visual clarity, keyboard focus, physical phone testing, contrast and stakeholder approval before connecting live services.
- Follow the [frontend acceptance checklist](frontend-acceptance.md), including assistive-technology and physical-phone review.
- Use GitHub Pages or the offline export. Check current GitHub Actions results for actual browser evidence, not just source code.

## Integration gate
No genuine identity checks, rider availability, carrier dispatch, partner approval, parcel release, signed agreement, payment, settlement, or delivered shipment is represented by these sample records. Production workflows require authenticated and authorized backend logic, verified partners, persistent transactions, security and operational approvals.
