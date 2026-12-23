# Nearby UI direction — role-based design review

## Decision
Prioritize user experience and visual acceptance before real service integration. This responsive browser prototype is not the final native application or production software. Supabase, real authentication, live providers and financial services are disconnected from the UI. No personal details are required.

## Brand
See [brand identity](brand-identity.md) for the supplied Nearby teal/orange mark, colour palette and approval requirements. The shared design system provides responsive navigation, visible focus, readable typography, warm neutral surfaces, and Nigerian lifestyle photography (illustrative, not actual staff). Final vector brand assets and native app icons remain future deliverables.

## Nearby Glass visual upgrade
The original Nearby identity now has a mobile-first frosted-glass visual language: translucent top navigation, a floating inset mobile tab bar, softly rounded sheets, restrained highlights, and solid high-contrast reading surfaces. The shell uses the device system font stack; no imitation of a proprietary interface or new brand asset is introduced. Motion is restrained and respects reduced-motion preferences. The blur is CSS-enhanced, with solid-colour fallback.

The customer home groups the actual MapLibre map alongside address and parcel controls on wide screens, and places the actionable controls first on narrow screens. Shipment counts are computed from local records and open the matching activity filter. Partner home dashboards prioritize clickable status counts, a measured sample completion bar, open work, and the next action; promotional hero banners no longer crowd their operational overview. The header workspace selector opens a keyboard-accessible dialog with all eight roles and an explicit confirmation because switching resets local sample state. Account navigation retains the existing role selection and scope information.

These designs remain responsive web previews, not native iOS builds. Real street search, routing, auth, payment and persistent storage remain disconnected.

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

## Glass V3 — mobile-first release
The versioned preview is [Nearby Glass V3](https://nearbyplatform.github.io/nearby-platform/apps/web/glass-v3.html). The repository root points to this release, the canonical app entry matches it, and versioned asset requests plus the visible “Glass V3 · Demo” label identify the upgrade rather than a cached older preview.

The design adds a layered ivory, teal and amber atmosphere, illuminated card rims, a distinctly tinted three-state metric system, a floating frosted header and navigation dock, sculpted buttons and fields, a compact photo lens on the welcome and delivery screens, full-width mobile modal sheets, and glass treatments on all role, record, service, booking, tracking and account surfaces. Solid reading bases and text contrast are retained; maps themselves are not filtered. All existing sample actions and service lifecycle distinctions remain unchanged. Backdrop blur is limited to navigation, sheets and photo overlays, with fallback colours and reduced-motion/forced-colour support.

## Glass V3.1 — device readiness
[Open the Glass V3.1 preview](https://nearbyplatform.github.io/nearby-platform/apps/web/glass-v31.html). The previous Glass V3 URL and canonical entry also serve this release. The update retains the glass visual system while respecting safe-area insets, short landscape viewports and reduced-transparency preferences; native modal focus and scroll behavior are retained. A local-only nine-item device review in Account makes physical review actionable. Reviewers select their actual browser/device, mark each journey manually and copy their report. A report is not a production acceptance decision and no real backend is connected.
