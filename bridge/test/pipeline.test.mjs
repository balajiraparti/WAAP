import { learning } from '../src/learning.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, createPipeline } from '../src/pipeline.mjs';

function incoming(body, id, own = false) {
  return {
    key: { remoteJid: '1000000004@g.us', participant: '12025550103@s.whatsapp.net', id, fromMe: own },
    messageTimestamp: 1797595200, pushName: 'Test sender', message: { conversation: body },
  };
}

function fixture(decide,memory) {
  const sends = [], rows = [];
  const socket = {
    user: { id: '12025550104:7@s.whatsapp.net' },
    async sendMessage(to, payload) {
      sends.push({to, ...payload});
      return {key:{id:'simulated'}};
    },
  };
  const pipe = createPipeline(decide, row => rows.push(row), () => true,memory);
  pipe.update([{id:'1000000004@g.us', name:'Pilot group', archived:true}]);
  return { socket, pipe, rows, sends };
}

test('only one self-send for a match across history, duplicates and echoes', async () => {
  const {socket,pipe,rows,sends} = fixture(async e => {
    assert.equal(e.isArchived,true);
    return { alert:'(Pingmark) [NORMAL] Test', category:'Keyword', severity:'normal' };
  });
  const item = incoming('Deadline','1');
  await pipe.accept({type:'append',messages:[item]},socket);
  assert.equal(sends.length,0);
  await pipe.accept({type:'notify',messages:[item,item,incoming('Deadline','2',true),incoming('(Pingmark) echo','3'),incoming('(WAAA) echo','4')]},socket);
  assert.deepEqual(sends,[{to:'12025550104@s.whatsapp.net',text:'(Pingmark) [NORMAL · Keyword] 🔑 Deadline',linkPreview:null}]);
  assert.equal(rows[0].status,'Submitted to self');
});

test('each alert category has a single icon and preserves the original text',async()=>{
  const cases={Urgent:'🚨',Deadline:'⏳',Meeting:'📅',Interview:'💼',Cancellation:'❌',VIP:'⭐',Promotion:'🏷️',Routine:'💬',Other:'🔔'};
  const {pipe,socket,sends}=fixture(async event=>({category:event.messageId,severity:'critical',alert:'masked'}));
  for(const [category,icon] of Object.entries(cases)){
    await pipe.accept({type:'notify',messages:[incoming('hello 🌍',category)]},socket);
    assert.equal(sends.at(-1).text,'(Pingmark) [CRITICAL · '+category+'] '+icon+' hello 🌍');
  }
});

test('workflow failure never sends or blocks the next result', async () => {
  const {socket,pipe,rows,sends} = fixture(async e => {
    if (e.messageId === '1') throw Error('offline');
    return { alert:null, severity:'none' };
  });
  await pipe.accept({type:'notify',messages:[incoming('hi','1'),incoming('hi','2')]},socket);
  assert.deepEqual(rows.map(r=>r.status),['Workflow failed','No alert']);
  assert.equal(sends.length,0);
});

test('local n8n integration with simulated phone', {skip:process.env.WAAP_INTEGRATION !== '1'}, async () => {
  const {secret} = JSON.parse(readFileSync(new URL('../../.local/portal-auth.json',import.meta.url)));
  const {socket,pipe,rows,sends} = fixture(e=>classify(secret,e,{mask:async text=>text.replace('Ravi Kumar','***').replace('ravi@example.org','***')}));
  const messages = ['Submit your application by the deadline tomorrow','Your interview starts in five minutes. Join now!','no deadline','hello','Please send the signed consent form to Ravi Kumar at ravi@example.org by tomorrow.'].map((text,i)=>incoming(text,String(i)));
  await pipe.accept({type:'notify',messages},socket);
  assert.ok(rows.every((r,i)=>r.classifier===(i===1||i===2?'Privacy gate':'FreeModel')));
  assert.deepEqual(rows.map(r=>r.severity),['normal','critical','none','none','normal']);
  assert.equal(sends.length,3);
  assert.ok(sends.every(m=>m.text.startsWith('(Pingmark) [')));
  assert.ok(rows.filter(r=>r.alert).every(r=>r.alert.startsWith('(Pingmark) [')));
  assert.match(sends.at(-1).text,/Ravi Kumar at ravi@example.org/);
  assert.doesNotMatch(JSON.stringify(rows),/Ravi|example.org/i);
  assert.ok(sends.every(m=>m.to==='12025550104@s.whatsapp.net'));
});

test('three distinct owner quotes propose group priority, approval persists until undo',async()=>{
  const memory=learning(':memory:','test','owner');
  const flags=[];
  const {pipe,socket,rows}=fixture(async e=>{flags.push(e.priority);return {alert:null}},memory);
  const push=(...messages)=>pipe.accept({type:'notify',messages},socket);
  const reply=id=>({...incoming('',id+'reply',true),message:{extendedTextMessage:{text:'ok',contextInfo:{stanzaId:id}}}});
  await push(incoming('hello','1'),incoming('hello','2'),incoming('hello','3'));
  await push(reply('1'));
  assert.equal(memory.list()[0]?.replies,1);
  await push(reply('2'),{...reply('2'),key:{...reply('2').key,id:'another-reply'}});
  const [progress]=memory.list();
  assert.equal(progress.replies,2);
  assert.equal(progress.state,'collecting');
  assert.equal(memory.change(progress.ref,'active'),false);
  await push(reply('3'));
  const [{ref,state,replies}]=memory.list();
  assert.equal(replies,3);
  assert.equal(memory.active(ref),false);
  assert.equal(state,'pending');
  assert.ok(rows[0].sender.includes(ref.slice(0,8)));
  assert.ok(memory.change(ref,'active'));
  await push(incoming('hello','4'));
  assert.equal(flags.at(-1),true);
  assert.ok(memory.change(ref,'dismissed'));
  await push(incoming('hello','5'));
  assert.equal(flags.at(-1),false);
  memory.close();
});

test('insights count only timely quoted replies to eligible group texts',async t=>{
  const memory=learning(':memory:','test','owner');
  t.after(()=>memory.close());
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const {pipe,socket}=fixture(async()=>({alert:null}),memory);
  const push=(...messages)=>pipe.accept({type:'notify',messages},socket);
  const reply=id=>({...incoming('',id+'reply',true),message:{extendedTextMessage:{text:'ok',contextInfo:{stanzaId:id}}}});
  await push(incoming('OTP 123456','blocked'),reply('blocked'),incoming('hello','late'));
  now+=600001;
  await push(reply('late'));
  const id='1000000004@g.us';
  pipe.update([{id,archived:false}]);
  await push(incoming('hello','unmuted'),reply('unmuted'));
  pipe.update([{id,muteEndTime:-1}]);
  await push(incoming('hello','timely'),incoming('ok','unquoted',true));
  assert.deepEqual(memory.list(),[]);
  now+=600000;
  await push(reply('timely'));
  assert.equal(memory.list()[0].replies,1);
});

test('learned priority follows linked sender identifiers through the pipeline',async()=>{
  const memory=learning(':memory:','test','owner');
  const group='1000000004@g.us', phone='12025550103@s.whatsapp.net', lid='12345@lid';
  const ref=memory.ref(group,lid);
  for(const id of ['1','2','3']) memory.observe(ref,id);
  memory.change(ref,'active','critical');
  const flags=[];
  const {pipe,socket}=fixture(async event=>{flags.push([event.priority,event.contactLevel]);return {alert:null}},memory);
  const first=incoming('hello','alias1');
  first.key.participantAlt=lid;
  const second=incoming('hello','alias2');
  second.key.participant=lid;
  second.key.participantAlt=phone;
  await pipe.accept({type:'notify',messages:[first,second]},socket);
  assert.deepEqual(flags,[[true,'critical'],[true,'critical']]);
  memory.close();
});

test('only read revokes and external deletion of own group posts notify once',async()=>{
  const {pipe,socket,sends}=fixture(async()=>({alert:null}));
  const a=incoming('private','a'), b=incoming('private','b'), c=incoming('private','c',true);
  const direct=incoming('private','d');
  direct.key.remoteJid='12025550103@s.whatsapp.net';
  const revoke=item=>({key:{...item.key,fromMe:false},update:{message:null,messageStubType:1}});
  await pipe.accept({type:'notify',messages:[a,b,c,direct]},socket);
  await pipe.revisions([revoke(a)],socket);
  assert.equal(sends.length,0);
  pipe.chatChanges([{id:b.key.remoteJid,unreadCount:0}]);
  await pipe.revisions([{key:direct.key,update:{status:4}},revoke(direct),revoke(b),revoke(b),revoke(c)],socket);
  assert.equal(sends.length,3);
  assert.ok(sends.every(s=>s.text.startsWith('(Pingmark)')&&!s.text.includes('private')));
  assert.match(sends[0].text,/🗑️ A message/);
  assert.match(sends[2].text,/🛡️ A group admin/);
});

test('restoration is per event, self-only and never uses model text or blocked content',async()=>{
  const {pipe,socket,sends,rows}=fixture(async()=>({
    alert:'(Pingmark) [NORMAL] ***',category:'Action',severity:'normal'
  }));
  const messages=['Please send a form to Ravi Kumar','Please reply to Mira at mira@example.org','OTP 123456'];
  await pipe.accept({type:'notify',messages:messages.map((s,i)=>incoming(s,String(i)))},socket);
  assert.deepEqual(sends.map(s=>s.text),messages.slice(0,2).map(s=>'(Pingmark) [NORMAL · Action] 📋 '+s));
  assert.ok(sends.every(s=>s.to==='12025550104@s.whatsapp.net'));
  assert.doesNotMatch(JSON.stringify(rows),/Ravi|Mira|example|123456/i);
});
