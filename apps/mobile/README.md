# Nearby mobile (Android foundation)

Two separately installable Flutter app targets reuse the existing Nearby hosted service and authoritative role permissions, with native home and navigation and an HTTPS-contained web portal for existing operational workflows. This is an incremental native-client foundation, **not commercial acceptance**. Both are independently versioned, currently 0.1.0+1. `com.nearbyplatform.customer` and `com.nearbyplatform.partner` remain proposed until publisher availability and signing are verified.

- `customer`: quote/preparation, receiver tracking, points, orders and account; only customer portal routes.
- `partner`: rider, owner, hub, carrier, transport partner and merchant destinations with no administrator destination; selected workspace is never a grant.
- `shared`: theme, brand, explicit origin and route allowlist, load/error/retry handling using the WebView cookie/session stack. It injects no JS channels, credentials, spoofed origin header, or client data fallback. The existing server continues to authorize every operation. No cross-origin payment or arbitrary external navigation.

The existing deployment is still invitation/commissioning gated, and this change does not enable anything on it. Native access to camera, notifications, active-duty background GPS, provider onboarding document capture, payment handoff with proper authorization, direct native Auth/API, deep links, and physical device acceptance are separate gated work. No production signing key or Google Play submission. Debug builds are internal verification only.

## Build and test
Pinned Flutter 3.50.4 (framework `fd84ba6db81a704a5cc59ea539c3ecc244c930b3`), Android SDK 36 and NDK matching Flutter. From each of `shared`, `customer`, `partner`, run `flutter pub get`, `flutter analyze`, and `flutter test`. For each app run `flutter build apk --debug` and install on separate test devices with synthetic invited accounts. Run the web/API verification as before. Device acceptance must confirm guest preparation, sign-in, route containment, independent role grants, delayed/revoked assignment state, custody, cross-app status, reconnect, current pilot capacity, no data exposure, and actual permissions. No live customer records in testing.

See [two-app architecture](../../docs/mobile-two-app-architecture.md). The first native build uses the existing same-origin operations rather than creating a duplicate authentication or dispatch implementation.
