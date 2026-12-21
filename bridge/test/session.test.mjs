import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { DisconnectReason, useSqliteAuthState } from '@whiskeysockets/baileys';
import { runSession, selfJid, testText } from '../src/session.mjs';

const device = '15550101010:7@s.whatsapp.net';
const me = { id: device };
const open = { connection: 'open' };
const close = statusCode => ({
  connection: 'close', lastDisconnect: { error: { output: { statusCode } } },
});

function fixture(events, linked = true) {
  const sent = [], scans = [];
  const storage = {
    state: { creds: { me: linked ? me : undefined } },
    saveCreds: async () => { state.saves++; },
  };
  const state = { sent, scans, saves: 0, sockets: 0, ended: 0, storage };
  const options = {
    displayQR: value => scans.push(value),
    timeoutMs: 500,
    connect(config) {
      assert.equal(config.markOnlineOnConnect, false);
      assert.equal(config.shouldSyncHistoryMessage({}), false);
      const ev = new EventEmitter();
      const step = state.sockets++;
      const socket = {
        ev, user: me, end: async () => { state.ended++; },
        sendMessage: async (...args) => { sent.push(args); return { key: { id: 'ok' } }; },
      };
      queueMicrotask(() => events(socket, update => ev.emit('connection.update', update), step));
      return socket;
    },
  };
  state.run = (action = 'test-self') => runSession(action, storage, options);
  return state;
}

test('pairing stores credentials and handles the requested socket restart without sending', async () => {
  const f = fixture((sock, emit, step) => {
    if (step === 1) return emit(open);
    emit({ qr: 'fake' });
    f.storage.state.creds.me = me;
    sock.ev.emit('creds.update', { me });
    emit(close(DisconnectReason.restartRequired));
  }, false);
  assert.equal(await f.run('register'), 'registered');
  assert.equal(f.saves, 1);
  assert.deepEqual(f.scans, ['fake']);
  assert.equal(f.ended, 2);
  assert.deepEqual(f.sent, []);
});

test('only send the fixed test to the normalized owner, once per invocation', async () => {
  const f = fixture((sock, emit) => {
    emit(open);
    emit(open);
    sock.ev.emit('messages.upsert', { messages: [{ key: { fromMe: true } }] });
  });
  assert.equal(await f.run(), 'submitted');
  assert.deepEqual(f.sent, [['15550101010@s.whatsapp.net', { text: testText }]]);
  assert.equal(f.ended, 1);
});

test('reject group, missing and malformed identities', () => {
  for (const id of [undefined, '', 'foo', '123@g.us', '123@lid', '1@s.whatsapp.net.other']) {
    assert.throws(() => selfJid(id));
  }
});

test('no connection or send before registration', async () => {
  const f = fixture(() => {}, false);
  await assert.rejects(f.run(), /Register/);
  assert.equal(f.sockets, 0);
});

test('deny changed account before sending', async () => {
  const f = fixture((sock, emit) => {
    sock.user = { id: '15550202020@s.whatsapp.net' };
    emit(open);
  });
  await assert.rejects(f.run(), /account changed/);
  assert.equal(f.sent.length, 0);
});

test('no QR or auto-repair on an expired session', async () => {
  const f = fixture((sock, emit) => {
    emit({ qr: 'do not show' });
    emit(open); // a late event must never start a send after failure
  });
  await assert.rejects(f.run(), /expired/);
  assert.deepEqual(f.scans, []);
  assert.deepEqual(f.sent, []);
});

test('never retry a send if disconnected before confirmation', async () => {
  const f = fixture((sock, emit) => {
    emit(open);
    emit(close(DisconnectReason.restartRequired));
  });
  await assert.rejects(f.run(), /unknown/);
  assert.equal(f.sockets, 1);
  assert.equal(f.sent.length, 1);
});

test('real Baileys credential adapter can save to isolated SQLite', async () => {
  const auth = await useSqliteAuthState({ dbPath: ':memory:', driver: 'node:sqlite' });
  try {
    assert.equal(auth.state.creds.me, undefined);
    await auth.saveCreds();
  } finally {
    auth.close();
  }
});

test('fixed self-chat check uses the Pingmark prefix',()=>{
  assert.ok(testText.startsWith('(Pingmark) [TEST] 🧪'));
});
