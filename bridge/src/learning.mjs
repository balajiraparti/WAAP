import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const learningPolicy = Object.freeze({target:3, minutes:10});

// Evidence is an owner reply to a distinct observed message, scoped to this account and group.
export function learning(path, secret, owner) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS contacts (
    account TEXT, ref TEXT, evidence TEXT, state TEXT, PRIMARY KEY(account,ref)
  )`);
  if(!db.prepare('PRAGMA table_info(contacts)').all().some(c=>c.name==='priority')){
    db.exec("ALTER TABLE contacts ADD COLUMN priority TEXT DEFAULT 'normal'");
  }
  db.exec('CREATE TABLE IF NOT EXISTS contact_aliases (account TEXT, alias TEXT, ref TEXT, PRIMARY KEY(account,alias))');
  const hash = (...parts) => createHmac('sha256',secret).update(JSON.stringify(parts)).digest('hex');
  const account = hash(owner);
  const lookup = ref => db.prepare('SELECT * FROM contacts WHERE account=? AND ref=?').get(account,ref);
  const resolve = ref => db.prepare('SELECT ref FROM contact_aliases WHERE account=? AND alias=?').get(account,ref)?.ref || ref;
  return {
    ref(chat,sender,alternate) {
      const refs=[...new Set([sender,alternate].filter(Boolean).map(id=>hash(owner,chat,id)))];
      const resolved=refs.map(resolve);
      const existing=[...new Set(resolved.filter(ref=>lookup(ref)))];
      // Do not merge separately managed preferences without the owner's decision.
      if(existing.length>1) return resolved[0];
      const linked=resolved.find((value,index)=>value!==refs[index]);
      const ref=existing[0] || linked || resolved[0];
      for(const alias of refs) db.prepare('INSERT OR REPLACE INTO contact_aliases VALUES (?,?,?)').run(account,alias,ref);
      return ref;
    },
    active: ref => lookup(ref)?.state==='active',
    level: ref => lookup(ref)?.priority,
    observe(ref,id) {
      const row=lookup(ref);
      if(row && row.state!=='collecting') return;
      const ids=new Set(JSON.parse(row?.evidence || '[]'));
      ids.add(hash(ref,id));
      db.prepare('INSERT OR REPLACE INTO contacts(account,ref,evidence,state) VALUES (?,?,?,?)')
        .run(account,ref,JSON.stringify([...ids]),ids.size>=learningPolicy.target?'pending':'collecting');
    },
    list() {
      return db.prepare(`SELECT ref,state,priority,json_array_length(evidence) AS replies
        FROM contacts WHERE account=?
        ORDER BY CASE state WHEN 'pending' THEN 0 WHEN 'collecting' THEN 1 WHEN 'active' THEN 2 ELSE 3 END,
          replies DESC, ref`).all(account);
    },
    change(ref,state,priority='normal') {
      const current=lookup(ref);
      if(!current) return false;
      if(state==='forget') {
        db.prepare('DELETE FROM contact_aliases WHERE account=? AND ref=?').run(account,ref);
        return !!db.prepare('DELETE FROM contacts WHERE account=? AND ref=?').run(account,ref).changes;
      }
      if(current.state==='collecting' || !['normal','critical'].includes(priority) || !['active','dismissed'].includes(state)) return false;
      return !!db.prepare('UPDATE contacts SET state=?,priority=? WHERE account=? AND ref=?')
        .run(state,priority,account,ref).changes;
    },
    close:()=>db.close()
  };
}
