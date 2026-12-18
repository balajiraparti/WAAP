import { jidNormalizedUser } from '@whiskeysockets/baileys';

function userId(value) {
  return typeof value === 'string' && /^\d+(?::\d+)?@(lid|s\.whatsapp\.net)$/.test(value)
    ? jidNormalizedUser(value) : null;
}

// One reader per authorized chat. Chat state must be known before applying VIP rules.
export function createReader({ chatId, chatName, isMuted, isArchived }) {
  const isGroup = typeof chatId === 'string' && /^\d+(?:-\d+)?@g\.us$/.test(chatId);
  if ((!isGroup && (!userId(chatId) || userId(chatId) !== chatId)) ||
      typeof chatName !== 'string' || !chatName.trim() ||
      typeof isMuted !== 'boolean' || typeof isArchived !== 'boolean') {
    throw new Error('Provide one explicit chat and its mute and archive state.');
  }
  const seen = new Set();
  return function read(batch) {
    const events = [];
    if (batch?.type !== 'notify' || !Array.isArray(batch.messages)) return events;
    for (const item of batch.messages) {
      const key = item?.key;
      if (key?.remoteJid !== chatId || key.fromMe !== false ||
          typeof key.id !== 'string' || !key.id.trim() || seen.has(key.id)) continue;

      const senderId = userId(isGroup ? key.participant : key.remoteJid);
      const body = item.message?.conversation ?? item.message?.extendedTextMessage?.text;
      const seconds = Number(item.messageTimestamp);
      if (!senderId || typeof body !== 'string' || !body.trim() ||
          !Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 253402300799) continue;

      events.push({
        source: 'baileys_bridge', eventType: 'message', messageId: key.id,
        chatId, chatName, isGroup, isMuted, isArchived, senderId,
        senderAlt: userId(isGroup ? key.participantAlt : key.remoteJidAlt),
        senderName: typeof item.pushName === 'string' && item.pushName.trim() || 'Unknown sender',
        isFromMe: false, body, mediaType: 'none',
        timestamp: new Date(seconds * 1000).toISOString(),
      });
      seen.add(key.id);
      if (seen.size > 1000) seen.delete(seen.values().next().value);
    }
    return events;
  };
}
