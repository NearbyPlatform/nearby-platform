# Customer registration activation
The public estimate, parcel and receiver steps remain available before sign-in.
A new customer can create a password, verify a code delivered to their email,
and sign in without leaving the booking draft. The draft stays in browser
memory only and is discarded on leaving the page or refreshing it.
Workforce and administrator accounts are unchanged and require approval.

## Release gates (both off by default)
1. Configure the dedicated Nearby Supabase Auth project with email confirmation
   required, a verified custom SMTP sender, the signup confirmation template
   containing the Supabase email token (`{{ .Token }}`), and a valid site URL.
   Confirm password strength, leaked-password protection where available, and
   Auth email/OTP rate limits. Set platform-wide abuse protection before opening
   this public endpoint. Do not disable confirmation to make a test pass.
2. Run a disposable real mailbox test: new address, correct/incorrect/expired
   code, duplicate address, existing workforce account, revoked customer, and
   checkout with the same tab kept open. Verify that no tokens reach frontend
   JSON and no workforce role is created.
3. Owner-controlled database setting: enable
   `nearby_private.customer_signup_config` only after gates and test pass.
   Set `NEARBY_CUSTOMER_SIGNUP_ENABLE=true` on the existing Vercel production
   deployment. Both controls are required for the hosted signup endpoint.
   Roll back by disabling either gate; existing customer access is unaffected.
4. Existing invitation intake remains available when registration is off.
   Customer account creation is not permission to collect payments, dispatch
   real parcels, or access any workforce role. Commercial operations have
   independent approved tariff, roster, partner and payment gates.

The database grant requires a recent registration intent, a non-anonymous Auth
user created after that intent, confirmed email, and no existing profile,
membership or portal grant. Intents are bounded and expire for activation after
30 days; stale entries are removed on subsequent intake. Before launch,
schedule retention cleanup even during periods with no further signup.
