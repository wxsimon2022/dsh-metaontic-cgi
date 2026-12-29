import {mkdir,readFile,writeFile,rename,rm,readdir,stat,open} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir,hostname} from 'node:os';
import {randomUUID} from 'node:crypto';
import {hash} from '../../providers/seedance/config.js';
export function sessionOwner(exec){
  const session=exec?.agent?.session;
  const id=session?.id??session?.header?.id;
  if(typeof id!=='string'||!id)throw Error('制作任务需要可识别的 DSH 会话');
  return hash('metaontic-cgi-session:'+id);
}
function valid(id){if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw Error('无效项目 ID');return id;}
export function createStore(root=join(homedir(),'.dsh','metaontic-cgi')){
  const projects=join(root,'projects');
  const pathFor=id=>join(projects,valid(id)+'.json');
  async function read(id,owner){
    let p;
    try{p=JSON.parse(await readFile(pathFor(id),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}
    if(p.schemaVersion!==1||p.id!==id||p.owner!==owner)throw Error('当前会话不存在该项目或项目记录损坏');
    return p;
  }
  async function write(p){
    await mkdir(projects,{recursive:true,mode:0o700});
    const file=pathFor(p.id),temp=file+'.'+randomUUID()+'.tmp';
    let handle;
    try{
      handle=await open(temp,'wx',0o600);await handle.writeFile(JSON.stringify(p,null,2));await handle.sync();await handle.close();handle=null;
      await rename(temp,file);
      if(process.platform!=='win32'){const directory=await open(projects,'r');try{await directory.sync();}finally{await directory.close();}}
    }finally{if(handle)await handle.close().catch(()=>{});await rm(temp,{force:true}).catch(()=>{});}
  }
  async function lock(id,fn){
    await mkdir(projects,{recursive:true,mode:0o700});
    const lockPath=join(projects,valid(id)+'.lock');
    const recoveryPath=lockPath+'.recovery';
    async function stale(){
      try{
        const meta=JSON.parse(await readFile(join(lockPath,'owner.json'),'utf8'));
        if(meta.host!==hostname()||!Number.isSafeInteger(meta.pid)||meta.pid<=0)return false;
        try{process.kill(meta.pid,0);return false;}catch(e){return e.code==='ESRCH';}
      }catch{return false;}
    }
    async function acquire(){
      try{await mkdir(lockPath,{mode:0o700});return;}catch(e){if(e.code!=='EEXIST')throw e;}
      if(!await stale())throw Error('项目操作锁已存在；当前操作仍在进行或锁归属未知，禁止重复提交');
      // Serialize stale-lock cleanup; only remove a lock whose same-host PID is proven absent.
      try{await mkdir(recoveryPath,{mode:0o700});}catch{throw Error('项目恢复操作正在进行或恢复锁状态未知');}
      try{if(!await stale())throw Error('项目锁状态已变化');await rm(lockPath,{recursive:true,force:true});}
      finally{await rm(recoveryPath,{recursive:true,force:true});}
      try{await mkdir(lockPath,{mode:0o700});}catch{throw Error('项目已有其他操作正在进行');}
    }
    await acquire();
    try{
      await writeFile(join(lockPath,'owner.json'),JSON.stringify({host:hostname(),pid:process.pid}),{flag:'wx',mode:0o600});
      return await fn();
    }finally{await rm(lockPath,{recursive:true,force:true});}
  }
  // Metadata-only index. Re-check directory entries and file identity on
  // every task collision check so other DSH processes are not ignored.
  const taskIndex=new Map();
  async function taskConflict(owner,projectId,segmentId,taskId){
    let files;try{files=await readdir(projects);}catch(e){if(e.code==='ENOENT')return false;throw e;}
    const validFiles=new Set(files.filter(x=>/^[a-f0-9]{64}\.json$/.test(x)));
    for(const key of taskIndex.keys())if(!validFiles.has(key))taskIndex.delete(key);
    for(const name of validFiles){
      const file=join(projects,name);let info;
      try{info=await stat(file);}catch(e){if(e.code==='ENOENT')continue;throw e;}
      const stamp=[info.ino,info.size,info.mtimeMs,info.ctimeMs].join(':');
      let cached=taskIndex.get(name);
      if(cached?.stamp!==stamp){
        try{
          const value=JSON.parse(await readFile(file,'utf8'));
          if(value.schemaVersion!==1||value.id!==name.slice(0,-5)||typeof value.owner!=='string')continue;
          const bindings=Object.entries(value.jobs??{}).filter(([,j])=>typeof j?.taskId==='string').map(([segment,j])=>[segment,j.taskId]);
          cached={stamp,owner:value.owner,id:value.id,bindings};
          if(taskIndex.size>=1024)taskIndex.delete(taskIndex.keys().next().value);
          taskIndex.set(name,cached);
        }catch{continue;}
      }
      if(cached.owner===owner&&cached.bindings.some(([segment,task])=>task===taskId&&(cached.id!==projectId||segment!==segmentId)))return true;
    }
    return false;
  }
  async function list(owner){
    let files;try{files=await readdir(projects);}catch(e){if(e.code==='ENOENT')return [];throw e;}
    const found=[];
    for(const f of files.filter(x=>/^[a-f0-9]{64}\.json$/.test(x))){
      try{const p=await read(f.slice(0,-5),owner);if(p)found.push(p);}catch{/* 不披露其他会话或损坏项目 */}
    }
    return found.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  }
  async function pendingMonitors(limit=4){
    // Discover only explicitly requested background tasks, with a 24h recovery
    // window and bounded disk scan. No user assets or URLs leave the store.
    let files;try{files=await readdir(projects);}catch(e){if(e.code==='ENOENT')return [];throw e;}
    const candidates=[];
    for(const name of files.filter(x=>/^[a-f0-9]{64}\.json$/.test(x))){
      try{const file=join(projects,name),m=await stat(file);if(m.isFile()&&m.size<=8*1024*1024)candidates.push({file,mtime:m.mtimeMs,name});}catch{}
    }
    const out=[];
    for(const f of candidates.sort((a,b)=>b.mtime-a.mtime).slice(0,128)){
      try{
        const p=JSON.parse(await readFile(f.file,'utf8'));
        if(p.schemaVersion!==1||p.id!==f.name.slice(0,-5)||! /^[a-f0-9]{64}$/.test(p.owner))continue;
        for(const [segmentId,j] of Object.entries(p.jobs??{})){
          const since=Date.parse(j.monitorRequestedAt??'');
          if(!Number.isFinite(since)||since>Date.now()||Date.now()-since>86400000||!j.taskId||
            !(['queued','running'].includes(j.state)||j.state==='succeeded'&&!j.localPath))continue;
          out.push({owner:p.owner,projectId:p.id,segmentId,taskId:j.taskId});
          if(out.length>=Math.max(1,Math.min(32,limit)))return out;
        }
      }catch{}
    }
    return out;
  }
  function outputPath(id,segmentId){
    if(typeof segmentId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(segmentId))throw Error('非法生成段 ID');
    return join(root,'outputs',valid(id),segmentId+'.mp4');
  }
  async function hasOutput(file,expectedBytes){
    let handle;try{
      const info=await stat(file);if(!info.isFile()||info.size<12||(expectedBytes!=null&&info.size!==expectedBytes))return false;
      handle=await open(file,'r');const header=Buffer.alloc(12);const {bytesRead}=await handle.read(header,0,12,0);
      return bytesRead===12&&header.toString('ascii',4,8)==='ftyp';
    }catch{return false;}finally{if(handle)await handle.close().catch(()=>{});}
  }
  return {root,read,write,lock,list,taskConflict,pendingMonitors,outputPath,hasOutput,previewPath:(id,key)=>join(root,'outputs',valid(id),'reference-preview-'+valid(key).slice(0,24)+'.html')};
}
