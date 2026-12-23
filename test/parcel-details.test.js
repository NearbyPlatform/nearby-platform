import test from 'node:test';
import assert from 'node:assert/strict';
import {validateParcelDetails,createLogisticsStore,isParcelPhoto} from '../apps/web/logistics-contract.js';
const fixture={weightKg:1.25,description:'  Sealed carton  ',handling:'fragile',instructions:' Keep upright ',photo:null};
test('parcel declarations are normalized, bounded and attached immutably to the booking',()=>{
 const cooked=validateParcelDetails(fixture);
 assert.deepEqual(cooked,{weightKg:1.25,description:'Sealed carton',handling:'fragile',instructions:'Keep upright',photo:null,hasPhoto:false});
 const store=createLogisticsStore();
 const q=store.quote('sender',{pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small',parcelDetails:fixture});
 q.route.parcelDetails.description='tampered';
 const b=store.book('sender',{quoteId:q.id,providerId:q.offers[0].providerId},'fixture-key');
 assert.equal(b.route.parcelDetails.description,'Sealed carton');
 assert.throws(()=>store.get('other',b.id),{code:'not_found'});
});
test('invalid parcel weight, description, handling, instructions and images fail closed',()=>{
 for(const details of [null,{}, {...fixture,weightKg:0},{...fixture,weightKg:25.01},{...fixture,weightKg:'1.25'},{...fixture,weightKg:1.001},{...fixture,description:'  '},{...fixture,description:'x'.repeat(251)},{...fixture,handling:'bad'},{...fixture,instructions:'x'.repeat(251)}])
  assert.throws(()=>validateParcelDetails(details),{code:'invalid_parcel'});
 for(const photo of ['javascript:alert(1)','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,bad','data:image/jpeg;base64,/9j/'+ 'A'.repeat(120001)]) {
   assert.equal(isParcelPhoto(photo),false);assert.throws(()=>validateParcelDetails({...fixture,photo}),{code:'invalid_parcel_photo'});
 }
});
