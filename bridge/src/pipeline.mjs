import { WAMessageStubType, WAMessageStatus } from '@whiskeysockets/baileys';
import { protect } from './privacy.mjs';
import { createReader } from './incoming.mjs';
import { selfJid } from './session.mjs';
import { learningPolicy } from './learning.mjs';

const icons = new Map(Object.entries({
  Urgent:'🚨', Deadline:'⏳', Meeting:'📅', Interview:'💼', Cancellation:'❌',
  VIP:'⭐', Keyword:'🔑', Action:'📋', Promotion:'🏷️', Routine:'💬', Deletion:'🗑️'
}));

function alertText({severity,category}, body, icon=icons.get(category) ?? '🔔') {
  return '(Pingmark) ['+severity.toUpperCase()+' · '+category+'] '+icon+' '+body;
}

export async function classify(secret, event, detector) {
  const safe=protect(event.body);
  const health=event.source==='simulator' && event.body==='WAAP connection check';
  const masked=health || safe.blocked || safe.imminent ? null : await detector?.mask(event.body);
  const res = await fetch('http://127.0.0.1:5678/webhook/waap-portal', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(36000),
    headers: { 'content-type': 'application/json', 'x-waaa-secret': secret },
    body: JSON.stringify({...event,masked:masked??null,chatName:undefined,senderName:undefined,chatId:undefined}),
  });
  if (!res.ok) throw new Error('Webhook failed: ' + res.status);
  const result = await res.json();
  if (result.messageId !== event.messageId || !['none','normal','critical'].includes(result.severity) ||
      typeof result.category !== 'string' ||
      (result.severity === 'none' ? result.alert !== null : !result.alert?.startsWith('(Pingmark) ['))) {
    throw new Error('Unexpected workflow response');
  }
  // Keep the workflow's masked body in previews, including its length limit.
  if (result.alert) result.alert=alertText(result,result.alert.replace(/^\(Pingmark\) \[[^\]]+\] /,''));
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
  async function deliver(row,result,socket,original) {
    const delivery = { ...row, ...result, messageId:undefined, status: 'No alert' };
    if (result.alert) {
      delivery.status = 'Send unconfirmed';
      try {
        // Restore only at the self-chat sink, never in n8n output or the portal.
        const text = original===undefined ? result.alert : alertText(result,original);
        const ack = await socket.sendMessage(selfJid(socket.user.id), { text,linkPreview:null });
        if (ack?.key?.id) delivery.status = 'Submitted to self';
      } catch { /* Never repeat an uncertain send. */ }
    }
    if (current(socket)) publish(delivery);
  }
  function chatChanges(changes) {
    update(changes);
    for(const {id,unreadCount} of changes) {
      if(unreadCount!==0) continue;
      for(const [key,entry] of seen) if(key.startsWith(id+'/')) entry.read=true;
    }
  }
  function revisions(changes,socket) {
    for(const {key,update} of changes) {
      const entry=seen.get(key.remoteJid+'/'+key.id);
      if(!entry || entry.revoked || !current(socket)) continue;
      if(update.status===WAMessageStatus.READ && key.fromMe===false) entry.read=true;
      if(update.messageStubType!==WAMessageStubType.REVOKE || update.message!==null) continue;
      entry.revoked=true;
      const group=key.remoteJid.endsWith('@g.us');
      if(key.fromMe!==false || (entry.own ? !group || !key.participant : !entry.read)) continue;
      const text=entry.own?'A group admin removed your message.':'A message marked read was deleted.';
      pending=pending.then(()=>{
        if(!current(socket)) return;
        const result={category:'Deletion',severity:'normal',classifier:'Local'};
        result.alert=alertText(result,text,entry.own?'🛡️':undefined);
        return deliver({chat:group?'Group':'Direct',sender:'***',text,demo:false,time:Date.now()},result,socket);
      });
    }
    return pending;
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
        if (original) original.read=true;
        if (original?.ref && Date.now()-original.time<=learningPolicy.minutes*60000 && current(socket)) {
          memory.observe(original.ref,quoted);
        }
        remember(key,{own:true});
        continue;
      }
      const [event] = read({ type: 'notify', messages: [item] });
      if (!event || /^\((?:Pingmark|WAAA)\)/i.test(event.body)) continue;
      const ref=memory && event.isGroup && (event.isMuted||event.isArchived) && !protect(event.body).blocked
        ? memory.ref(chatId,event.senderId,event.senderAlt) : undefined;
      remember(key,{ref,time:Date.now()});

      pending = pending.then(async () => {
        if (!current(socket)) return;
        event.priority=!!ref && memory.active(ref);
        if(event.priority) event.contactLevel=memory.level?.(ref) || 'normal';
        const code=memory?.code?.(event);
        const row = { time: Date.now(), chat: event.isGroup?'Group':'Direct', sender: [code && 'Sender '+code,ref && 'Group code '+ref.slice(0,8)].filter(Boolean).join(' · ') || '***',
          text: protect(event.body).body.slice(0,300), demo: false };
        try {
          const result = await decide(event);
          if (!current(socket)) return;
          if (protect(event.body).blocked && result.alert) throw Error('Blocked');
          await deliver(row,result,socket,event.body);
        } catch {
          if (current(socket)) publish({ ...row, status: 'Workflow failed', category: 'Error' });
        }
      });
    }
    return pending;
  }
  return { update, chatChanges, revisions, accept };
}
