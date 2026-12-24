import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const web=new URL('../apps/web/',import.meta.url);
const read=name=>readFileSync(new URL(name,web),'utf8');
let css=read('styles.css');
for (const name of ['courier.jpg','merchant.jpg','brand-reference.jpg','network-hub.jpg']) {
  const photo=readFileSync(new URL(name,web)).toString('base64');
  css=css.replaceAll("url('./"+name+"')","url('data:image/jpeg;base64,"+photo+"')");
}
const clean=source=>source.replace(/^import\s+[^\n]+\n/gm,'').replace(/^export\s+/gm,'');
const script=['portal-routes.js','location-preview.js','logistics-contract.js','logistics-client.js','connected-operations.js','map-provider.js','preview-data.js','role-workspaces.js','ecosystem-plan.js','capability-samples.js','icons.js','device-review.js','app.js'].map(name=>clean(read(name))).join('\n');
const html=read('index.html')
  .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>\n?/g,'')
  .replace(/<meta name="apple-mobile-web-app-capable"[^>]*>\n?/g,'')
  .replace(/<link rel="stylesheet" href="\.\/styles\.css(?:\?[^"]*)?">/,'<style>'+css+'</style>')
  .replace(/<script type="module" src="\.\/app\.js(?:\?[^"]*)?"><\/script>/,'<script type="module">'+script.replace(/<\/script/gi,'<\\/script')+'</script>');
const out=resolve(process.argv[2]||'dist/Nearby_UI_Preview.html');
mkdirSync(dirname(out),{recursive:true});writeFileSync(out,html);
console.log('Offline design review written to '+out);
