import test from 'node:test';
import assert from 'node:assert/strict';
import {servicePlans,dashboardAreas} from '../apps/web/ecosystem-plan.js';
import {roles,modules} from '../apps/web/preview-data.js';
import {MODULES,DEMO_ROLES} from '../packages/core/modules.js';

test('all twelve roadmap services have unique detailed concepts and matching lifecycle states',()=>{
  assert.deepEqual(Object.keys(servicePlans).sort(),modules.map(m=>m.id).sort());
  assert.deepEqual(modules.map(({id,status})=>[id,status]),MODULES.map(({id,status})=>[id,status]));
  assert.equal(modules.filter(m=>m.status==='internal_preview').length,1);
  assert.equal(modules.filter(m=>m.status==='coming_soon').length,11);
  for(const [id,plan] of Object.entries(servicePlans)){
    assert.ok(plan.summary.length>30,id);assert.ok(plan.gate.length>40,id);
    assert.ok(plan.stage>=3&&plan.stage<=7,id);
    assert.ok(plan.capabilities.length>=5,id);
    assert.ok(plan.journey.length>=4,id);
    assert.ok(plan.participants.length>=2,id);
    assert.ok(plan.participants.every(r=>Object.hasOwn(DEMO_ROLES,r)),id);
  }
});
test('all eight roadmap roles have distinct capability areas linked to a valid service and role',()=>{
  assert.deepEqual(Object.keys(dashboardAreas).sort(),roles.map(([id])=>id).sort());
  const covered=new Set();
  for(const [role,areas] of Object.entries(dashboardAreas)){
    assert.ok(areas.length>=5,role);
    assert.equal(new Set(areas.map(a=>a.id)).size,areas.length,role);
    assert.equal(areas.filter(a=>a.previewView).length,role==='customer'?0:1,role);
    for(const a of areas){
      const s=servicePlans[a.serviceId];
      assert.ok(s,role+' '+a.id);covered.add(a.serviceId);
      assert.ok(s.participants.includes(role),role+' not in '+a.serviceId+' participant list');
      assert.ok(a.title&&a.summary&&a.tasks.length===3,a.id);
      assert.ok(['','role-queue'].includes(a.previewView),a.id);
    }
  }
  assert.deepEqual([...covered].sort(),Object.keys(servicePlans).sort());
});
