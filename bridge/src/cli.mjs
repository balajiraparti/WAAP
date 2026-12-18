import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { useSqliteAuthState } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { runSession, SessionError } from './session.mjs';

const folder = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'WAAP', 'session');
const dbPath = join(folder, 'whatsapp.sqlite');
const [action, ...args] = process.argv.slice(2);
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());

function displayQR(value) {
  // Synchronous terminal renderer. Keep raw pairing data out of files and logs.
  QRCode.toString(value, { type: 'terminal', small: true }, (error, code) => {
    if (error) throw new SessionError('Could not render the QR code.');
    console.clear();
    console.log('WhatsApp → Linked devices → Link a device. Scan only with your test account.');
    console.log(code);
  });
}

async function main() {
  if (args.length || !['register', 'status', 'test-self'].includes(action)) {
    throw new SessionError('Use register, status or test-self without arguments.');
  }
  if (action !== 'register' && !existsSync(dbPath)) {
    if (action === 'status') return console.log('No local session. Run register first.');
    throw new SessionError('Run register before sending a self-test.');
  }
  if (action !== 'status' && !process.stdout.isTTY) {
    throw new SessionError('Open a private interactive terminal without output redirection.');
  }
  process.umask(0o077);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const storage = await useSqliteAuthState({ dbPath, driver: 'node:sqlite' });
  try {
    const linked = Boolean(storage.state.creds.me?.id);
    if (action === 'status') {
      console.log(linked ? 'Session saved locally. Online validity not checked.' : 'Pairing incomplete.');
      return;
    }
    if (action === 'test-self' && linked) {
      console.log('Lock the paired phone now. One self-chat test in 10 seconds. Ctrl+C cancels.');
      await delay(10_000, undefined, { signal: controller.signal });
    }
    const result = await runSession(action, storage, { displayQR, signal: controller.signal });
    if (result === 'registered') {
      console.clear();
      console.log('Device linked. No message sent. Run npm run test-self to test Message Yourself.');
    } else {
      console.log('Test submitted. Check the lock screen, then open Message Yourself to confirm receipt.');
    }
  } finally {
    storage.close();
  }
}

main().catch(error => {
  console.error(error instanceof SessionError ? error.message :
    controller.signal.aborted ? 'Cancelled.' : 'Could not complete the operation. Check Node, session storage and connectivity.');
  process.exitCode = 1;
});
