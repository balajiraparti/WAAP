import makeWASocket, {
  DEFAULT_CONNECTION_CONFIG, DisconnectReason, jidNormalizedUser,
} from '@whiskeysockets/baileys';

export class SessionError extends Error {}

export function selfJid(id) {
  // Never accept an address from a caller, a webhook, or a chat participant.
  if (typeof id !== 'string' || !/^\d+(?::\d+)?@s\.whatsapp\.net$/.test(id)) {
    throw new SessionError('Cannot verify a phone-based self address. No message sent.');
  }
  return jidNormalizedUser(id);
}

export const testText = '(Pingmark) [TEST] 🧪 Self-chat check. Did your locked phone show a notification?';

export async function runSession(action, storage, {
  connect = makeWASocket, displayQR, timeoutMs = 150_000, signal,
} = {}) {
  if (!['register', 'test-self'].includes(action)) throw new SessionError('Unknown command.');
  const saved = storage.state.creds.me?.id;
  if (!saved && action === 'test-self') throw new SessionError('Register this device first.');
  const expected = saved && selfJid(saved);

  // WhatsApp requests a fresh socket once after the first successful QR scan.
  for (let attempt = 0; attempt < 2; attempt++) {
    signal?.throwIfAborted();
    const sock = connect({
      auth: storage.state,
      logger: DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      emitOwnEvents: false,
    });
    let sending = false;
    let timer;
    let onAbort;
    let pendingSave = Promise.resolve();
    const failure = () => new SessionError(sending
      ? 'Send outcome unknown. Check Message Yourself before trying again.'
      : 'Connection interrupted or timed out. Check your network and Linked Devices.');
    try {
      const result = await new Promise((succeed, fail) => {
        let finished = false;
        const resolve = value => { finished = true; succeed(value); };
        const reject = error => { finished = true; fail(error); };
        onAbort = () => reject(failure());
        signal?.addEventListener('abort', onAbort, { once: true });
        timer = setTimeout(onAbort, timeoutMs);
        sock.ev.on('creds.update', () => {
          pendingSave = pendingSave.then(() => storage.saveCreds());
          pendingSave.catch(() => reject(new SessionError('Could not save the local session.')));
        });
        let opened = false;
        sock.ev.on('connection.update', update => {
          if (finished) return;
          try {
            if (update.qr) {
              if (action !== 'register' || expected) {
                throw new SessionError('Session expired. Unlink and reset the local session first.');
              }
              displayQR(update.qr);
            }
            if (update.connection === 'close') {
              const code = update.lastDisconnect?.error?.output?.statusCode;
              if (!opened && attempt === 0 && code === DisconnectReason.restartRequired) {
                resolve('restart');
              } else if (!sending && code === DisconnectReason.loggedOut) {
                reject(new SessionError('WhatsApp logged this device out. Reset the local session.'));
              } else reject(failure());
            }
            if (update.connection !== 'open' || opened) return;
            opened = true;
            const owner = selfJid(sock.user?.id);
            if (owner !== selfJid(storage.state.creds.me?.id) || (expected && owner !== expected)) {
              throw new SessionError('Linked account changed. No message sent.');
            }
            if (action === 'register') {
              resolve('registered');
              return;
            }
            sending = true;
            // A timeout after submission is ambiguous. Never retry automatically.
            sock.sendMessage(owner, { text: testText }).then(message => {
              if (message?.key?.id) resolve('submitted');
              else reject(failure());
            }, () => reject(failure()));
          } catch (error) {
            reject(error instanceof SessionError ? error : failure());
          }
        });
      });
      if (result !== 'restart') return result;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      await sock.end(undefined);
      await pendingSave;
    }
  }
}
