import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DisconnectReason as reason, useSqliteAuthState } from '@whiskeysockets/baileys';
import { pairingAction, archiveRejectedLogin } from '../src/pairing.mjs';

test('only a rejected saved login starts fresh pairing automatically', () => {
  assert.equal(pairingAction(reason.loggedOut, true, false, false), 'repair');
  assert.equal(pairingAction(reason.loggedOut, false, false, false), 'logout');
  assert.equal(pairingAction(reason.loggedOut, true, true, false), 'logout');
  assert.equal(pairingAction(reason.loggedOut, true, false, true), 'logout');
  for (const code of [reason.timedOut, reason.connectionClosed, reason.connectionReplaced, undefined]) {
    assert.equal(pairingAction(code, true, false, false), 'disconnect');
  }
  assert.equal(pairingAction(reason.restartRequired, true, false, false), 'restart');
  assert.equal(pairingAction(reason.restartRequired, true, false, true), 'disconnect');
});

test('reopening after logout creates an unpaired session and preserves the old database', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pingmark-test-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const path = join(dir, 'whatsapp.sqlite');
  const open = dbPath => useSqliteAuthState({dbPath, driver:'node:sqlite'});
  const old = await open(path);
  old.state.creds.me = {id:'fixture'};
  await old.saveCreds();
  archiveRejectedLogin(old, path);
  const backup = readdirSync(dir).find(name => name.startsWith('whatsapp.sqlite.revoked-'));
  const fresh = await open(path);
  try { assert.equal(fresh.state.creds.me?.id, undefined); }
  finally { fresh.close(); }
  const archived = await open(join(dir, backup));
  try { assert.equal(archived.state.creds.me?.id, 'fixture'); }
  finally { archived.close(); }
});
