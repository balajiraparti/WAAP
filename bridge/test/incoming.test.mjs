import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createReader } from '../src/incoming.mjs';

const chat = { chatId: '1000000004@g.us', chatName: 'Demo', isMuted: true, isArchived: false };
const key = { id: 'a', remoteJid: chat.chatId, participant: '11:2@lid',
  participantAlt: '12025550103@s.whatsapp.net', fromMe: false };
const msg = { key, message: { conversation: 'deadline tomorrow' }, messageTimestamp: 1700000000 };
const batch = (...messages) => ({ type: 'notify', messages });

test('group text passes the exported WF-1 schema expression offline', () => {
  const [event] = createReader(chat)(batch(msg));
  assert.equal(event.senderId, '11@lid');
  assert.equal(event.senderAlt, key.participantAlt);
  assert.equal(event.timestamp, '2023-11-14T22:13:20.000Z');
  assert.equal(event.isMuted, true);
  const path = new URL('../../n8n/workflows/wf-1-ingest-and-triage-whatsapp-events.json', import.meta.url);
  const { nodes } = JSON.parse(readFileSync(path, 'utf8'));
  const node = nodes.find(n => n.name === 'Validate Ingest Schema');
  const expression = node.parameters.assignments.assignments[0].value;
  const validate = new Function('$json', 'return ' + expression.slice(3, -2).trim());
  assert.equal(validate({ body: event }).valid, true);
  assert.equal(validate({ body: { ...event, senderId: '' } }).valid, false);
});

test('skip history, outgoing, unknown direction, unrelated chats and repeated IDs', () => {
  const read = createReader(chat);
  assert.deepEqual(read({ ...batch(msg), type: 'append' }), []);
  const ignored = [{ fromMe: true }, { fromMe: undefined }, { remoteJid: '22@g.us' },
    { participant: null }].map(change => ({ ...msg, key: { ...key, ...change } }));
  const second = { ...msg, key: { ...key, id: 'b' } };
  assert.deepEqual(read(batch(...ignored, msg, msg, second)).map(e => e.messageId), ['a', 'b']);
  assert.deepEqual(read(batch(msg)), []);
});

test('direct extended text uses the remote user instead of a group participant', () => {
  const read = createReader({ ...chat, chatId: key.participantAlt });
  const [event] = read(batch({ ...msg, key: { ...key, remoteJid: key.participantAlt },
    message: { extendedTextMessage: { text: 'hello' } } }));
  assert.equal(event.senderId, key.participantAlt);
  assert.equal(event.body, 'hello');
  assert.equal(event.isGroup, false);
});

test('reject invalid chat configuration, missing timestamps and non-text content', () => {
  assert.throws(() => createReader({ ...chat, isMuted: undefined }));
  assert.throws(() => createReader({ ...chat, chatId: 'status@broadcast' }));
  assert.deepEqual(createReader(chat)(batch(null, { ...msg, messageTimestamp: undefined },
    { ...msg, message: { viewOnceMessage: {} } }, { ...msg, message: { conversation: ' ' } })), []);
});
