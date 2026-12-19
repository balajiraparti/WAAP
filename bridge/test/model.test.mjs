import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { nodes } = JSON.parse(readFileSync(new URL('../../n8n/workflows/portal.json', import.meta.url)));
const params = name => nodes.find(n => n.name === name).parameters;
const decide = new Function('$','$input',params('Validate decision and format self alert').jsCode);
const event = { messageId:'abc', body:'Your call starts in ten minutes',modelText:'Your call with *** starts in ten minutes', chatName:'PRIVATE_GROUP', senderName:'PRIVATE_NAME' };
function run(content, local = {category:'Routine',severity:'none'}) {
  const $ = name => ({first:()=>({json:name==='Prepare local fallback'?local:{body:event}})});
  return decide($,{first:()=>({json:{choices:[{message:{content}}]}})})[0].json;
}

test('FreeModel request forwards only text from the event', () => {
  const expr = params('Classify with FreeModel').jsonBody;
  const isolated = new Function('$',params('Isolate masked text').jsCode)(()=>({first:()=>({json:{body:event}})}))[0].json;
  assert.deepEqual(isolated,{text:event.modelText});
  const payload = JSON.parse(new Function('$json','return '+expr.slice(3,-2).trim())(isolated));
  assert.equal(payload.model,'gpt-6-luna');
  assert.ok(!('thinking' in payload));
  assert.deepEqual(payload.messages[1],{role:'user',content:event.modelText});
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_/);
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
