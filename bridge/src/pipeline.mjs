import { protect } from './privacy.mjs';
import { createReader } from './incoming.mjs';
import { selfJid } from './session.mjs';

export async function classify(secret, event) {
  const res = await fetch('http://127.0.0.1:5678/webhook/waap-portal', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'application/json', 'x-waaa-secret': secret },
    body: JSON.stringify({...event,chatName:undefined,senderName:undefined,chatId:undefined}),
  });
  if (!res.ok) throw new Error('Webhook failed: ' + res.status);
  const result = await res.json();
  if (result.messageId !== event.messageId || !['none','normal','critical'].includes(result.severity) ||
      typeof result.category !== 'string' ||
      (result.severity === 'none' ? result.alert !== null : !result.alert?.startsWith('(WAAA) ['))) {
    throw new Error('Unexpected workflow response');
  }
  return result;
}

export function createPipeline(decide, publish, current, memory) {
  const chats = new Map(), seen = new Map();
  let pending = Promise.resolve();
  function update(changes) {
    for (const {id, name, archived, muteEndTime} of changes) {
      const chat = chats.get(id) ?? {};
      if (name) chat.name = name;
      if (archived !== undefined) chat.archived = archived;
      if (muteEndTime !== undefined) chat.until = Number(muteEndTime);
      chats.set(id, chat);
    }
  }
  function remember(key, entry) {
    seen.set(key,entry);
    if (seen.size>2000) seen.delete(seen.keys().next().value);
  }
  function accept(batch, socket) {
    if (batch.type !== 'notify') return pending;
    for (const item of batch.messages) {
      const chatId = item?.key?.remoteJid;
      if (!chatId || !/^(?:\d+@(s\.whatsapp\.net|lid)|\d+(?:-\d+)?@g\.us)$/.test(chatId)) continue;
      const key = chatId + '/' + item.key.id;
      if (seen.has(key)) continue;
      const chat = chats.get(chatId) ?? {};
      const until = chat.until;
      const read = createReader({
        chatId, chatName: chat.name?.trim() || (chatId.endsWith('@g.us') ? 'Group' : 'Direct chat'),
        isArchived: !!chat.archived,
        isMuted: until === -1 || until > (until > 1e12 ? Date.now() : Date.now()/1000),
      });
      if (item.key.fromMe === true && item.key.id) {
        const quoted=item.message?.extendedTextMessage?.contextInfo?.stanzaId;
        const original=quoted && seen.get(chatId+'/'+quoted);
        if (original?.ref && Date.now()-original.time<=600000 && current(socket)) {
          memory.observe(original.ref,quoted);
        }
        remember(key,{own:true});
        continue;
      }
      const [event] = read({ type: 'notify', messages: [item] });
      if (!event || event.body.startsWith('(WAAA)')) continue;
      const ref=memory && event.isGroup && (event.isMuted||event.isArchived) && !protect(event.body).blocked
        ? memory.ref(chatId,event.senderId) : undefined;
      remember(key,{ref,time:Date.now()});
      event.priority=!!ref && memory.active(ref);
      pending = pending.then(async () => {
        if (!current(socket)) return;
        const row = { time: Date.now(), chat: event.isGroup?'Group':'Direct', sender: ref?'Contact '+ref.slice(0,8):'***',
          text: protect(event.body).body.slice(0,300), demo: false };
        try {
          const result = await decide(event);
          if (!current(socket)) return;
          const delivery = { ...row, ...result, messageId:undefined, status: 'No alert' };
          if (result.alert) {
            delivery.status = 'Send unconfirmed';
            try {
              const ack = await socket.sendMessage(selfJid(socket.user.id), { text: result.alert });
              if (ack?.key?.id) delivery.status = 'Submitted to self';
            } catch { /* Never repeat an uncertain send. */ }
          }
          if (current(socket)) publish(delivery);
        } catch {
          if (current(socket)) publish({ ...row, status: 'Workflow failed', category: 'Error' });
        }
      });
    }
    return pending;
  }
  return { update, accept };
}
