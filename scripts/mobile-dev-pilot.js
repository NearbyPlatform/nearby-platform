import {randomBytes} from 'node:crypto';
import {makeMobileDevelopmentServer} from '../apps/mobile/dev-server.js';
import {DEMO_ROLES} from '../packages/core/modules.js';

const port=Number(process.env.NEARBY_SYNTHETIC_MOBILE_PORT||8765);
const codes=Object.fromEntries(Object.keys(DEMO_ROLES).map(role=>[role,randomBytes(24).toString('base64url')]));
const {listen,server}=makeMobileDevelopmentServer({codes});
await new Promise((resolve,reject)=>{server.once('error',reject);listen(port).once('listening',resolve);});
console.log('Nearby synthetic native development server: http://127.0.0.1:'+server.address().port);
console.log('These ephemeral synthetic codes grant access only to this local fixture. Never enter a real account password.');
for(const [role,code] of Object.entries(codes))console.log(role+': '+code);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>process.exit(0)));
