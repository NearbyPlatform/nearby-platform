import test from 'node:test';
import assert from 'node:assert/strict';
import {roleDefinition,createRoleWorkspaceStore} from '../apps/web/role-workspaces.js';
import {roles} from '../apps/web/preview-data.js';

for(const [role] of roles.filter(([id])=>id!=='customer')){
  test('sample '+role+' workspace has isolated records and ordered transitions',()=>{
    const definition=roleDefinition(role),store=createRoleWorkspaceStore(role);
    assert.ok(definition);assert.ok(definition.title.includes('workspace'));
    const list=store.list(role);assert.ok(list.length>=3);
    assert.equal(new Set(list.map(r=>r.id)).size,list.length);
    assert.ok(list.some(r=>r.category==='complete'));
    const initial=list.find(r=>r.category==='new');
    assert.ok(initial);
    assert.equal(store.get(role,initial.id).stage,0);
    assert.throws(()=>store.advance(role,initial.id,2),/changed/);
    const otherRole=role==='rider'?'merchant':'rider';
    assert.throws(()=>store.list(otherRole),/appropriate/);
    assert.throws(()=>store.advance(otherRole,initial.id,0),/appropriate/);
    assert.throws(()=>store.advance(role,'unknown',0),/not found/);
    const snapshot=store.get(role,initial.id);snapshot.title='mutated';assert.notEqual(store.get(role,initial.id).title,'mutated');
    let current=initial;
    while(!current.complete){
      const next=store.advance(role,current.id,current.stage);
      assert.equal(next.stage,current.stage+1);
      assert.equal(next.status,definition.flow[next.stage].label);
      current=next;
    }
    assert.equal(current.nextAction,null);assert.equal(current.category,'complete');
    assert.throws(()=>store.advance(role,current.id,current.stage),/already complete/);
    assert.equal(createRoleWorkspaceStore(role).get(role,current.id).stage,0,'New role session resets fixture');
  });
}
test('customer cannot access role-operation previews',()=>{
  assert.equal(roleDefinition('customer'),null);
  assert.throws(()=>createRoleWorkspaceStore('customer').list('customer'),/appropriate/);
});
