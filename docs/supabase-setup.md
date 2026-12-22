# Supabase handoff

1. Create a separate Nearby organization and an empty development project named nearby-dev using the company's email.
2. Share only the project dashboard link or project reference with the development assistant. Never share a password, access token, JWT secret, service-role/secret key, or full database connection string in chat or Git.
3. Use the current Supabase CLI and a supported local container runtime. Run `supabase init` in the repository root to generate the CLI-version-specific configuration, inspect it and commit the non-secret configuration.
4. Start a disposable local project with `supabase start`. Apply the committed migration locally and inspect schema and policies. If needed, use `supabase db reset --local` **only on the disposable local database**.
5. Run `psql -v ON_ERROR_STOP=1 "$LOCAL_DATABASE_URL" -f supabase/tests/foundation.sql` using the local development database connection from the CLI. The SQL uses a rollback and synthetic users; never run this on production. Check the actual database roles/grants, and extend tests to every role and protected resource.
6. Confirm the remote project ID, empty dev schema, ownership and authorization; link via `supabase link --project-ref <nearby-development-project-ref>`. Preview migration status, review the SQL, then apply using the normal migration workflow only after local testing. Never run a remote reset or a destructive migration.
7. Configure server-side runtime environment variables/managed secrets once real Auth and persistence are implemented. Browser clients may use only appropriate publishable configuration. Never expose a service-role or secret key.
8. Add separate Supabase projects for staging/production and isolated credentials only when required.
9. Enable/verify MFA for privileged accounts, backup/restore, audit, access policies and monitoring before handling real data.

## Current status

- Migration: supabase/migrations/20261222164100_foundation.sql (not applied or PostgreSQL-tested in this environment).
- SQL access checks: supabase/tests/foundation.sql (not executed; requires a local Supabase database).
- The running web prototype does not read any Supabase variables or connect to a database.
- No secrets are required for current GitHub CI. Configure the actual application connection in a separate integration pull request after fresh dev database tests.

Official guides:
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/local-development/cli-workflows
