import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePoints,getSamplePoint} from '../apps/web/location-preview.js';
import {prototypeMapConfig,sampleAnchor,mapScene,createMapLibreRenderer} from '../apps/web/map-provider.js';

test('Nearby prototype uses independent, pinned keyless OpenFreeMap configuration',()=>{
  assert.equal(prototypeMapConfig.provider,'maplibre');
  assert.equal(prototypeMapConfig.style,'https://tiles.openfreemap.org/styles/liberty');
  assert.match(prototypeMapConfig.script,/maplibre-gl@5\.24\.0/);
  assert.match(prototypeMapConfig.attribution,/OpenStreetMap/);
  for(const url of [prototypeMapConfig.style,prototypeMapConfig.script,prototypeMapConfig.stylesheet,prototypeMapConfig.alternateScript,prototypeMapConfig.alternateStylesheet]){
    assert.equal(new URL(url).searchParams.has('key'),false);
    assert.equal(new URL(url).protocol,'https:');
  }
});
test('every example has a rounded approximate Nigeria position, never an exact dispatch location',()=>{
  for(const sample of samplePoints){
    const [lng,lat]=sampleAnchor(sample.id);
    assert.ok(lng>=2.5&&lng<=15&&lat>=4&&lat<=14);
    assert.deepEqual(sampleAnchor(sample.id),[lng,lat]);assert.equal(sample.source,'sample');
  }
  const changed=sampleAnchor('abj-wuse');changed[0]=99;
  assert.notEqual(sampleAnchor('abj-wuse')[0],99);
  assert.equal(sampleAnchor('unknown'),null);
});
test('provider scene preserves pickup/dropoff, result order and disabled opposite endpoint',()=>{
  const points=['abj-wuse','abj-garki','lag-ikeja'].map(getSamplePoint);
  const route=mapScene(points,{pickupId:'abj-wuse',dropoffId:'lag-ikeja'});
  assert.deepEqual(route.map(p=>p.number),['A','2','B']);
  assert.equal(route[0].tone,'selected');assert.equal(route[2].tone,'delivery');
  const picker=mapScene(points,{activeId:'abj-garki',disabledId:'abj-wuse'});
  assert.deepEqual(picker.map(p=>p.number),['1','2','3']);
  assert.equal(picker[0].disabled,true);assert.equal(picker[1].tone,'selected');
  assert.deepEqual(mapScene([{id:'invalid',label:'No anchor'}]),[]);
});
test('renderer contract mounts, updates markers, fits bounds, handles pin selection and disposes',()=>{
  const original=documentOrUndefined();
  const events={},created=[],calls=[];
  globalThis.document={createElement(tag){const e={tag,attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this.events[k]=fn;}};created.push(e);return e;}};
  class FakeMap{
    constructor(options){calls.push(['map',options]);}
    on(event,fn){events[event]=fn;}
    resize(){calls.push(['resize']);}
    fitBounds(bounds,opts){calls.push(['fit',bounds,opts]);}
    jumpTo(opts){calls.push(['jump',opts]);}
    remove(){calls.push(['remove-map']);}
  }
  class FakeMarker{
    constructor({element}){this.element=element;}
    setLngLat(coords){calls.push(['marker',coords]);return this;}
    addTo(){return this;}
    remove(){calls.push(['remove-marker']);}
  }
  function documentOrUndefined(){return globalThis.document;}
  try{
    let selected=null,ready=0,failures=0;
    const renderer=createMapLibreRenderer({Map:FakeMap,Marker:FakeMarker},{},{
      onReady(){ready++;},onFailure(){failures++;},choosePoint:id=>selected=id
    });
    const scene=mapScene([getSamplePoint('abj-wuse'),getSamplePoint('abj-garki')],{disabledId:'abj-wuse'});
    renderer.update(scene);assert.equal(created.length,0);
    events.load();assert.equal(ready,1);assert.equal(failures,0);assert.equal(created.length,2);
    assert.equal(created[0].disabled,true);assert.equal(created[1].tag,'button');
    created[0].events.click({stopPropagation(){}});assert.equal(selected,null);
    created[1].events.click({stopPropagation(){}});assert.equal(selected,'abj-garki');
    assert.ok(calls.some(c=>c[0]==='fit'));
    renderer.update(mapScene([getSamplePoint('lag-ikeja')]));
    assert.ok(calls.some(c=>c[0]==='jump'&&c[1].zoom===12.5));
    renderer.dispose();renderer.dispose();
    assert.equal(calls.filter(c=>c[0]==='remove-map').length,1);
    events.error();assert.equal(failures,0);
  }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});
