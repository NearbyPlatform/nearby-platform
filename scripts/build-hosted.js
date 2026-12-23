import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const web = new URL('apps/web/', root), out = new URL('dist/hosted/', root);
// Only publish the runtime UI assets. No repository, schema, local API,
// environment files or legacy demo entry points are included.
const assets = [
  'app.js','styles.css','logistics-contract.js','logistics-client.js','connected-operations.js',
  'preview-data.js','role-workspaces.js','ecosystem-plan.js','capability-samples.js',
  'location-preview.js','map-provider.js','device-review.js','icons.js',
  'courier.jpg','merchant.jpg','brand-reference.jpg',
];
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all(assets.map(name => copyFile(new URL(name, web), new URL(name, out))));
const html = await readFile(new URL('index.html', web), 'utf8');
if (!html.includes('<head>') || html.includes('nearby-hosted')) throw new Error('Unexpected canonical HTML.');
await writeFile(new URL('index.html', out), html.replace('<head>', '<head>\n<meta name="nearby-hosted" content="database">'));
console.log('Hosted pilot static assets built (database mode, no credentials).');
