import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
for (const directory of ['apps', 'packages', 'test', 'scripts']) {
  for (const path of readdirSync(new URL(directory + '/', root), { recursive: true })) {
    if (path.endsWith('.js')) execFileSync(process.execPath, ['--check', new URL(directory + '/' + path, root).pathname], { stdio: 'inherit' });
  }
}
const migration = readFileSync(new URL('supabase/migrations/20261222164100_foundation.sql', root), 'utf8');
for (const table of ['profiles', 'organizations', 'memberships', 'modules', 'locations', 'providers', 'quotes', 'bookings', 'tracking_events', 'ledger_accounts', 'ledger_batches', 'ledger_entries']) {
  if (!migration.includes('alter table public.' + table + ' enable row level security')) throw new Error('Missing RLS baseline: ' + table);
}
console.log('JavaScript syntax and migration RLS presence checks passed (not a SQL execution test).');
