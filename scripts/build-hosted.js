import { publicPortalPages } from '../apps/web/portal-routes.js';
import { dirname } from 'node:path';
import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const web = new URL('apps/web/', root), out = new URL('dist/hosted/', root);
// Only publish the runtime UI assets. No repository, schema, local API,
// environment files or legacy demo entry points are included.
const assets = [
  'app.js','styles.css','logistics-contract.js','logistics-client.js','connected-operations.js',
  'preview-data.js','role-workspaces.js','ecosystem-plan.js','capability-samples.js',
  'location-preview.js','map-provider.js','device-review.js','icons.js',
  'courier.jpg','merchant.jpg','brand-reference.jpg','network-hub.jpg','portal-routes.js','manifest.webmanifest','install-icon-192.png','install-icon-512.png',
];
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all(assets.map(name => copyFile(new URL(name, web), new URL(name, out))));
// Pin the portable QR decoder via package-lock; never fetch a QR image or
// executable decoder from an external CDN at runtime. Include its license.
await copyFile(new URL('node_modules/jsqr/dist/jsQR.js', root), new URL('jsQR.js', out));
await copyFile(new URL('node_modules/jsqr/LICENSE', root), new URL('jsQR-LICENSE.txt', out));
const html = await readFile(new URL('index.html', web), 'utf8');
if (!html.includes('<head>') || html.includes('nearby-hosted')) throw new Error('Unexpected canonical HTML.');
const hostedHtml=html.replace('<head>', '<head>\n<meta name="nearby-hosted" content="database">').replaceAll('href="./','href="/').replaceAll('src="./','src="/');
await writeFile(new URL('index.html', out), hostedHtml);
for(const page of publicPortalPages()){
 const target=new URL(page.path.slice(1)+'.html',out);
 await mkdir(dirname(target.pathname),{recursive:true});
 await writeFile(target,hostedHtml.replace(/<title>[^<]*<\/title>/,'<title>'+page.title+'</title>'));
}
console.log('Hosted pilot static assets built (database mode, no credentials).');
