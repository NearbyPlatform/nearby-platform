import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
for (const directory of ['api', 'apps', 'packages', 'test', 'scripts']) {
  for (const path of readdirSync(new URL(directory + '/', root), { recursive: true })) {
    if (path.endsWith('.js')) execFileSync(process.execPath, ['--check', new URL(directory + '/' + path, root).pathname], { stdio: 'inherit' });
  }
}
const migration = readFileSync(new URL('supabase/migrations/20261222164100_foundation.sql', root), 'utf8');
for (const table of ['profiles', 'organizations', 'memberships', 'modules', 'locations', 'providers', 'quotes', 'bookings', 'tracking_events', 'ledger_accounts', 'ledger_batches', 'ledger_entries']) {
  if (!migration.includes('alter table public.' + table + ' enable row level security')) throw new Error('Missing RLS baseline: ' + table);
}
execFileSync(process.execPath, ['scripts/pilot-catalog.js'], {stdio:'inherit'});
console.log('JavaScript syntax, catalog parity and RLS presence checks passed (actual SQL tested separately in CI).');

const canonical = readFileSync(new URL('apps/web/index.html', root), 'utf8');
const release = readFileSync(new URL('apps/web/glass-v31.html', root), 'utf8');
const rolePilot = readFileSync(new URL('apps/web/role-pilot-v1.html', root), 'utf8');
const pilot = readFileSync(new URL('apps/web/platform-v1.html', root), 'utf8');
const legacy = readFileSync(new URL('apps/web/glass-v3.html', root), 'utf8');
if (rolePilot !== release || pilot !== release || legacy !== release || canonical !== release || !release.includes('glass-ui-v31') || !release.includes('data-design-version="glass-v31"')) throw new Error('Glass V3.1 entry must match the canonical HTML and assets.');
if (!readFileSync(new URL('index.html', root), 'utf8').includes('./apps/web/role-pilot-v1.html')) throw new Error('Root preview must open the versioned release.');
