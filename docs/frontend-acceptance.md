# Frontend design acceptance

The public review is a responsive **browser-only preview**. No personal information, account credentials, payment, real booking or backend access is required.

[Open Nearby](https://nearbyplatform.github.io/nearby-platform/apps/web/). Start with **Explore the demo**.

## Automated verification

GitHub Foundation CI runs the Node test suite, syntax checks, offline preview export and real Chrome browser smoke checks. The browser checks cover the customer journey, seven partner/admin workspaces, a sample verification error, quote expiration and recovery, keyboard skip navigation, focus restoration, labeled dialogs, Escape dismissal, named icon-only navigation, live status and result text, contrast spot checks on solid surfaces, narrow viewport reflow and control dimensions. The `nearby-design-review` Actions artifact contains screenshots and the offline preview.

These checks are targeted regression tests, not a full accessibility certification, a real screen-reader session or native-app acceptance.

The master-plan coverage checks also verify every service concept, the distinct areas of every role dashboard, lifecycle labels, and their navigation. Each of the 42 non-queue areas has a dedicated sample record list and drill-down, with an explicit review confirmation, sample states, search/filter/empty states and reset. These are fictional review examples, not completed production workflows. See [coverage and release gates](master-plan-coverage.md).

## Physical-device review (required)

Open the same URL on an iPhone in Safari and an Android phone in Chrome. Do not sign in with personal details. Use the sample identity and displayed sample verification code if desired.

| Journey | Acceptance criteria | iPhone | Android |
| --- | --- | --- | --- |
| Welcome and account | Logo clear, readable copy, controls reachable, sample code error understandable | Pending | Pending |
| Customer booking | Address sample search, numbered point selection, distinct endpoints, city/FCT/interstate labels, swap, comparison, automatic MapLibre/OpenFreeMap, optional external directions link and map error/retry state, price review, confirmation and timeline work; live lookup pending | Pending | Pending |
| Merchant | Order queue, search, filter, detail, status changes, shipments | Pending | Pending |
| Rider | Jobs, back navigation, sample stage progression, completed history | Pending | Pending |
| Other roles | Vehicle owner, outlet, carrier, transport partner and administrator queues and details | Pending | Pending |
| Module and role areas | All 12 service concepts and each role-specific capability area read clearly, open and close correctly, concept labels distinguish planned vs sample workflows; record lists, detail and local review work without actual effects | Pending | Pending |
| Layout | No sideways page scrolling or blocked controls, including at larger text sizes and landscape | Pending | Pending |
| Assistive technology | VoiceOver/TalkBack names, logical reading order, announcements, focus on current content | Pending | Pending |
| Visual approval | Teal/orange logo and palette, picture treatments, typography, spacing and navigation | Pending | Pending |

Keyboard review on desktop: press Tab to reveal Skip to content, Enter, then Tab/Shift+Tab to traverse controls. Select a service dialog, use Escape, confirm focus returns to its opener. Use arrow keys on radio groups. Check focus during filters, searches, tracking and role actions.

Report the device/browser, screen, exact steps and what happened. Retain no personal data or credentials in screenshots. Mark physical acceptance only when reviewed on the actual devices. Design owner approval is a separate gate. Production services and native builds remain deferred.

## Glass UI review
- Inspect translucent chrome and floating navigation at 320px, 390px, tablet and desktop widths; ensure text and controls remain readable, focus is visible and bottom safe area is clear.
- Check booking form/map adjacency on desktop and stacked, action-first order on mobile. Verify MapLibre marker selection and loading/retry behavior.
- Inspect each workspace’s actionable metrics, sample completion progress and direct role-switch dialog, including cancellation/focus restoration and explicit state-reset confirmation.
- Native device appearance and stakeholder acceptance remain pending; design changes do not alter readiness or activate any service.

### Glass V3 release checks
- Open the versioned HTML entry and confirm the visible version label and versioned asset URLs. Check that canonical and release shells match.
- Verify the mobile floating dock, tap height, compact booking, bottom-sheet geometry, role selector focus restoration and 320px dashboard/queue reflow for all eight roles. Review retained desktop, welcome, booking, partner, admin, location-picker and record screenshots.
- Check iPhone Safari and Android Chrome on actual phones as a separate acceptance gate, including glass rendering, scrolling, enlarged text, VoiceOver/TalkBack and safe areas. The browser smoke runs in Chrome; a native iOS design or performance certification is not claimed.

### Glass V3.1 device acceptance
Open [the current version](https://nearbyplatform.github.io/nearby-platform/apps/web/glass-v31.html) on each real device. Under Account choose **Review this device**, select the device/browser, and mark Pass, Issue or Not tested only after doing the described checks. The nine-item checklist covers onboarding, local/interstate booking, role queues, service records, portrait/landscape, keyboard, larger text, assistive technology and appearance. Close the sheet to test and return to it as needed. Drafts are held in the open tab's memory (separate per selected device), cleared by refresh and never uploaded. Copy the report and share it with the project owner. Do not include addresses, credentials or personal details. The report is self-reported evidence, not a certification.

Added automated regression probes for the device review (initial untested state, manual status changes, separate device drafts, report and copy feedback, focus restoration), short landscape navigation, and reduced transparency where supported. CSS uses safe-area env values and a guarded VisualViewport adjustment for a focused text control in a modal; actual keyboard behavior, cutouts, pinch zoom, enlarged text and assistive technology still require physical devices.
