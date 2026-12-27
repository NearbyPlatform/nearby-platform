# Receiver tracking and workforce safety — release acceptance

## Recipient journey
- The sender uses existing shipment reference and a revocable private receiver URL.
  The reference by itself must never grant access to private shipment data.
- Public page requires no sign-in. Only the broad status and last recorded
  update are currently available; the next step is labelled as expected.
- Extend the authenticated operational event projection in a reviewed database
  migration to display actual coarse checkpoint labels (e.g. origin hub,
  destination hub, out for delivery), next planned checkpoint and ETA only
  when supported by verified routing data. Do not expose street addresses,
  PINs, driver identity, contact data, precise rider GPS, or internal prices.
- Replace the fixed seven-day link expiry for long-haul shipments with an explicitly
  bounded shipment-lifecycle policy; sender can revoke and rotate links.
- Add sender-triggered native share, optional consented email/SMS/WhatsApp via
  approved provider; distinguish requested from delivered notifications,
  use an idempotent outbox, never include PIN in a tracking link.

## Workforce verification
- Existing workforce accounts remain approval-only. A real KYC provider and
  approved onboarding policy are required before collecting identity documents.
- Verify government-issued ID using the approved provider, identity match /
  liveness where justified, driver's licence, vehicle registration and
  applicable insurance, verified contact and emergency contact where consented,
  and operational service area. Provide manual review, rejection reasons,
  correction/resubmission, expiration/reverification and suspension.
- Store verification reference, outcome, reviewer and expiry; do not expose
  document images, ID numbers or biometric data to customer-facing services.
  Use private access-controlled storage only if retention is necessary.
- Enforce active approval and vehicle eligibility server-side before assignment;
  do not infer identity, residence or eligibility from GPS or a geofence.
- Verify declared operating base via a scheduled, consented check-in or
  approved evidence. Do not continuously monitor the rider at home.

## Live operations and safety
- Existing foreground device GPS is opt-in, only during assigned active delivery,
  with stop control and stale location expiry. Production native background
  sharing needs a clear permission prompt, persistent indicator and immediate
  off-duty stop; restrict access to authorized operational users.
- Add freshness and accuracy indicators, last-known position, reconnect states,
  dispatch escalation on lost connection or unexpected route, and human review.
  GPS gaps or deviations alone must not prove misconduct.
- Add emergency assistance/SOS, incident case, chain-of-custody scans, proof
  of pickup/delivery, receiver PIN, insurance/claims and prohibited-item policy.
- Acceptance needs consent withdrawal, denied GPS, poor GPS, offline/reconnect,
  expired verification, wrong-role access and revocation test cases, plus
  supervised real device trials and privacy/retention approval. Do not use
  actual identity documents or real payments in disposable testing.
