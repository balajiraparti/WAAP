import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// Evidence is an owner reply to a distinct observed message, scoped to this account and group.
export function learning(path, secret, owner) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS contacts (
    account TEXT, ref TEXT, evidence TEXT, state TEXT, PRIMARY KEY(account,ref)
  )`);
  const hash = (...parts) => createHmac('sha256',secret).update(JSON.stringify(parts)).digest('hex');
  const account = hash(owner);
  const lookup = ref => db.prepare('SELECT * FROM contacts WHERE account=? AND ref=?').get(account,ref);
  return {
    ref: (chat,sender) => hash(owner,chat,sender),
    active: ref => lookup(ref)?.state==='active',
    observe(ref,id) {
      const row=lookup(ref);
      if(row && row.state!=='collecting') return;
      const ids=new Set(JSON.parse(row?.evidence || '[]'));
      ids.add(hash(ref,id));
      db.prepare('INSERT OR REPLACE INTO contacts VALUES (?,?,?,?)')
        .run(account,ref,JSON.stringify([...ids]),ids.size>=3?'pending':'collecting');
    },
    list() {
      return db.prepare("SELECT ref,state FROM contacts WHERE account=? AND state IN ('pending','active')").all(account);
    },
    change(ref,state) {
      if(!['active','dismissed'].includes(state)) return false;
      return !!db.prepare('UPDATE contacts SET state=? WHERE account=? AND ref=? AND state=?')
        .run(state,account,ref,state==='active'?'pending':lookup(ref)?.state==='active'?'active':'pending').changes;
    },
    close:()=>db.close()
  };
}
