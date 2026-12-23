import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {samplePoints} from '../apps/web/location-preview.js';
import {demoOffers} from '../apps/web/logistics-contract.js';
const exemplars={local:['abj-wuse','abj-garki'],intrastate:['abj-wuse','fct-gwagwalada'],interstate:['abj-wuse','lag-ikeja']};
export function pilotCatalog(){
  return {points:samplePoints,rates:Object.fromEntries(Object.entries(exemplars).map(([type,[pickupId,dropoffId]])=>[type,Object.fromEntries(['documents','small','medium'].map(parcelType=>[parcelType,demoOffers({pickupId,dropoffId,parcelType})]))]))};
}
const path=new URL('../supabase/migrations/20261223050000_persistent_logistics.sql',import.meta.url);
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const sql=readFileSync(path,'utf8');
  const next=sql.replace(/\$nearby_catalog\$[\s\S]*?\$nearby_catalog\$/,()=>'$nearby_catalog$'+JSON.stringify(pilotCatalog())+'$nearby_catalog$');
  if(process.argv.includes('--write'))writeFileSync(path,next);
  else if(next!==sql)throw new Error('SQL pilot catalog is stale. Generate it with node scripts/pilot-catalog.js --write.');
}
