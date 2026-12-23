import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dispatchQueue,createForegroundPositionSharing} from '../apps/web/connected-operations.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('dispatch queue prefers eligible accepted shipments oldest first, reports blocked without reserving',()=>{
 const point=id=>({region:id==='b'?'other':'central'}),anchor=id=>[7.4,9.1];
 const make=(id,at,weight=1,status='booked',step=1)=>({id,status,ownTask:{step},network:{allocated:false},events:[{status:'booked',at}],route:{pickup:{id:'a',region:'central'},parcelDetails:{weightKg:weight}}});
 const fleet=[{id:'v',label:'Van',capacityKg:2,reservedKg:0,available:true,areaId:'a'}];
 const records=[make('new','2026-12-23T10:00:00Z'),make('heavy','2026-12-23T08:00:00Z',3),make('old','2026-12-23T09:00:00Z'),make('unaccepted','2026-12-23T07:00:00Z',1,'booked',0)];
 const result=dispatchQueue(records,fleet,{available:true,areaId:'a'},point,anchor);
 assert.deepEqual(result.rows.map(x=>x.record.id),['old','new','heavy']);assert.equal(result.ready,2);assert.equal(result.blocked,1);assert.equal(fleet[0].reservedKg,0);
});
test('foreground GPS limits frequency, drains an in-flight position before clear, ignores stale callbacks',async()=>{
 let success,clearCount=0,t=0,finish;const published=[],cleared=[];
 const gps={watchPosition(cb){success=cb;return 11;},clearWatch(id){assert.equal(id,11);clearCount++;}};
 const sharing=createForegroundPositionSharing({geolocation:gps,now:()=>t,publish:(id,data)=>{published.push([id,data]);return new Promise(r=>finish=r);},clearPosition:async id=>cleared.push(id)});
 sharing.start('booking');assert.throws(()=>sharing.start('another'));
 const point={coords:{longitude:7.4,latitude:9.1}};success(point);await flush();assert.equal(published.length,1);
 t=16000;success(point);await flush();assert.equal(published.length,1);
 finish();await flush();t=10000;success(point);await flush();assert.equal(published.length,1);
 t=16000;success(point);await flush();assert.equal(published.length,2);
 const stop=sharing.stop();success(point);await flush();assert.deepEqual(cleared,[]);assert.equal(clearCount,1);
 finish();await stop;assert.deepEqual(cleared,['booking']);success(point);await flush();assert.equal(published.length,2);
});
test('foreground GPS refuses invalid positions and stops on permission failure without publishing',async()=>{
 let success,failure,cleared=0,errors=0;
 const sharing=createForegroundPositionSharing({geolocation:{watchPosition(cb,e){success=cb;failure=e;return 1;},clearWatch(){}},publish:()=>{assert.fail('unexpected GPS write');},clearPosition:async()=>{cleared++;},onError:()=>errors++});
 sharing.start('a');success({coords:{latitude:100,longitude:7}});await flush();assert.equal(sharing.id,null);assert.equal(cleared,1);assert.equal(errors,1);
 sharing.start('b');failure();await flush();assert.equal(cleared,2);assert.equal(errors,2);
});
test('install manifest and local PNG assets match declared same-origin sizes without an offline data cache',()=>{
 const root=new URL('../apps/web/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('manifest.webmanifest',root),'utf8'));
 assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'/');assert.equal(manifest.start_url,'/');
 for(const icon of manifest.icons){const png=readFileSync(new URL(icon.src.slice(1),root)),[w,h]=icon.sizes.split('x').map(Number);assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);assert.equal(w,h);}
 const html=readFileSync(new URL('index.html',root),'utf8');assert.match(html,/rel="manifest"/);assert.match(html,/rel="apple-touch-icon"/);
});
