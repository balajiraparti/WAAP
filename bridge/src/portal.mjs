import { openRules } from './rules.mjs';
import { startDetector } from './detector.mjs';
import { learning, learningPolicy } from './learning.mjs';
import { protect } from './privacy.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import makeWASocket, { DEFAULT_CONNECTION_CONFIG, useSqliteAuthState } from '@whiskeysockets/baileys';
import { pairingAction, archiveRejectedLogin } from './pairing.mjs';
import QRCode from 'qrcode';
import { selfJid } from './session.mjs';
import { classify, createPipeline } from './pipeline.mjs';

const { secret } = JSON.parse(readFileSync(new URL('../../.local/portal-auth.json', import.meta.url)));
const detector=startDetector();
const rules=openRules(new URL('../../.local/rules.sqlite',import.meta.url),secret);
const decide = event => classify(secret, rules.apply(event), detector);
const host = '127.0.0.1:8787';
const state = { connection: 'Offline', qr: '', workflow: 'Checking', rows: [], learning: learningPolicy };
let memory, socket, storage, generation = 0;
function publish(row) {
  row.id=crypto.randomUUID();
  state.rows.unshift(row);
  state.rows.length = Math.min(50, state.rows.length);
}

async function connect(epoch, restart = false) {
  state.connection = 'Connecting';
  const dir = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'WAAP', 'session');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = join(dir,'whatsapp.sqlite');
  storage ??= await useSqliteAuthState({ dbPath, driver:'node:sqlite' });
  if (generation !== epoch) return;
  const saved = Boolean(storage.state.creds.me?.id);
  const sock = makeWASocket({
    auth: storage.state, logger: DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
    markOnlineOnConnect: false, syncFullHistory: false, emitOwnEvents: false,
  });
  socket = sock;
  const active = () => socket === sock && generation === epoch;
  const pipeline = createPipeline(decide, publish, () => active() && state.connection === 'Connected', {
    code:rules.code, level:ref=>memory.level(ref),
    ref:(...args)=>memory.ref(...args), active:ref=>memory.active(ref), observe:(...args)=>memory.observe(...args)
  });
  sock.ev.on('creds.update', () => {
    if (active()) storage.saveCreds().catch(() => { if (active()) stop('Storage error'); });
  });
  sock.ev.on('chats.update', pipeline.chatChanges);
  sock.ev.on('messages.update', changes => pipeline.revisions(changes,sock));
  sock.ev.on('chats.upsert', pipeline.update);
  sock.ev.on('messaging-history.set', ({chats}) => pipeline.update(chats ?? []));
  sock.ev.on('messages.upsert', batch => {
    if (active() && state.connection === 'Connected') pipeline.accept(batch, sock);
  });
  sock.ev.on('connection.update', async ({qr,connection,lastDisconnect}) => {
    if (!active()) return;
    try {
      if (qr) {
        state.connection = 'Scan QR';
        const image = await QRCode.toDataURL(qr, { width: 360, margin: 3 });
        if (active() && state.connection === 'Scan QR') state.qr = image;
      }
      if (connection === 'open') {
        memory?.close();
        memory=learning(join(dir,'priorities.sqlite'),secret,selfJid(sock.user?.id));
        state.connection = 'Connected';
        state.qr = '';
      }
      if (connection === 'close') {
        state.qr = '';
        socket = undefined;
        rules.clear();
        const code = lastDisconnect?.error?.output?.statusCode;
        const action = pairingAction(code, saved, state.connection === 'Connected', restart);
        if (action === 'repair' || action === 'logout') {
          stop('Logged out');
          if (storage.state.creds.me?.id) {
            const rejected = storage;
            storage = undefined;
            try { archiveRejectedLogin(rejected, dbPath); }
            catch { return stop('Storage error'); }
          }
          if (action === 'repair') {
            const next = generation;
            try { await connect(next); }
            catch { if (generation === next) stop('Connection failed'); }
          }
        } else if (action === 'restart') await connect(epoch, true);
        else state.connection = 'Disconnected';
      }
    } catch { if (generation === epoch) stop('Connection failed'); }
  });
}

function stop(label = 'Offline') {
  generation++;
  memory?.close(); memory=undefined;
  const old = socket;
  socket = undefined;
  state.connection = label;
  state.qr = '';
  state.rows = [];
  rules.clear();
  old?.end(undefined).catch(() => {});
}

async function sample(body) {
  const event = { source: 'simulator', eventType: 'message', messageId: crypto.randomUUID(),
    chatId: 'demo@g.us', chatName: 'Demo group', isGroup: true, isMuted: true, isArchived: false,
    senderId: 'demo', senderName: 'Demo sender', isFromMe: false, mediaType: 'none',
    body, timestamp: new Date().toISOString() };
  const result = await decide(event);
  return { ...result, demo:true, text:protect(body).body, time: Date.now(), chat:event.chatName,
    sender:event.senderName, status:result.alert ? 'Preview only' : 'No alert' };
}
async function check() {
  try { await sample('WAAP connection check'); state.workflow = 'Connected'; }
  catch { state.workflow = 'Unavailable'; }
}
check();
setInterval(check, 60000).unref();

const files = new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/style.css',['style.css','text/css']]]);
createServer(async (req,res) => {
  const finish = (code,value) => { res.statusCode = code; res.end(JSON.stringify(value)); };
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://'+host)) return finish(403);
  try {
    if (req.method === 'GET' && files.has(req.url)) {
      const [file,type] = files.get(req.url);
      res.setHeader('Content-Type',type+'; charset=utf-8');
      return res.end(readFileSync(new URL('../public/'+file,import.meta.url)));
    }
    if (req.headers['x-waap'] !== 'portal') return finish(403);
    if (req.method === 'GET' && req.url === '/state') return finish(200,{...state,rules:rules.list(),recent:rules.recent(),detector:detector.status,contacts:state.connection==='Connected'?memory.list():[]});
    if (req.method !== 'POST' || req.headers.origin !== 'http://'+host) return finish(403);
    if (req.url === '/rules') {
      let input='';
      req.setEncoding('utf8');
      for await(const chunk of req){
        input+=chunk;
        if(input.length>2048) return finish(413);
      }
      try {
        const item=JSON.parse(input);
        if(item.kind==='learned'){
          if(state.connection!=='Connected'||!memory.change(item.ref,item.action,item.priority)) return finish(409);
        } else rules.change(item);
      } catch { return finish(400); }
    } else if (req.url === '/connect') {
      if (socket || state.connection === 'Connecting') return finish(409);
      const epoch = ++generation;
      connect(epoch).catch(() => { if (epoch === generation) stop('Connection failed'); });
    } else if (req.url === '/stop') stop();
    else if (req.url === '/clear') state.rows = [];
    else if (req.url === '/demo') {
      let input = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        input += chunk;
        if (input.length > 500) return finish(413);
      }
      if (!input.trim()) return finish(400);
      try { const row=await sample(input); publish(row); state.workflow='Connected'; return finish(200,{ok:true,row}); }
      catch { state.workflow = 'Unavailable'; return finish(502); }
    } else return finish(404);
    finish(200,{ok:true});
  } catch { finish(500); }
}).listen(8787,'127.0.0.1',()=>console.log('Pingmark http://'+host));
