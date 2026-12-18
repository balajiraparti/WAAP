import { proto } from '@whiskeysockets/baileys';
import { createReader } from './incoming.mjs';

// Exercise Baileys' actual wire format without creating a socket or opening session storage.
const chatId = '1000000004@g.us';
const read = createReader({ chatId, chatName: 'Demo group', isMuted: true, isArchived: false });
const wire = proto.WebMessageInfo.encode({
  key: { id: 'demo-1', remoteJid: chatId, participant: '12025550103@s.whatsapp.net', fromMe: false },
  messageTimestamp: 1797595200, pushName: 'Demo sender',
  message: { conversation: 'The application deadline is tomorrow.' },
}).finish();
const batch = { type: 'notify', messages: [proto.WebMessageInfo.decode(wire)] };
const events = read(batch);
const replay = read(batch);
if (events.length !== 1 || replay.length !== 0) throw new Error('Unexpected event count');
console.log('Offline preview · synthetic input only');
console.log(JSON.stringify(events[0], null, 2));
console.log('Duplicate ignored. No messages sent.');
