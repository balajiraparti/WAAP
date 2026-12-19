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
    return { alert:'(WAAA) [NORMAL] Test', severity:'normal' };
  });
  const item = incoming('Deadline','1');
  await pipe.accept({type:'append',messages:[item]},socket);
  assert.equal(sends.length,0);
  await pipe.accept({type:'notify',messages:[item,item,incoming('Deadline','2',true),incoming('(WAAA) echo','3')]},socket);
  assert.deepEqual(sends,[{to:'12025550104@s.whatsapp.net',text:'(WAAA) [NORMAL] Test'}]);
  assert.equal(rows[0].status,'Submitted to self');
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
  const {socket,pipe,rows,sends} = fixture(e=>classify(secret,e));
  const messages = ['Submit your application by the deadline tomorrow','Your interview starts in five minutes. Join now!','no deadline','hello'].map((text,i)=>incoming(text,String(i)));
  await pipe.accept({type:'notify',messages},socket);
  assert.ok(rows.every((r,i)=>r.classifier===(i===1?'Privacy gate':'FreeModel')));
  assert.deepEqual(rows.map(r=>r.severity),['normal','critical','none','none']);
  assert.equal(sends.length,2);
  assert.ok(sends.every(m=>m.to==='12025550104@s.whatsapp.net'));
});

test('three distinct owner quotes propose group priority, approval persists until undo',async()=>{
  const memory=learning(':memory:','test','owner');
  const flags=[];
  const {pipe,socket,rows}=fixture(async e=>{flags.push(e.priority);return {alert:null}},memory);
  const push=(...messages)=>pipe.accept({type:'notify',messages},socket);
  const reply=id=>({...incoming('',id+'reply',true),message:{extendedTextMessage:{text:'ok',contextInfo:{stanzaId:id}}}});
  await push(incoming('hello','1'),incoming('hello','2'),incoming('hello','3'));
  await push(reply('1'),reply('2'),reply('2'));
  assert.equal(memory.list().length,0);
  await push(reply('3'));
  const [{ref,state}]=memory.list();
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
  assert.ok(sends.every(s=>s.text.startsWith('(WAAA)')&&!s.text.includes('private')));
  assert.match(sends[2].text,/admin/);
});
