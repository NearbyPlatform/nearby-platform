import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRecipient} from '../apps/web/logistics-contract.js';
const input={name:'  Test Receiver  ',phone:'0800 000 0000',address:'Fictional test depot',instructions:'  At reception  '};
test('recipient contact normalizes local and international numbers, whitelists fields and trims text',()=>{
 assert.deepEqual(validateRecipient({...input,alternatePhone:'+44 7700 900000',privateNote:'ignored'}),{name:'Test Receiver',phone:'+2348000000000',alternatePhone:'+447700900000',address:'Fictional test depot',instructions:'At reception'});
});
test('recipient contact fails closed for missing fields, control characters and malformed numbers',()=>{
 for(const value of [undefined,{}, {...input,phone:'1234'}, {...input,phone:'+000000000'}, {...input,address:' '}, {...input,name:'A'}, {...input,instructions:'x'.repeat(201)}, {...input,name:'Line\nBreak'}, {...input,alternatePhone:'not a phone'}])assert.throws(()=>validateRecipient(value),{code:'invalid_recipient'});
});
