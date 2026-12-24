# Two-region custody: protected pilot

New interstate bookings under the existing manager-enabled dispatch pool now require an eligible destination rider, outlet and fleet owner. A destination vehicle and team capacity are reserved transactionally at booking. Quote previews check both regions but do not reserve capacity. Legacy fixed-account and local/intrastate behavior are unchanged. No roster or service switch is changed by this migration.

1. Sender, carrier, origin owner and linehaul partner confirm readiness. Carrier reserves origin vehicle, origin rider collects and origin hub scans and releases.
2. Origin release ends origin rider access and clears its last location. Linehaul partner confirms destination arrival; origin outlet loses active access and destination outlet receives active assignment.
3. Destination outlet scans the same reference, verifies receipt, and releases only if the assigned destination rider is on duty in the correct region and the reserved vehicle is ready. The destination rider becomes the sole active rider.
4. The destination rider verifies recipient PIN to deliver. The transfer gate blocks old or alternate status APIs from bypassing destination release. Duplicate receipt/release is idempotent. Final delivery releases fleet workload reservations.

The administrator and authorized shipment participants see the custody stages. Destination owner sees reserved fleet capacity; this does not give them access to customer or parcel details. Regional staffing and vehicle requirements are checked at booking and release. This workflow does not guarantee physical custody, road-distance accuracy, linehaul schedules, regional coverage or certified fleet safety. Administrators must provision real regional staff, duty and fleet data before physical trials. Existing pilot use of fictitious records remains mandatory.

The legacy ledger still balances provisional role-level allocations. For pooled interstate bookings it is not a payment instruction: two-leg role distributions are unapproved, departmental shares are hidden, and simulated settlement is blocked. No live money movement is enabled. Operational exception reassignment/recovery and provider integration require further acceptance.
