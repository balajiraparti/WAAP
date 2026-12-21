import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { nodes } = JSON.parse(readFileSync(new URL('../../n8n/workflows/portal.json', import.meta.url)));
const params = name => nodes.find(n => n.name === name).parameters;
const decide = new Function('$','$input',params('Validate decision and format self alert').jsCode);
const event = { messageId:'abc', body:'Your call starts in ten minutes',modelText:'Your call with *** starts in ten minutes', chatName:'PRIVATE_GROUP', senderName:'PRIVATE_NAME' };
function run(content, local = {category:'Routine',severity:'none'}, secondary={}) {
  const raw=typeof content==='object'?content:{statusCode:200,body:{choices:[{message:{content}}]}};
  const primary=new Function('$input',params('Check FreeModel').jsCode)({first:()=>({json:raw})})[0].json;
  const $ = name => ({first:()=>({json:name==='Prepare local fallback'?local:name==='Check FreeModel'?primary:{body:event}})});
  return decide($,{first:()=>({json:primary.retry?secondary:primary})})[0].json;
}

test('FreeModel request forwards only text from the event', () => {
  const expr = params('Classify with FreeModel').jsonBody;
  const isolated = new Function('$',params('Isolate masked text').jsCode)(()=>({first:()=>({json:{body:event}})}))[0].json;
  assert.deepEqual(isolated,{text:event.modelText});
  const payload = JSON.parse(new Function('$json','return '+expr.slice(3,-2).trim())(isolated));
  assert.equal(payload.model,'gpt-6.2-astra');
  assert.ok(!('thinking' in payload));
  assert.deepEqual(payload.messages[1],{role:'user',content:event.modelText});
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_/);
});
test('NVIDIA sees only isolated text and validated Nemotron decisions preserve priority floors',()=>{
  const expr=params('NVIDIA Nemotron').jsonBody;
  const payload=JSON.parse(new Function('$','return '+expr.slice(3,-2).trim())(name=>{
    assert.equal(name,'Isolate masked text');
    return {first:()=>({json:{text:event.modelText}})};
  }));
  assert.equal(payload.model,'nvidia/nemotron-3.5-super-vl-120b-a12b');
  assert.deepEqual(payload.messages[1],{role:'user',content:event.modelText});
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_|Your call starts/);
  const outage={statusCode:503,body:{error:'PRIVATE_ERROR'}};
  const response=(severity,category)=>({statusCode:200,body:{choices:[{message:{content:JSON.stringify({severity,category,alert:'fake'})}}]}});
  const action=run(outage,undefined,response('normal','Deadline'));
  assert.equal(action.classifier,'NVIDIA');
  assert.equal(action.severity,'normal');
  assert.equal(action.category,'Deadline');
  assert.doesNotMatch(action.alert,/fake/);
  assert.doesNotMatch(JSON.stringify(action),/PRIVATE_ERROR/);
  assert.equal(run('bad',undefined,response('critical','Urgent')).severity,'critical');
  assert.equal(run(outage,{category:'VIP',severity:'critical'},response('none','Routine')).severity,'critical');
  assert.equal(run(outage,undefined,response('critical','Injected')).classifier,'Local fallback');
  assert.equal(run(outage,undefined,{statusCode:503}).classifier,'Local fallback');
  assert.equal(run(outage,{skip:true,category:'Blocked',severity:'none'},response('critical','Urgent')).alert,null);
});
test('semantic decision overrides keyword baseline, never uses generated text or routing', () => {
  const result=run('{"severity":"critical","category":"Meeting","alert":"fake","to":"other"}');
  assert.equal(result.classifier,'FreeModel');
  assert.equal(result.severity,'critical');
  assert.ok(result.alert.endsWith(event.body));
  assert.equal(result.to,undefined);
  assert.equal(run('{"severity":"none","category":"Promotion"}',{category:'Keyword',severity:'critical'}).severity,'critical');
});
test('VIP floor and invalid provider response preserve local priority', () => {
  const vip={category:'VIP',severity:'critical'};
  assert.equal(run('{"severity":"none","category":"Routine"}',vip).severity,'critical');
  for (const content of [undefined,'bad','{"severity":"critical","category":"Injected"}']) {
    const result=run(content,vip);
    assert.equal(result.classifier,'Local fallback');
    assert.equal(result.severity,'critical');
  }
});
