# Nearby UI direction — v0.2 review

## Decision
Prioritize the user experience and visual identity before backend integration. The responsive browser design is a review prototype, not the final Flutter app or live product. Supabase, real authentication and live providers are intentionally disconnected from this front end. No user data is collected.

## Provisional visual identity
- Forest #173e32, lime #d6f480, off-white #f5f6f1, legible dark type and soft module accents.
- Wordmark: lowercase nearby. with a compact green n mark. This is a provisional design decision; obtain owner approval and brand trademark clearance before release.
- Consistent 10–24px corner radii, restrained shadows, icon-first navigation, 44+ px primary actions and visible focus states.
- Original generated Nigerian courier photography is illustrative brand material, not a live Nearby staff image.

## Navigation
Desktop sidebar and mobile bottom tabs: Home, Send, Activity, Explore, Account.
The first complete customer flow is route/parcel → provider comparison → review → confirmation → shipment timeline.
Explore lists all 12 modules with explicit coming-soon status. Account offers 8 role previews; non-customer partner/admin workspaces are concept panels only.

## Prototype review
1. Open the responsive web app or run npm run preview:export and open dist/Nearby_UI_Preview.html in a modern browser.
2. Check wordmark, typography, palette, mobile hierarchy, parcel controls and photography.
3. Complete a sample booking, verify breakdown and tracking, check filters and the sample tracking shortcut.
4. Explore coming-soon modules and partner role views.
5. Review touch/keyboard focus, accessibility, loading/empty/error states, and mobile/desktop browser smoke evidence.

## Next steps after visual approval
Refine sign-up/onboarding, profile, address and consent flows; design more detailed merchant/rider/outlet operations; mature component library and approved brand assets; implement Flutter/Next/Nest strategy; then connect authentication and persistent services without changing agreed journeys. Do not represent sample quotes, tracking or coming-soon services as real operations.
