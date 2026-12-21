import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {openRules} from '../src/rules.mjs';
import {learning} from '../src/learning.mjs';

const add={action:'add',kind:'keyword',value:'Lab check',priority:'critical',chatScope:'personal'};
const event={source:'baileys_bridge',senderId:'10010@lid',senderAlt:'12025550198@s.whatsapp.net',isGroup:true};
function database(t){
  const dir=mkdtempSync(join(tmpdir(),'waap-rules-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return join(dir,'rules.sqlite');
}

test('manual rules persist, reject duplicates and invalid values, update and pause defaults', t=>{
  const path=database(t);
  const store=openRules(path,'key');
  store.change(add);
  assert.throws(()=>store.change({...add,value:' LAB CHECK '}));
  for(const invalid of [{priority:'urgent'},{chatScope:'invalid'},{value:' '},{value:'a'.repeat(65)},{kind:'contact',value:'abc'}]){
    assert.throws(()=>store.change({...add,...invalid}));
  }
  store.change({...add,action:'update',id:'meeting',enabled:false});
  store.close();
  const saved=openRules(path,'key');
  try{
    const {keywords}=saved.apply({source:'simulator'});
    assert.equal(keywords.find(k=>k.pattern==='meeting').enabled,false);
    assert.equal(keywords.find(k=>k.pattern==='Lab check').priority,'critical');
    const rule=saved.list().find(r=>r.label==='Lab check');
    saved.change({...rule,action:'update',value:'Lab review'});
    assert.equal(saved.list().find(r=>r.id===rule.id).label,'Lab review');
    assert.throws(()=>saved.change({...rule,action:'update',value:'deadline'}));
    saved.change({action:'remove',id:rule.id});
    assert.equal(saved.list().length,4);
  }finally{saved.close()}
});

test('recent senders, phone aliases and contact scopes use local identifiers',()=>{
  const store=openRules(':memory:','key');
  try{
    store.apply(event);
    const [[value,label]]=store.recent();
    assert.ok(label.includes(store.code(event)));
    assert.doesNotMatch(JSON.stringify(store.recent()),/12025550198|10010@lid/);
    store.change({...add,kind:'contact',value,chatScope:'muted_or_archived'});
    assert.equal(store.apply(event).contactLevel,undefined);
    assert.equal(store.apply({...event,isArchived:true}).contactLevel,'critical');
    assert.throws(()=>store.change({...add,kind:'contact',value:'+1 202 555 0198'}));
    const contact=store.list().find(r=>r.kind==='contact');
    store.change({...contact,action:'update',chatScope:'personal',priority:'normal'});
    assert.equal(store.apply({...event,isGroup:false}).contactLevel,'normal');
    assert.equal(store.apply({...event,isGroup:false,contactLevel:'critical'}).contactLevel,'critical');
    store.clear();
    assert.deepEqual(store.recent(),[]);
  }finally{store.close()}
});

test('partial insights persist per sender and group, exclude evidence and can be forgotten before approval',t=>{
  const path=database(t);
  const first=learning(path,'key','owner');
  const ref=first.ref('group','sender');
  first.observe(ref,'one');
  first.observe(ref,'one');
  first.close();
  const a=learning(path,'key','owner'), b=learning(path,'key','other');
  try {
    assert.deepEqual(b.list(),[]);
    assert.deepEqual(a.list().map(row=>({...row})),[{ref,state:'collecting',priority:'normal',replies:1}]);
    const second=a.ref('other group','sender');
    const third=a.ref('group','other sender');
    a.observe(second,'two');
    a.observe(third,'three');
    a.observe(ref,'four');
    assert.deepEqual(a.list().map(row=>row.replies).sort(),[1,1,2]);
    assert.equal(a.change(ref,'dismissed'),false);
    assert.equal(b.change(ref,'forget'),false);
    assert.ok(a.change(ref,'forget'));
    assert.equal(a.list().length,2);
    a.observe(ref,'five');
    assert.equal(a.list().find(row=>row.ref===ref).replies,1);
  } finally { a.close(); b.close(); }
});

test('learned preference migration, priority changes, restoration, account separation and forgetting',t=>{
  const path=database(t);
  const old=new DatabaseSync(path);
  old.exec('CREATE TABLE contacts(account TEXT, ref TEXT, evidence TEXT, state TEXT, PRIMARY KEY(account,ref))');
  old.close();
  const a=learning(path,'key','owner'),b=learning(path,'key','other');
  try{
    const ref=a.ref('group','sender');
    for(const id of ['one','two','three']) a.observe(ref,id);
    assert.equal(a.list()[0].priority,'normal');
    assert.equal(b.change(ref,'active'),false);
    assert.ok(a.change(ref,'active','critical'));
    assert.equal(a.level(ref),'critical');
    assert.ok(a.change(ref,'dismissed','critical'));
    assert.equal(a.active(ref),false);
    assert.ok(a.change(ref,'active','normal'));
    assert.equal(a.level(ref),'normal');
    assert.ok(a.change(ref,'forget'));
    assert.deepEqual(a.list(),[]);
  }finally{a.close();b.close()}
});

test('learned sender aliases preserve existing preferences across identifier order and restarts', t=>{
  const path=database(t);
  let memory=learning(path,'key','owner');
  const old=memory.ref('group','lid');
  for(const id of ['one','two','three']) memory.observe(old,id);
  memory.change(old,'active','critical');
  assert.equal(memory.ref('group','phone','lid'),old);
  memory.close();
  memory=learning(path,'key','owner');
  assert.equal(memory.ref('group','phone'),old);
  assert.equal(memory.ref('group','lid','phone'),old);
  assert.equal(memory.level(memory.ref('group','phone')),'critical');
  assert.notEqual(memory.ref('other group','phone','lid'),old);
  memory.change(old,'forget');
  assert.equal(memory.active(memory.ref('group','phone')),false);
  memory.close();
});
