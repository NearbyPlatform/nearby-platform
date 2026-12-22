# Nearby security policy

This is a private Phase One prototype, not a production system.

- Report potential vulnerabilities privately to the Nearby repository owner using an approved company-controlled channel; do not file sensitive evidence in public issues.
- Never commit secrets, service keys, database passwords, signing keys, private data or live payment information.
- Use personal named, least-privilege company-authorized accounts, MFA, recovery codes, and separate development, demo, staging and production projects.
- The demo session picker is intentionally open and does not authenticate real people. Demo bookings are session-scoped and ephemeral; never insert real addresses, names, payments or operational records.
- Production release requires actual authentication, complete server authorization, verified RLS, transaction and idempotency tests, logging, rate limiting, a privacy review, backup/restore evidence, incident procedures and deployment approval.
- Only server-side applications may hold privileged Supabase or payment credentials. Never put these in the web bundle, mobile app, GitHub issues or logs.
- CI uses a read-only token and pinned official actions; update pins after reviewing release notes.
