$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
node scripts/workflows.mjs --prepare-import
if ($LASTEXITCODE) { throw 'Table mapping failed' }
@'
const fs=require('node:fs'), crypto=require('node:crypto');
const file='.local/portal-auth.json';
if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify({id:crypto.randomBytes(8).toString('hex'),secret:crypto.randomBytes(32).toString('hex')}),{mode:0o600,flag:'wx'});
const {id,secret}=require('./'+file);
const name='WAAP local portal';
const w=require('./.local/waap-import.json').find(w=>w.id==='WaapPortalFlow01');
w.nodes[0].credentials={httpHeaderAuth:{id,name}};
w.nodes[0].webhookId=w.nodes[0].id;
const modelAuth={id:'WaapFreeModel001',name:'WAAP FreeModel'};
w.nodes.find(n=>n.name==='Classify with FreeModel').credentials={httpHeaderAuth:modelAuth};
const creds=[{id,name,type:'httpHeaderAuth',data:{name:'x-waaa-secret',value:secret}}];
const nvAuth={id:'WaapNvidiaAuth01',name:'WAAP NVIDIA'};
w.nodes.find(n=>n.name==='NVIDIA Nemotron').credentials={httpHeaderAuth:nvAuth};
const nvKey=(process.env.NVIDIA_API_KEY || require('node:util').parseEnv(fs.readFileSync('.env','utf8')).NVIDIA_API_KEY)?.trim();
if(nvKey){
  creds.push({...nvAuth,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+nvKey}});
}
if(process.env.FREEMODEL_API_KEY){
  creds.push({...modelAuth,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+process.env.FREEMODEL_API_KEY.trim()}});
}
fs.writeFileSync('.local/portal-flow.json',JSON.stringify([w]));
process.stdout.write(JSON.stringify(creds));
'@ | node | docker compose exec -T n8n sh -c 'set -eu; umask 077; file=$(mktemp); trap "unlink $file" EXIT; cat > "$file"; n8n import:credentials --input="$file"'
if ($LASTEXITCODE) { throw 'Credential import failed' }
docker compose cp .local/portal-flow.json n8n:/tmp/waap-portal.json
if ($LASTEXITCODE) { throw 'Copy failed' }
docker compose exec -T n8n n8n import:workflow --input=/tmp/waap-portal.json
if ($LASTEXITCODE) { throw 'Workflow import failed' }
docker compose exec -T n8n n8n publish:workflow --id=WaapPortalFlow01
if ($LASTEXITCODE) { throw 'Publish failed' }
docker compose restart n8n
docker compose up -d --wait
