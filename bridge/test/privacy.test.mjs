import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {protect} from '../src/privacy.mjs';
const {nodes}=JSON.parse(readFileSync(new URL('../../n8n/workflows/portal.json',import.meta.url)));
const code=name=>nodes.find(n=>n.name===name).parameters.jsCode;
function simulate(body,extra={}) {
  const e={eventType:'message',isFromMe:false,messageId:'sample',body,...extra};
  const gate=new Function('$input',code('Privacy gate'))({first:()=>({json:{body:e}})})[0].json;
  const $=name=>({all:()=>[],first:()=>({json:name==='Privacy gate'?gate:name==='Receive WAAA Ingest Webhook'?{body:e}:local})});
  const local=new Function('$',code('Prepare local fallback'))($)[0].json;
  const result=new Function('$','$input',code('Validate decision and format self alert'))($,{})[0].json;
  return {...result,skip:local.skip};
}
test('guard is identical at both boundaries and isolated from raw webhook',()=>{
  assert.ok(code('Privacy gate').replaceAll('\r','').startsWith(protect.toString().replaceAll('\r','')));
  for(const n of nodes.slice(5))assert.doesNotMatch(JSON.stringify(n.parameters),/Receive WAAA/);
});
test('secrets block even VIP, masked events stay local, safe events use model',()=>{
  for(const s of ['OTP 1234','password: meeting','９８７６５４３２１０','token abc','x'.repeat(4100)]){
    const r=simulate(s,{priority:true,isMuted:true,isGroup:true});
    assert.ok(r.skip && !r.alert && r.category==='Blocked');
  }
  const r=simulate('Meeting in 30 mins with Ravi at ravi@example.org');
  assert.ok(r.skip && r.severity==='critical');
  assert.doesNotMatch(r.alert,/ravi|example|30/i);
  assert.equal(simulate('hello').skip,false);
  assert.equal(simulate('Meeting cancelled in 60 minutes').severity,'critical');
  assert.equal(simulate('meeting in 61 minutes').severity,'normal');
  assert.equal(simulate('hello',{priority:true,isArchived:true,isGroup:true}).category,'VIP');
});
