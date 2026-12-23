# Nearby native development pilot

This is a native **read-only synthetic** pilot for Android and iOS, not a production mobile application, not a WebView and not a way to access the protected Vercel web deployment. It does not change the existing web application, production Supabase project, real credentials, or Vercel access controls.

## Local run

1. Use Node 24 and run `npm ci --ignore-scripts --no-audit --no-fund`, then `npm run verify`.
2. Run `npm run pilot:mobile` in a private development terminal. It binds only to 127.0.0.1:8765 and generates a separate random synthetic code for each role. Restarting invalidates all sessions. Do not share or commit the output. Never enter your real account password.
3. Android: obtain a debug APK from the path-scoped Android CI artifact (or build with Android SDK platform 35, build-tools 35.0.0 and JDK). Connect a trusted development device or emulator; run `adb reverse tcp:8765 tcp:8765`, then `adb install -r dist/android/Nearby-Android-Dev.apk` and launch Nearby Dev Pilot. The debug build only connects to 127.0.0.1 over an explicit loopback-only network exception.
4. iOS: use macOS with Xcode and an iOS simulator. Run `npm run build:ios:dev`, unzip the matching-architecture simulator archive, then `xcrun simctl install booted NearbyDev.app` and `xcrun simctl launch booted com.nearby.devpilot`. It connects to localhost under the local-network ATS exception only. This is **not an IPA** and cannot be installed on an iPhone. Do not enable broad ATS exceptions.
5. Select a department and enter its generated code. Verify the heading, queue counts, assigned DEV references, refresh and sign-out. Try the wrong department's code and confirm it is rejected. Repeat across roles. Removing an Android reverse connection: `adb reverse --remove tcp:8765`.

Both applications use native controls, an in-memory 30-minute synthetic session, no embedded passwords, no browser cookies, no push, no payment functionality and no parcel state mutation. The native fixture endpoint checks loopback, rejects browser headers, rate-limits sign-in, scopes each session to its selected role and projects only minimal shipment fields. It is not a production security boundary or a real identity provider.

## Release gates

- Android: APK resource packaging, Java compilation, DEX, zip alignment and ephemeral development signature verification; test login and refresh on a supported emulator or USB-connected device. The debug key changes per build; uninstall a conflicting prior development build if needed (no real data is stored). No Play Console account or production signing identity used.
- iOS: Simulator compilation, architecture/target verification and ad-hoc signing. Simulator runtime test, then physical testing using an appropriately authorized Apple developer signing profile and distribution method. No App Store Connect submission or production signing credentials used.
- Production mobile API: explicitly approve a separate native authentication transport and security architecture; require TLS, server-side role and shipment visibility, no browser-session bypass, short-lived token lifecycle including revocation, secure OS storage when needed, abuse prevention and a privacy review. No direct Supabase auth or database credentials in these development applications.
- Implement and verify authenticated native booking, custody, fleet, foreground location, notifications, accessibility, offline lifecycle and permissions before any real-user rollout. Native GPS background access, real routing, payment and payout require separately approved integrations and physical acceptance.

The local projection deliberately excludes private addresses, parcel descriptions, photos, delivery PINs, financial values and recipient information. Future mobile data fields require a separate authorization and privacy decision.
