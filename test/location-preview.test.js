import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePoints,buildSampleRoute,defaultLocationPair,searchSamplePoints,sampleMapUrl,getSamplePoint} from '../apps/web/location-preview.js';
import {createPreviewStore} from '../apps/web/preview-data.js';

test('address sample routes distinguish city, region/FCT and interstate',()=>{
  assert.equal(buildSampleRoute(defaultLocationPair.pickupId,defaultLocationPair.dropoffId).type,'local');
  assert.equal(buildSampleRoute('abj-wuse','fct-gwagwalada').type,'intrastate');
  assert.equal(buildSampleRoute('lag-ikeja','lag-ikorodu').type,'intrastate');
  assert.equal(buildSampleRoute('abj-wuse','lag-ikeja').type,'interstate');
  assert.equal(buildSampleRoute('lag-ikeja','abj-wuse').type,'interstate');
});
test('fixtures are unique, searchable by area, city or region, and explicitly samples',()=>{
  assert.equal(new Set(samplePoints.map(p=>p.id)).size,samplePoints.length);
  assert.ok(samplePoints.every(p=>p.source==='sample'&&p.country==='Nigeria'));
  assert.deepEqual(searchSamplePoints('WUSE 2, abuja').map(p=>p.id),['abj-wuse']);
  assert.equal(searchSamplePoints('FCT').length,5);
  assert.equal(searchSamplePoints('Unlisted street 999').length,0);
  assert.equal(getSamplePoint('not-real'),null);
});
test('invalid and identical endpoint IDs never produce a quote or map link',()=>{
  assert.throws(()=>buildSampleRoute('abj-wuse','abj-wuse'),/different/);
  assert.throws(()=>buildSampleRoute('missing','abj-wuse'));
  assert.throws(()=>sampleMapUrl('abj-wuse','missing'));
});
test('Google Maps URL supplies ordered sample public area names',()=>{
  const url=new URL(sampleMapUrl('abj-wuse','lag-ikeja'));
  assert.equal(url.origin,'https://www.google.com');
  assert.equal(url.pathname,'/maps/dir/');
  assert.equal(url.searchParams.get('api'),'1');
  assert.equal(url.searchParams.get('travelmode'),'driving');
  assert.equal(url.searchParams.get('origin'),getSamplePoint('abj-wuse').label);
  assert.equal(url.searchParams.get('destination'),getSamplePoint('lag-ikeja').label);
  assert.equal(url.searchParams.has('key'),false);
});
test('sample pricing and estimated times are route-specific and booking preserves endpoints',()=>{
  let n=0;const s=createPreviewStore({now:()=>0,id:()=>String(++n).padStart(32,'0')});
  const quote=dropoffId=>s.quote({pickupId:'abj-wuse',dropoffId,parcelType:'small'});
  const local=quote('abj-garki'),regional=quote('fct-gwagwalada'),interstate=quote('lag-ikeja');
  assert.ok(local.offers[0].amount.minor<regional.offers[0].amount.minor);
  assert.ok(regional.offers[0].amount.minor<interstate.offers[0].amount.minor);
  assert.match(local.offers[0].estimate,/hours/);
  assert.equal(interstate.route.dropoff.id,'lag-ikeja');
  local.route.pickup.label='Forged pickup';
  const b=s.book(local,local.offers[0].providerId,'address-test');
  assert.equal(b.route.pickup.label,getSamplePoint('abj-wuse').label);
  assert.equal(b.route.dropoff.id,'abj-garki');
  assert.equal(b.route.type,'local');
  assert.equal(b.paymentStatus,'not_collected');
  assert.throws(()=>quote('abj-wuse'));
});
