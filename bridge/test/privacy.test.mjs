import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {protect} from '../src/privacy.mjs';
const {nodes}=JSON.parse(readFileSync(new URL('../../n8n/workflows/portal.json',import.meta.url)));
const code=name=>nodes.find(n=>n.name===name).parameters.jsCode;
function simulate(body,extra={},rules=[]) {
  const e={eventType:'message',isFromMe:false,messageId:'sample',body,...extra};
  const gate=new Function('$input',code('Privacy gate'))({first:()=>({json:{body:e}})})[0].json;
  const $=name=>({all:()=>name==='Load Active Rules'?rules.map(json=>({json})):[],first:()=>({json:name==='Privacy gate'?gate:name==='Receive WAAA Ingest Webhook'?{body:e}:local})});
  const local=new Function('$',code('Prepare local fallback'))($)[0].json;
  const result=new Function('$','$input',code('Validate decision and format self alert'))($,{})[0].json;
  return {...result,skip:local.skip};
}
test('guard is identical at both boundaries and isolated from raw webhook',()=>{
  assert.ok(code('Privacy gate').replaceAll('\r','').startsWith(protect.toString().replaceAll('\r','')));
  for(const n of nodes.slice(5))assert.doesNotMatch(JSON.stringify(n.parameters),/Receive WAAA/);
});
test('secrets block even VIP, imminent events stay local, safe events use model',()=>{
  for(const s of ['OTP 1234','password: meeting','９８７６５４','token abc','x'.repeat(4100)]){
    const r=simulate(s,{priority:true,isMuted:true,isGroup:true});
    assert.ok(r.skip && !r.alert && r.category==='Blocked');
  }
  const r=simulate('Meeting in 30 mins with Ravi at ravi@example.org');
  assert.ok(r.skip && r.severity==='critical');
  assert.doesNotMatch(r.alert,/ravi|example|30/i);
  assert.equal(simulate('hello',{masked:'hello'}).skip,false);
  assert.equal(simulate('Meeting cancelled in 60 minutes').severity,'critical');
  assert.equal(simulate('meeting in 61 minutes').severity,'normal');
  assert.equal(simulate('hello',{priority:true,isArchived:true,isGroup:true}).category,'VIP');
});
test('masked content routes to model, missing masking and residual identifiers stay local',()=>{
  const raw='Please send the file to Ravi at ravi@example.org';
  assert.equal(simulate(raw).category,'Action');
  assert.equal(simulate(raw,{masked:'Please send the file to *** at ***'}).skip,false);
  for(const masked of [null,raw,'contact 1234567890','***','https://example.org']) {
    assert.equal(simulate(raw,{masked}).skip,true);
  }
});
test('keywords use original locally in personal, muted, normal and archived group chats',()=>{
  for(const flags of [{},{isGroup:true},{isGroup:true,isMuted:true},{isGroup:true,isArchived:true}]){
    for(const keyword of ['deadline','meeting','interview']){
      const r=simulate('Ravi: '+keyword+' tomorrow',flags);
      assert.equal(r.category,'Keyword');
      assert.doesNotMatch(r.alert,/Ravi/i);
    }
    assert.equal(simulate('no meeting',flags).alert,null);
    assert.equal(simulate('meetingpoint',flags).alert,null);
  }
});
test('custom keyword still matches when the detector masks that exact phrase',()=>{
  const rules=[{enabled:true,ruleKey:'custom',ruleType:'keyword',pattern:'project orchid',priority:'critical',chatScope:'all'}];
  const r=simulate('Project Orchid update',{masked:'*** update'},rules);
  assert.equal(r.category,'Keyword');
  assert.equal(r.severity,'critical');
  assert.doesNotMatch(r.alert,/orchid/i);
});

test('portal rules override matching defaults and preserve privacy blocks',()=>{
  const rule={pattern:'deadline',priority:'critical',chatScope:'group',enabled:true};
  const opts={keywords:[rule],isGroup:true};
  assert.equal(simulate('Deadline tomorrow',opts).severity,'critical');
  assert.equal(simulate('Deadline tomorrow',{...opts,isGroup:false}).severity,'none');
  rule.enabled=false;
  assert.equal(simulate('Deadline tomorrow',opts).severity,'none');
  assert.equal(simulate('hello',{contactLevel:'critical'}).severity,'critical');
  assert.equal(simulate('OTP 123456',{contactLevel:'critical'}).alert,null);
});
