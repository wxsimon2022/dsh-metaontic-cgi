// Local, session-owned draft checkpoints. Never store approvals, API keys,
// provider responses or media here. Prepared projects remain authoritative.
import {mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,statSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const OWNER=/^[a-f0-9]{64}$/;
const KINDS=new Set(['brief','draft','reference']);
const MAX_BYTES=5*1024*1024,TTL=24*60*60*1000;
export function createCreationCheckpoints(root,{now=Date.now}={}){
  const dir=join(root,'creation-runtime');
  const path=(kind,owner)=>{
    if(!KINDS.has(kind)||!OWNER.test(owner))throw Error('无效创作检查点');
    return join(dir,owner+'.'+kind+'.json');
  };
  function load(kind,owner){
    const file=path(kind,owner);
    try{
      if(statSync(file).size>MAX_BYTES)return null;
      const bytes=readFileSync(file);
      if(bytes.length>MAX_BYTES)return null;
      const value=JSON.parse(bytes);
      if(value.version!==1||value.owner!==owner||value.kind!==kind||!Number.isSafeInteger(value.at)||now()-value.at>=TTL||value.at>now())return null;
      return value.data;
    }catch{return null;}
  }
  let lastPrune=0;
  function prune(){
    if(now()-lastPrune<TTL)return;lastPrune=now();
    try{for(const name of readdirSync(dir)){
      if(!/^[a-f0-9]{64}\.(brief|draft|reference)\.json$/.test(name))continue;
      const file=join(dir,name);
      try{if(now()-statSync(file).mtimeMs>TTL*2)rmSync(file,{force:true});}catch{}
    }}catch{}
  }
  function save(kind,owner,data){
    const file=path(kind,owner),tmp=file+'.'+randomUUID()+'.tmp';
    const body=JSON.stringify({version:1,owner,kind,at:now(),data});
    if(Buffer.byteLength(body)>MAX_BYTES)throw Error('本地创作检查点超限');
    mkdirSync(dir,{recursive:true,mode:0o700});prune();
    try{writeFileSync(tmp,body,{flag:'wx',mode:0o600});renameSync(tmp,file);}
    finally{rmSync(tmp,{force:true});}
  }
  return {load,save};
}
