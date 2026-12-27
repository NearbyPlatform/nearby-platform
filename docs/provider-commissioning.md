# Provider commissioning — controlled release

This synchronizes two already-installed migrations with the repository. Do
not reapply them to the dedicated Nearby project if their migration names and
definitions are present. New deployments from an empty database apply them in
order. No gate is enabled by these migrations.

## Operation and launch boundaries

| Workstream | Implemented in this release | Commercial gate |
|---|---|---|
| Registration | Preserved guarded email signup and verification | Confirm approved SMTP sender, real disposable mailbox, OTP failure/expiry/duplicate tests, rate limits; then owner enables both flags. |
| Walking | Manager-only eligibility preflight; maximum 3 kg, documents/small, region and area-centre distance at most 2 km; fresh duty and no active assignment; reviewed walkers excluded from pooled motor allocation | Actual walk routes/terrain, atomic vehicle-free custody and capacity, payout calculation, delivery proof, legacy isolation, supervised trial. |
| Points | Operator submits public business details and declared slots; manager attests review and approves; consent, programme, current verification and active access gate lookup | Physical inspection, verified locations, real storage inventory/reservations, handoff compensation and actual pickup/drop-off activation. No public point bookings. |
| KYC | Manager-only outcome review reference, role programme, expiry, revision/audit, scoped self-view | Secure verification provider and guarantor workflow, documented consent, revocation, retention, periodic checks, enforcement and review of existing assignments. |
| Fleet | Existing owner readiness and allocation retained; approval programme distinguishes fleet | Company-specific worker membership and vehicle permissions, contracts, insurance, verification and partner settlements. |
| Security | Existing PIN proof, private scoped foreground GPS and support retained | Native active-duty GPS and permissions, staffed emergency protocol, escalation and physical-device acceptance. |
| Commercial | Existing read-only readiness diagnostics and payment gates retained | Approved local service coverage, actual tariffs, dedicated sandbox provider, verified reconciliation and supervisor-led real parcel pilot. |

No real identity or guarantor documents, fake locations, payments, subscriptions,
or reviewer claims are created. A point directory result is a reviewed business
listing, not approval to visit or hand over a parcel. The public response omits
operator IDs, private contact details and storage slot counts. Any edit resets
publication; an operator can withdraw consent and an administrator can pause.
Review expiry/revocation is reflected by the directory predicate.

## Verification
- Node tests exercise hosted request/role checks, allowlists and projection.
- Database CI uses rollback-only synthetic fixture accounts and verifies
  access isolation, optimistic concurrency, publication consent, walking
  screening and motor-pool separation.
- Browser CI covers all eight dashboards using independent fixtures plus
  directory and commissioning controls.
- Actual hosted accounts, live identity evidence, real SMTP delivery and
  physical parcel testing remain separately required.

Before enabling commercial service, reconcile repository migrations with
installed migration history, verify current production and preview commit,
run all CI checks, review database advisors and compare actual field evidence.
