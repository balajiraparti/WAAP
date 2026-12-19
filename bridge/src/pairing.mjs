import { existsSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DisconnectReason } from '@whiskeysockets/baileys';

export function pairingAction(code, saved, connected, restarted) {
  if (code === DisconnectReason.restartRequired && !restarted) return 'restart';
  if (code !== DisconnectReason.loggedOut) return 'disconnect';
  return saved && !connected && !restarted ? 'repair' : 'logout';
}

// Only rotate a rejected login. SQLite checkpoints the WAL on last close.
export function archiveRejectedLogin(storage, path) {
  storage.close();
  if (existsSync(path+'-wal') || existsSync(path+'-shm')) {
    throw new Error('Session still in use');
  }
  renameSync(path, path+'.revoked-'+randomUUID());
}
