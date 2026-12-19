const el = selector => document.querySelector(selector);
const buttons = [...document.querySelectorAll('.tabs button')];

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
    syncRules(s);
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
const scopes={all:'All chats',personal:'Direct chats',group:'Groups',muted_or_archived:'Muted or archived'};
const levels={normal:'Normal',critical:'Critical'};
let view, data={rules:[],contacts:[],recent:[]}, saving=false;
function options(select,items,selected){
  select.replaceChildren();
  for(const [value,label] of Object.entries(items)) select.add(new Option(label,value,false,value===selected));
  return select;
}
function route(){
  const hash=location.hash;
  view=({'#rules':'keyword','#contacts':'contact','#learned':'learned'})[hash];
  el('#monitor').hidden=!!view;
  el('#settings').hidden=!view;
  for(const a of document.querySelectorAll('nav a,.menu a')){
    a.classList.toggle('current',a.hash===(view?hash:'#monitor') || (view && a.closest('nav') && a.hash==='#rules'));
  }
  if(!view) return;
  const contact=view==='contact', learned=view==='learned';
  el('#ruleTitle').textContent=learned?'Learned preferences':contact?'Add a priority contact':'Add a keyword';
  el('#ruleHint').textContent=learned?
    'Three quick quoted replies to the same sender in a muted or archived group suggest a priority. Match the group code in Activity before approving. Forget clears the evidence so learning can restart.':
    contact?'Choose a recent sender by their Activity code or enter a number with country code. Some WhatsApp accounts only provide a sender ID. Use recent senders in that case.':
    'Enter a word or phrase. Matching ignores capitalization and runs locally before model classification.';
  el('#create').hidden=learned;
  el('#recentLabel').hidden=!contact;
  el('#valueTitle').textContent=contact?'Phone with country code':'Keyword or phrase';
  el('#value').placeholder=contact?'+1 202 555 0103':'e.g. project review';
  el('#value').value='';
  el('#recent').value='';
  selectRecent();
  options(el('#level'),levels,contact?'critical':'normal');
  options(el('#scope'),scopes,contact?'muted_or_archived':'all');
  el('#feedback').textContent='';
  el('#listTitle').textContent=learned?'Contact suggestions':contact?'Priority contacts':'Keywords';
  renderRules();
}
function selectRecent(){
  const selected=view==='contact' && !!el('#recent').value;
  el('#valueLabel').hidden=selected;
  el('#value').disabled=selected;
}
function syncRules(s){
  const next={rules:s.rules,contacts:s.contacts,recent:s.recent,online:s.connection==='Connected'};
  const changed=JSON.stringify({...next,recent:null})!==JSON.stringify({...data,recent:null});
  if(JSON.stringify(next.recent)!==JSON.stringify(data.recent)||!el('#recent').options.length){
    options(el('#recent'),{'':'Enter phone number',...Object.fromEntries(next.recent)},el('#recent').value);
    selectRecent();
  }
  data=next;
  if(changed && view) renderRules();
}
async function save(item){
  if(saving) return;
  saving=true;
  const status=el('#feedback');
  status.textContent='Saving…';
  status.className='';
  try{
    await request('rules',JSON.stringify(item));
    if(item.action==='add'){
      el('#value').value='';
      el('#recent').value='';
      selectRecent();
    }
    await refresh();
    status.textContent='Saved locally. Applies to new messages.';
  }catch{
    status.className='critical';
    status.textContent='Could not save. Check for duplicate rules, invalid input or a disconnected account.';
    renderRules();
  }finally{saving=false;}
}
function renderRules(){
  const learned=view==='learned';
  const items=learned?data.contacts:data.rules.filter(r=>r.kind===view);
  el('#nk').textContent=data.rules.filter(r=>r.kind==='keyword').length;
  el('#nc').textContent=data.rules.filter(r=>r.kind==='contact').length;
  el('#nl').textContent=data.contacts.length;
  el('#total').textContent=items.length+' TOTAL';
  const list=el('#ruleList');
  list.replaceChildren();
  if(!items.length) add(list,'p',learned?(data.online?'No suggestions yet.':'Connect WhatsApp on the monitor to manage this account’s preferences.'):'No saved contacts yet.');
  for(const r of items){
    const row=add(list,'div','','rule');
    const intro=add(row,'div','');
    const name=learned?'Group code '+r.ref.slice(0,8):r.label;
    add(intro,'strong',name);
    const active=learned?r.state==='active':r.enabled;
    add(intro,'small',learned?r.state:active?'Active':'Paused',active?'':'muted');
    const level=options(add(row,'select',''),levels,r.priority);
    level.setAttribute('aria-label','Priority for '+name);
    const button=(title,fn)=>{
      const b=add(row,'button',title,'secondary');
      b.onclick=fn;
    };
    if(learned){
      const act=action=>save({kind:view,ref:r.ref,priority:level.value,action});
      if(active) level.onchange=()=>act('active');
      if(!active) button(r.state==='dismissed'?'Restore':'Approve',()=>act('active'));
      if(r.state!=='dismissed') button(active?'Undo':'Dismiss',()=>act('dismissed'));
      button('Forget',()=>{if(confirm('Forget this preference and its evidence?'))act('forget');});
    }else{
      const scope=options(add(row,'select',''),scopes,r.chatScope);
      scope.setAttribute('aria-label','Scope for '+name);
      const update=enabled=>save({id:r.id,action:'update',priority:level.value,chatScope:scope.value,enabled});
      level.onchange=scope.onchange=()=>update(active);
      button(active?'Pause':'Enable',()=>update(!active));
      if(!r.builtin) button('Remove',()=>{if(confirm('Remove this rule?'))save({action:'remove',id:r.id});});
    }
  }
}
el('#recent').onchange=selectRecent;
el('#create').onsubmit=e=>{
  e.preventDefault();
  save({kind:view,action:'add',value:el('#recent').value||el('#value').value,
    priority:el('#level').value,chatScope:el('#scope').value});
};
window.addEventListener('hashchange',route);
route();

render();
refresh();
setInterval(refresh,1800);
