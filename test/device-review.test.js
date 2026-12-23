import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeviceReview,reviewSummary,REVIEW_CHECKS,REVIEW_VERSION} from '../apps/web/device-review.js';
test('device review begins untested and cannot claim approval',()=>{
  const r=createDeviceReview();const n=REVIEW_CHECKS.length;
  assert.deepEqual(reviewSummary(r.snapshot().results),{pass:0,issue:0,untested:n,checked:0,total:n});
  assert.throws(()=>r.result('welcome','pass'));assert.throws(()=>r.select('unknown'));
  assert.match(r.report(),/Not selected/);assert.match(r.report(),/not automated certification or production approval/);
});
test('device review keeps independent drafts and reports exact user decisions',()=>{
  const r=createDeviceReview();r.select('iphone');r.result('welcome','pass');r.result('layout','issue');r.notes('Keyboard overlaps a control.');
  const report=r.report();assert.match(report,new RegExp(REVIEW_VERSION.replace('.','\\.')));assert.match(report,/iPhone · Safari/);assert.match(report,/Checked: 2\/9 \| Pass: 1 \| Issue: 1/);assert.match(report,/Keyboard overlaps a control/);
  r.select('android');assert.equal(reviewSummary(r.snapshot().results).checked,0);r.result('delivery','pass');r.select('iphone');
  assert.equal(r.report(),report);r.result('layout','untested');assert.equal(reviewSummary(r.snapshot().results).checked,1);
  const state=r.snapshot();state.results.welcome='issue';assert.equal(r.snapshot().results.welcome,'pass');
});
test('review state rejects invalid fields and caps draft notes',()=>{
  const r=createDeviceReview();r.select('other');assert.throws(()=>r.result('imaginary','pass'));assert.throws(()=>r.result('welcome','approved'));
  r.notes('a'.repeat(1100));assert.equal(r.snapshot().notes.length,1000);
  assert.equal(reviewSummary({welcome:'invalid'}).untested,REVIEW_CHECKS.length);
});
