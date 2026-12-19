import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const path = name => fileURLToPath(new URL(name,import.meta.url));

// One offline worker per portal. No listening port or cross-message substitutions.
export function startDetector() {
  const python=path('../../.local/pii/Scripts/python.exe');
  if(!existsSync(python) || !existsSync(path('../../.local/gliner/pytorch_model.bin'))) {
    return {status:'Unavailable',mask:async()=>null};
  }
  const worker=spawn(python,[path('pii_worker.py')],{
    windowsHide:true,stdio:['pipe','pipe','ignore'],
    env:{...process.env,PYTHONHASHSEED:'0',PYTHONNOUSERSITE:'1'}
  });
  const api={status:'Starting',mask};
  let waiting;
  function fail(){
    if(api.status==='Unavailable') return;
    api.status='Unavailable';
    if(waiting) waiting(null);
    worker.kill();
  }
  worker.on('error',fail);
  worker.stdin.on('error',fail);
  worker.on('exit',fail);
  createInterface({input:worker.stdout}).on('line',line=>{
    try {
      const response=JSON.parse(line);
      if(api.status==='Starting' && response?.ready===true) api.status='Ready';
      else if(waiting) waiting(typeof response==='string'?response:null);
      else fail();
    } catch { fail(); }
  });
  async function mask(text){
    if(api.status!=='Ready'||waiting||text.length>600) return null;
    return new Promise(resolve=>{
      const timer=setTimeout(fail,12000);
      waiting=value=>{clearTimeout(timer);waiting=undefined;resolve(value);};
      worker.stdin.write(JSON.stringify(text)+'\n');
    });
  }
  return api;
}
