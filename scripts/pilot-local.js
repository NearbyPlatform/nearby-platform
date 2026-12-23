import {randomBytes} from 'node:crypto';
import {makeServer} from '../apps/api/server.js';
import {DEMO_ROLES} from '../packages/core/modules.js';
// A deliberately loopback-only exercise. Every run generates fresh test access codes.
const pilotAccounts=Object.fromEntries(Object.keys(DEMO_ROLES).map(role=>[role,randomBytes(24).toString('base64url')]));
const port=Number(process.env.PORT||3000);
makeServer({pilotAccounts}).listen(port,'127.0.0.1',()=>{
  console.log('Nearby synthetic role pilot (loopback only; never expose these tester codes publicly).');
  for(const [role,accessCode] of Object.entries(pilotAccounts))console.log(role+': http://127.0.0.1:'+port+'/role-pilot-v1.html?mode=pilot&portal='+role+' | Test access code: '+accessCode);
});
