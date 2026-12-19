import {DatabaseSync} from 'node:sqlite';
import {createHmac,randomUUID} from 'node:crypto';

const scopes=['all','group','personal','muted_or_archived'];
const levels=['normal','critical'];
const defaults={deadline:'normal',meeting:'normal',interview:'critical',cancelled:'critical'};

function keyword(value){
  const term=typeof value==='string'?value.trim():'';
  if(term.length>64 || !/[\p{L}\p{N}]/u.test(term) || /\p{C}/u.test(term)) throw Error('Invalid phrase');
  return term;
}

export function openRules(path,secret){
  const db=new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY,kind TEXT,target TEXT,label TEXT,priority TEXT,chatScope TEXT,enabled INTEGER, UNIQUE(kind,target))');
  const insert=db.prepare('INSERT INTO rules VALUES (?,?,?,?,?,?,1)');
  for(const [term,level] of Object.entries(defaults)){
    db.prepare("INSERT OR IGNORE INTO rules VALUES (?,'keyword',?,?,?,'all',1)").run(term,term,term,level);
  }
  const hash=jid=>createHmac('sha256',secret).update('sender:'+jid).digest('hex');
  const recent=new Map();
  function list(){
    return db.prepare('SELECT id,kind,label,priority,chatScope,enabled FROM rules ORDER BY rowid').all()
      .map(r=>({...r,enabled:!!r.enabled,builtin:Object.hasOwn(defaults,r.id)}));
  }
  function change(input){
    const {action,id,kind,priority,chatScope}=input;
    const existing=id && list().find(r=>r.id===id);
    if(action==='remove' && existing && !existing.builtin) {
      db.prepare('DELETE FROM rules WHERE id=?').run(id);
      return;
    }
    if(!levels.includes(priority)||!scopes.includes(chatScope)) throw Error('Invalid settings');
    if(action==='update' && existing && typeof input.enabled==='boolean'){
      if(input.value!==undefined && existing.kind==='keyword' && !existing.builtin){
        const label=keyword(input.value);
        db.prepare('UPDATE rules SET label=?,target=?,priority=?,chatScope=?,enabled=? WHERE id=?')
          .run(label,label.toLowerCase(),priority,chatScope,Number(input.enabled),id);
        return;
      }
      db.prepare('UPDATE rules SET priority=?,chatScope=?,enabled=? WHERE id=?')
        .run(priority,chatScope,Number(input.enabled),id);
      return;
    }
    if(action!=='add'||list().filter(r=>r.kind===kind).length>=100) throw Error('Invalid rule');
    let target,label;
    const value=typeof input.value==='string'?input.value.trim():'';
    if(kind==='keyword'){
      label=keyword(value);
      target=label.toLowerCase();
    } else if(kind==='contact'){
      if(recent.has(value)){
        target=value;
        label=recent.get(value);
      } else {
        const digits=value.replace(/[ ()-]/g,'').replace(/^\+/,'');
        if(!/^[1-9]\d{6,14}$/.test(digits)) throw Error('Invalid phone');
        target=hash(digits+'@s.whatsapp.net');
        label='Number ending '+digits.slice(-4);
      }
    } else throw Error('Invalid rule');
    insert.run(randomUUID(),kind,target,label,priority,chatScope);
  }
  function apply(e){
    const keywords=list().filter(r=>r.kind==='keyword').map(({label,priority,chatScope,enabled})=>({pattern:label,priority,chatScope,enabled}));
    let contactLevel=e.contactLevel;
    if(e.source==='baileys_bridge'){
      const ids=[e.senderId,e.senderAlt].filter(Boolean);
      const phone=ids.find(id=>id.endsWith('@s.whatsapp.net'));
      const ref=hash(phone||ids[0]);
      if(!recent.has(ref) && recent.size>=50) recent.delete(recent.keys().next().value);
      recent.set(ref,'Sender '+ref.slice(0,8)+(phone?' · …'+phone.split('@')[0].slice(-4):''));
      for(const jid of ids){
        const r=db.prepare("SELECT chatScope,priority FROM rules WHERE kind='contact' AND enabled=1 AND target=?").get(hash(jid));
        if(!r || contactLevel==='critical') continue;
        if(r.chatScope==='all'||(r.chatScope==='group'&&e.isGroup)||(r.chatScope==='personal'&&!e.isGroup)||
            (r.chatScope==='muted_or_archived'&&(e.isMuted||e.isArchived))) contactLevel=r.priority;
      }
    }
    return {...e,keywords,contactLevel};
  }
  return {list,change,apply,code:e=>hash([e.senderId,e.senderAlt].find(id=>id?.endsWith('@s.whatsapp.net'))||e.senderId).slice(0,8),
    recent:()=>[...recent].reverse(),clear:()=>recent.clear(),close:()=>db.close()};
}
