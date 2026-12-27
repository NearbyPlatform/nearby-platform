// Public navigation is deliberately separate from server-side role authorization.
export const PORTAL_SLUGS=Object.freeze({customer:'customer',merchant:'merchant',rider:'dispatch-rider',owner:'vehicle-owner',outlet:'hub',carrier:'carrier',transport_partner:'transport-partner',administrator:'administrator'});
export const PORTAL_LABELS=Object.freeze({customer:'Customer',merchant:'Merchant',rider:'Dispatch rider',owner:'Vehicle owner',outlet:'Hub / collection centre',carrier:'Carrier',transport_partner:'Transport partner',administrator:'Administrator'});
export const portalPath=(role,stage='sign-in')=>Object.hasOwn(PORTAL_SLUGS,role)&&['sign-in','sign-up','dashboard'].includes(stage)?'/portal/'+PORTAL_SLUGS[role]+'/'+stage:'/workspaces';
export function parsePortalPath(path){
 const normalized=path.replace(/\/$/,'').replace(/\.html$/,'');
 const m=normalized.match(/^\/portal\/([^/]+)\/(sign-in|sign-up|dashboard)$/);
 if(!m)return null;
 const role=Object.keys(PORTAL_SLUGS).find(r=>PORTAL_SLUGS[r]===m[1]);
 return role?{role,stage:m[2]}:null;
}
export const publicPortalPages=()=>[
 {path:'/workspaces',title:'Choose your workspace | Nearby'},
 {path:'/track',title:'Track your parcel | Nearby'},
 {path:'/estimate',title:'Get a delivery estimate | Nearby'},
 {path:'/network',title:'The Nearby delivery network | Nearby'},
 {path:'/join-network',title:'Join the delivery network | Nearby'},
 {path:'/points',title:'Nearby Points | Nearby'},
 ...Object.keys(PORTAL_SLUGS).flatMap(role=>['sign-in','sign-up','dashboard'].map(stage=>({path:portalPath(role,stage),title:PORTAL_LABELS[role]+' · '+({'sign-in':'Sign in','sign-up':'Request access',dashboard:'Dashboard'}[stage])+' | Nearby'})))
];
