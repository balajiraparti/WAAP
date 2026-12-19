const el = selector => document.querySelector(selector);
const buttons = [...document.querySelectorAll('.tabs button')];
let contacts = [];
let tab = 0, rows = [], connected = false, busy = false;
async function request(path, body) {
  const response = await fetch('/'+path, { headers: {'X-WAAP':'portal'}, method:body===undefined?'GET':'POST', body });
  if (!response.ok) throw Error('Request failed');
  return response.json();
}
function add(parent, tag, text, className='') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}
function render() {
  const list = el('#rows');
  list.replaceChildren();
  const visible = rows.filter(r => tab===0 || (tab===1 ? r.alert : !r.demo));
  el('#count').textContent = visible.length;
  if (!visible.length) {
    const box = add(list,'div','','empty');
    add(box,'i','≋');
    add(box,'strong', ['Waiting for messages','No matching alerts','No live messages yet'][tab]);
    add(box,'p',tab===2?'Connect a phone to see incoming texts.':'Run a test or connect WhatsApp to see decisions here.');
  }
  for (const row of visible) {
    const box = add(list,'div','','row');
    const line = add(box,'div','','bar');
    add(line,'strong',row.chat+' · '+row.sender);
    add(line,'small',row.category+' / '+(row.severity || 'unknown'),row.severity);
    add(box,'p',row.alert || row.text);
    add(box,'small',[row.demo?'TEST':'LIVE',new Date(row.time).toLocaleTimeString(),row.classifier,row.status].filter(Boolean).join(' · '));
  }
}
function pill(selector, label, ok) {
  el(selector).textContent = label;
  el(selector).classList.toggle('ok',ok);
}
async function refresh() {
  try {
    const s = await request('state');
    if(JSON.stringify(contacts)!==JSON.stringify(s.contacts)){
      contacts=s.contacts;
      const list=el('#contacts');
      list.replaceChildren();
      for(const {ref,state} of contacts){
        add(list,'p','Contact '+ref.slice(0,8)+' · '+state);
        const action=target=>run('priority/'+ref+'/'+target);
        if(state==='pending') add(list,'button','Approve').onclick=()=>action('active');
        add(list,'button',state==='active'?'Undo priority':'Dismiss').onclick=()=>action('dismissed');
      }
    }
    const online = s.connection==='Connected';
    connected = online || ['Scan QR','Connecting'].includes(s.connection);
    pill('#health','n8n · '+s.workflow+' / PII · '+s.detector,s.workflow==='Connected' && s.detector==='Ready');
    pill('#status',s.connection,online);
    el('#frame').hidden = online;
    const qr=el('#qr');
    qr.hidden=!s.qr;
    if (s.qr && qr.src!==s.qr) qr.src=s.qr;
    if (!s.qr) qr.removeAttribute('src');
    el('#hint').textContent=online ? 'All new direct and group texts pass through the privacy gate. Matching alerts go to your self-chat.' :
      s.qr ? 'On your phone, open WhatsApp → Linked devices → Link a device. Scan this code.' :
      s.connection==='Connecting' ? 'Opening WhatsApp connection…' :
      'Pair a test account to process all incoming direct and group texts through the privacy gate and send matching alerts to yourself.';
    el('#link').disabled=busy;
    el('#link').textContent=online?'Stop monitoring':connected?'Cancel pairing':'Connect WhatsApp';
    if (JSON.stringify(rows)!==JSON.stringify(s.rows)) {rows=s.rows;render();}
  } catch {
    pill('#health','Portal offline',false);
    pill('#status','Unknown',false);
    el('#link').disabled=true;
    el('#qr').hidden=true;
    el('#qr').removeAttribute('src');
  }
}
async function run(path,body='') {
  if (busy) return;
  busy=true;
  el('#link').disabled=el('form button').disabled=true;
  el('#error').textContent='';
  try {await request(path,body);}
  catch {el('#error').textContent='Request failed. Check the portal and local n8n connection.';}
  finally {busy=false;el('form button').disabled=false;await refresh();}
}
el('#link').onclick=()=>run(connected?'stop':'connect');
el('#clear').onclick=()=>run('clear');
el('form').onsubmit=e=>{e.preventDefault();if(el('input').value.trim())run('demo',el('input').value);el('input').value='';};
document.querySelectorAll('.chips button').forEach(b=>b.onclick=()=>{el('input').value=b.textContent;el('input').focus();});
buttons.forEach((b,i)=>b.onclick=()=>{buttons[tab].classList.remove('selected');tab=i;b.classList.add('selected');render();});
render();
refresh();
setInterval(refresh,1800);
