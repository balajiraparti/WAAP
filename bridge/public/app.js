const $=s=>document.querySelector(s);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cap=s=>s[0].toUpperCase()+s.slice(1);
const routes=['monitor','rules','contacts','learned','connection','test'];
const scopes={all:'All chats',personal:'Direct chats',group:'Groups',muted_or_archived:'Muted or archived'};
const levels={normal:'Normal',critical:'Critical'};
const presets=['Interview starts in 20 minutes','Application deadline tomorrow','OTP 123456','No deadline this week'];
let state={connection:'Checking',rows:[],rules:[],contacts:[],recent:[]};
let page=0,tab=0,filter=0,chosen=null,selected=null,detail=false,result=null,busy=false,online=false,revision=0;
const linked=()=>state.connection==='Connected';
const stopping=()=>linked()||['Scan QR','Connecting'].includes(state.connection);

async function request(path,body){
  const res=await fetch('/'+path,{method:body===undefined?'GET':'POST',headers:{'X-WAAP':'portal'},body});
  if(!res.ok) throw Error(res.status===400?'Check the value and look for duplicate rules.':'Request failed. Check the portal and n8n connection.');
  return res.json();
}
function button(label,action,cls='',value=''){
  return '<button type="button" data-act="'+action+'" data-value="'+esc(value)+'" class="'+cls+'">'+label+'</button>';
}
function facts(obj){
  return '<dl>'+Object.entries(obj).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>';
}
function tabs(items,n,action,extra=''){
  return '<div class="tabs">'+items.map((label,i)=>button(label,action,i===n?'on':'',i)).join('')+extra+'</div>';
}
function wrap(list,panel,fixed=false){
  return '<div class="grid '+(fixed?'fixed':detail?'detail':'')+'"><section>'+list+'</section><aside>'+button('← Back','back','back')+panel+'</aside></div>';
}
function play(){
  const f=$('.flow');
  if(!f?.offsetWidth || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  f.querySelector('.cursor')?.remove();
  const dot=document.createElement('i');
  dot.className='cursor';
  f.append(dot);
  const frames=[...f.querySelectorAll('span')].map(s=>({left:s.offsetLeft-2+'px'}));
  dot.animate(frames,{duration:120*(frames.length-1),easing:'linear'}).onfinish=()=>dot.remove();
}
const time=r=>new Date(r.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false});
const source=r=>r.demo?'Test preview':r.chat;
const level=r=>['Blocked','Error'].includes(r.category)?r.category:r.severity==='none'?'Routine':cap(r.severity||'unknown');
function pathFor(r){
  const start=r.demo?'Test':'Received';
  if(r.category==='Blocked')return [start,'Privacy block'];
  if(r.category==='Error')return [start,'Workflow failed'];
  const end=r.demo?'Preview':r.status==='Submitted to self'?'Submitted':r.status==='Send unconfirmed'?'Unconfirmed':'No alert';
  if(r.category==='Deletion')return [start,'Deletion',end];
  if(r.classifier?.startsWith('FreeModel'))return [start,'Masked','GPT',end];
  return [start,r.classifier==='Local fallback'?'Fallback':'Local rules',end];
}
function inspect(r){
  if(!r)return '<h3>Select an event</h3><p class="quiet">Its decision and message path will appear here.</p>';
  const steps=pathFor(r);
  const note=r.status==='Submitted to self'?'Submitted to Message Yourself. Phone delivery is unconfirmed.':
    r.status==='Send unconfirmed'?'No automatic retry to avoid a duplicate.':'Nothing sent to WhatsApp.';
  return '<div class="bar"><small>'+esc(source(r))+' · '+time(r)+'</small><b class="'+(r.severity==='critical'?'red':'blue')+'">'+esc(level(r))+'</b></div>'+
    '<h2>'+esc(r.category)+'</h2><p class="excerpt">'+esc(r.alert||r.text)+'</p>'+
    '<div class="trace"><div class="bar"><strong>Message path</strong>'+button('↻ Replay','play','blue')+'</div>'+
    '<div class="flow '+(r.category==='Blocked'?'block':'')+'">'+steps.map(s=>'<span>'+s+'</span>').join('')+'</div></div>'+
    facts({Sender:r.sender,Decision:r.classifier||'Unavailable',Outcome:r.status})+
    '<p class="quiet">'+note+'</p>'+(page===0?button('Review rules →','go','blue',r.category==='VIP'?'contacts':'rules'):'');
}
function monitor(){
  const rows=state.rows.filter(r=>filter===0||(filter===1?r.alert:!r.demo));
  const event=rows.find(r=>r.id===chosen)||rows[0];
  if(!event)detail=false;
  const list=rows.map(r=>button('<time>'+time(r)+'</time><span><b>'+esc(r.category==='Blocked'?'Sensitive content blocked':r.text||r.category)+'</b><small>'+
    esc(source(r)+' · '+r.category+' · '+r.status)+'</small></span><span class="level '+(r.severity==='critical'?'red':'quiet')+'">'+esc(level(r))+'</span>',
    'event','row '+(r===event?'sel ':'')+(r.severity==='critical'?'critical':''),r.id)).join('');
  const empty='<div class="pad"><h3>'+(!state.rows.length?'Waiting for messages':'No matching events')+'</h3><div class="actions">'+
    (!linked()?button('Connect WhatsApp','go','btn','connection'):'')+button('Try a preview','go','blue','test')+'</div></div>';
  return wrap(tabs(['All','Alerts','Live only'],filter,'filter',button('Clear','clear','push quiet'))+(list||empty),inspect(event));
}
function options(entries,value){
  return entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(v)+'</option>').join('');
}
const entries=()=>tab===2?state.contacts:state.rules.filter(r=>r.kind===(tab?'contact':'keyword'));
const key=r=>r.id||r.ref;
const label=r=>r.label||'Group code '+r.ref.slice(0,8);
const currentRule=()=>selected===null?entries()[0]:entries().find(r=>key(r)===selected);
function editor(){
  const rows=entries(),r=currentRule(),learn=tab===2;
  if(r)selected=key(r);
  const list=tabs(['Keywords','Contacts','Learned'],tab,'kind')+rows.map(v=>button(
    '<span><b>'+esc(label(v))+'</b><small>'+scopes[v.chatScope||'muted_or_archived']+' · '+(learn?cap(v.state):v.enabled?'Active':'Paused')+'</small></span>'+
    '<span class="level">'+cap(v.priority)+'</span>','edit','row '+(v===r?'sel':''),key(v))).join('');
  const help=learn?(!linked()?'Connect WhatsApp to manage learned preferences.':'Three quick quoted replies to one sender in a muted or archived group can suggest a priority.'):
    'No saved rules here. Choose Add rule to get started.';
  const body=list+(rows.length?'':'<p class="pad">'+help+'</p>');
  if(!r&&learn)return wrap(body,'<h3>Learned preferences</h3><p class="quiet">Suggestions only change your priorities after you approve them.</p>'+(!linked()?button('Connect WhatsApp','go','blue','connection'):''));
  let panel='<small>'+(learn?'Learned preference':r?'Edit rule':'New rule')+'</small><h2>'+esc(r?label(r):tab?'Priority contact':'Keyword or phrase')+'</h2>';
  if(learn)panel+='<p class="quiet">Check this group code in Activity. Forget removes the evidence and allows suggestions to restart.</p>';
  else if(!r&&tab)panel+='<label>Recent senders<select id="recent">'+options([['','Enter phone number'],...state.recent],'')+'</select></label>'+
    '<label>Phone with country code<input id="term" type="tel" autocomplete="off" maxlength="64" placeholder="+1 202 555 0103"></label><p class="quiet">If WhatsApp hides a number, choose the sender code from Activity.</p>';
  else if(!tab&&!r?.builtin)panel+='<label>Keyword or phrase<input id="term" maxlength="64" value="'+esc(r?.label||'')+'" placeholder="e.g. lab review"></label>';
  panel+='<label>Minimum priority<select id="level">'+options(Object.entries(levels),r?.priority||(tab?'critical':'normal'))+'</select></label>';
  if(!learn)panel+='<label>Apply in<select id="scope">'+options(Object.entries(scopes),r?.chatScope||(tab?'muted_or_archived':'all'))+'</select></label>';
  panel+='<p class="quiet">Privacy blocks come first. Other rules and GPT can raise priority.'+(learn?'':' Manual rules apply across accounts on this portal.')+'</p><div class="actions">'+
    button(learn?(r.state==='active'?'Save priority':r.state==='pending'?'Approve':'Restore'):r?'Save changes':'Add rule','save','primary')+
    (r&&r.state!=='dismissed'?button(learn?(r.state==='active'?'Undo':'Dismiss'):r.enabled?'Pause':'Enable','toggle'):'')+
    (r&&!r.builtin?button(learn?'Forget':'Remove','remove','red'):'')+button('Cancel','cancel')+'</div>';
  return wrap(body,panel);
}
function pairing(){
  const qr=state.connection==='Scan QR'&&state.qr;
  const title=linked()?'WhatsApp connected':qr?'Link WhatsApp':state.connection;
  return wrap('<div class="pad"><h2>'+esc(title)+'</h2><p>Matching alerts go only to Message Yourself.</p>'+
    (qr?'<img class="qr" alt="Private WhatsApp pairing code" src="'+esc(qr)+'"><p>On your phone open Linked devices, choose Link a device and scan this code.</p>':'')+
    '<p class="quiet notice">Baileys is unofficial. Linking can lead to account restrictions. Keep pairing codes private. Eligible masked text goes to FreeModel. Detection can miss private details.</p>'+
    '<div class="actions">'+button(linked()?'Stop monitoring':stopping()?'Cancel pairing':'Connect WhatsApp','connection','primary')+'</div>'+
    '<p class="quiet notice">Closing this tab leaves monitoring running. Stop monitoring clears activity and keeps your saved link.</p></div>',
    '<h3>Local services</h3>'+facts({WhatsApp:state.connection,n8n:state.workflow,'PII detector':state.detector,Classifier:'FreeModel · GPT-6 Luna',Destination:'Message Yourself'})+
    '<p class="quiet">The portal masks previews. Live alerts include original text in your self-chat.</p>',true);
}
function testView(){
  return wrap('<div class="pad"><h3>Preview only</h3><label>Fictional message<textarea rows="4" maxlength="500" id="sample" placeholder="Type a test message"></textarea></label>'+
    button('Run preview','test','primary')+'<p class="quiet notice">Tests use a muted sample group and the real workflow. FreeModel receives eligible masked text. Use fictional details only. Nothing is sent to WhatsApp.</p><div class="actions">'+
    ['Urgent','Deadline','Blocked','Negation'].map((v,i)=>button(v,'preset','btn',i)).join('')+'</div></div>',
    result?inspect(result):'<h3>Waiting for a preview</h3><p class="quiet">Choose a sample or type a message to trace its decision.</p>',true);
}
function message(text='',error=false){
  const target=$('#notice');
  target.textContent=text;
  target.className=error?'red':'blue';
}
function render(){
  document.querySelectorAll('[data-go]').forEach(b=>b.classList.toggle('on',+b.dataset.go===(page===3?0:page)));
  const action=page===0?button('Run test','go','primary','test'):page===1&&tab!==2?button('+ Add rule','edit','primary','new'):button('Back to monitor','go','btn','monitor');
  $('main').innerHTML='<div class="bar title"><h1>'+['Activity','Alert rules','Connection','Run test'][page]+'</h1>'+action+'</div><p id="notice" role="status"></p>'+[monitor,editor,pairing,testView][page]();
  play();
}
function route(){
  const index=Math.max(0,routes.indexOf(location.hash.slice(1)));
  page=[0,1,1,1,2,3][index];
  tab=page===1?index-1:0;
  selected=null; detail=false; result=null;
  render();
}
function go(hash){
  if(location.hash==='#'+hash)route();
  else location.hash=hash;
}
async function refresh(force=false){
  const id=++revision;
  try{
    const next=await request('state');
    if(id!==revision)return;
    const previous=state;
    const reconnect=!online;
    state=next;
    online=true;
    $('.status').textContent='WhatsApp · '+state.connection;
    $('.status').classList.toggle('offline',!linked());
    $('#health').textContent='n8n · '+state.workflow+'  /  PII · '+state.detector+'  /  Last 50 events';
    const changed=key=>JSON.stringify(previous[key])!==JSON.stringify(state[key]);
    const disconnected=previous.connection==='Connected'&&!linked();
    if(page===1&&selected!=='new'&&!currentRule())selected=null;
    if(disconnected){result=null;chosen=null;detail=false}
    if(force||reconnect||disconnected||(page===0&&changed('rows'))||
      (page===2&&['connection','qr','detector','workflow'].some(changed))||
      (page===1&&tab===2&&(changed('contacts')||changed('connection'))))render();
    else if(page===1&&$('#recent')&&changed('recent')){
      const picker=$('#recent');
      picker.innerHTML=options([['','Enter phone number'],...state.recent],picker.value);
      $('#term').disabled=!!picker.value;
    }
  }catch{
    if(id!==revision)return;
    online=false;
    $('.status').textContent='Portal offline';
    $('.status').classList.add('offline');
    $('#health').textContent='Waiting for local portal';
    state.qr='';$('.qr')?.remove();
  }
}
async function save(action){
  const r=currentRule(),learn=tab===2,remove=action==='remove',toggle=action==='toggle';
  if(remove&&!confirm(learn?'Forget this preference and its evidence?':'Remove this rule?'))return;
  const item={kind:learn?'learned':tab?'contact':'keyword',priority:$('#level').value};
  if(learn){
    item.ref=r.ref;
    item.action=remove?'forget':toggle?'dismissed':'active';
  }else{
    item.action=remove?'remove':r?'update':'add';
    item.id=r?.id;
    item.chatScope=$('#scope').value;
    item.enabled=toggle?!r.enabled:r?.enabled??true;
    if(toggle){item.priority=r.priority;item.chatScope=r.chatScope}
    else if(!remove)item.value=$('#recent')?.value||$('#term')?.value;
  }
  await request('rules',JSON.stringify(item));
  if(!r||remove){selected=null;detail=false}
  await refresh(true);
  message('Saved locally. Applies to new messages.');
}
async function act(action,value){
  switch(action){
    case 'go': return go(value);
    case 'kind': return go(routes[+value+1]);
    case 'filter': filter=+value;chosen=null;detail=false;break;
    case 'event': chosen=value;detail=true;break;
    case 'edit': selected=value;detail=true;break;
    case 'cancel': selected=null;detail=false;break;
    case 'back': detail=false;break;
    case 'play': return play();
    case 'preset': $('#sample').value=presets[value];$('#sample').focus();return;
    case 'save':case 'toggle':case 'remove':return save(action);
    case 'test':{
      const text=$('#sample').value.trim();
      if(!text)return message('Enter a fictional message first.',true);
      message('Classifying preview…');
      const response=await request('demo',text);
      if(page!==3)return;
      result=response.row;
      state.rows=[result,...state.rows.filter(r=>r.id!==result.id)].slice(0,50);
      chosen=null;filter=0;
      break;
    }
    case 'connection':case 'clear':
      await request(action==='clear'?'clear':stopping()?'stop':'connect','');
      result=null;chosen=null;
      return refresh(true);
    default:return;
  }
  render();
  if(matchMedia('(max-width:900px)').matches)window.scrollTo(0,0);
}
document.addEventListener('change',e=>{
  if(e.target.id==='recent')$('#term').disabled=!!e.target.value;
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(!b||busy)return;
  if(b.dataset.go)return go(['monitor','rules','connection'][b.dataset.go]);
  revision++;
  busy=true;
  b.disabled=true;
  try{await act(b.dataset.act,b.dataset.value)}
  catch(error){message(error.message,true)}
  finally{busy=false;b.disabled=false}
});
window.addEventListener('hashchange',route);
route();
refresh();
setInterval(()=>{if(!busy)refresh()},1800);
