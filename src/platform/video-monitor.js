// Bounded background retrieval of already submitted tasks, including delayed
// artifacts and expired signed URLs. Never submits or re-generates.
import {setTimeout as sleep} from 'node:timers/promises';
import {pendingDelivery,retryableQuery} from '../businesses/video/task-state.js';
export function createVideoMonitor(service,{maxActive=4,intervalMs=5000,maxWaitMs=10*60*1000,pause=sleep,now=Date.now}={}){
  const backlog=new Map();
  let draining=false;
  async function drain(){
    if(draining||closed)return 0;
    draining=true;
    let count=0;
    try{
      while(!closed&&jobs.size<maxActive&&backlog.size){
        const [k,c]=backlog.entries().next().value;
        let retry=false;
        try{
          const view=service.read?await service.read(c.projectId,c.owner):c.view;
          if(backlog.get(k)!==c)continue;
          if(view.segments.find(s=>s.segmentId===c.segmentId)?.taskId!==c.taskId)continue;
          const r=await start(c.projectId,c.segmentId,c.owner,view,{restored:true});
          if(r.status==='capacity'){retry=true;break;}
          if(r.status==='monitoring'&&!r.deduplicated)count++;
        }catch{/* Invalidated task, never submit. */}
        finally{if(!retry&&backlog.get(k)===c)backlog.delete(k);}
      }
    }finally{draining=false;}
    return count;
  }
  const jobs=new Map();let closed=false;
  const key=(owner,id,segment)=>JSON.stringify([owner,id,segment]);
  const state=(owner,id,segment)=>jobs.has(key(owner,id,segment))?'monitoring':'idle';
  async function wait(owner,id,segment,waitMs,waitSignal){
    const completion=jobs.get(key(owner,id,segment))?.completion;
    if(!completion||!waitMs||waitSignal?.aborted)return null;
    // The chat wait can end before the independent download job.
    let timer,release;
    const waiting=new Promise(resolve=>{
      release=()=>resolve(null);
      timer=setTimeout(release,waitMs);
      waitSignal?.addEventListener('abort',release,{once:true});
    });
    try{return await Promise.race([completion,waiting]);}
    finally{
      clearTimeout(timer);
      waitSignal?.removeEventListener('abort',release);
    }
  }
  async function start(id,segment,owner,view,{restored=false,waitMs=0,waitSignal}={}){
    if(closed)throw Error('后台查询已停止，重新打开插件后可查询原任务');
    const k=key(owner,id,segment);
    if(jobs.has(k))return {status:'monitoring',deduplicated:true};
    const task=view.segments.find(s=>s.segmentId===segment);
    if(!pendingDelivery(task))return {status:'not_active'};
    if(jobs.size>=maxActive)return {status:'capacity',notice:'后台查询达到容量，仍可手动查询原任务'};
    const controller=new AbortController(),signal=controller.signal,deadline=now()+maxWaitMs;
    jobs.set(k,controller);
    try{
      if(!restored&&service.markMonitoring&&await service.markMonitoring(id,segment,owner)===false){jobs.delete(k);return {status:'not_active'};}
      if(signal.aborted||closed){jobs.delete(k);return {status:'cancelled'};}
    }catch(e){jobs.delete(k);throw e;}
    const timeout=setTimeout(()=>controller.abort(),maxWaitMs);timeout.unref?.();
    const run=async()=>{
      let latest=view,current=task,attempt=0,transient=0,deliveryFailures=0;
      try{
        while(!signal.aborted&&now()<deadline&&pendingDelivery(current)){
          const error=current.queryError;
          if(error&&!retryableQuery(error))break;
          if(error&&++transient>3)break;
          if(!error)transient=0;
          if(current.state==='succeeded'&&current.resultAvailable&&!error){
            const result=await service.downloadResult(id,segment,owner,{signal});
            // Legacy/mock delivery returns no structured error; production does.
            if(result)latest=result;
            if(!result?.deliveryError||result.deliveryError.code==='MEDIA_NON_PUBLIC')break;
            if(++deliveryFailures>2)break;
            // A stale signed URL is refreshed by a GET of the SAME task.
          }
          const delay=Math.min(intervalMs*4,intervalMs*(1+Math.floor(attempt++/3))*(error||deliveryFailures?2:1));
          await pause(delay,undefined,{signal,ref:false});
          if(signal.aborted||now()>=deadline)break;
          const next=await service.status(id,segment,owner,{signal},{waitSeconds:0});
          current=next.segments.find(s=>s.segmentId===segment);
          if(!current||current.taskId!==task.taskId)break;
          latest=next;
        }
      }catch{/* The original task remains recoverable. No automatic POST. */}
      finally{clearTimeout(timeout);if(jobs.get(k)===controller)jobs.delete(k);void drain();}
      return latest;
    };
    controller.completion=run();
    const result=await wait(owner,id,segment,waitMs,waitSignal);
    return result?{status:'finished',result}:{status:'monitoring',deduplicated:false};
  }
  async function restore(){
    if(closed||!service.recoverMonitors)return 0;
    try{
      for(const c of await service.recoverMonitors(32)){
        const k=key(c.owner,c.projectId,c.segmentId);
        if(!closed&&!jobs.has(k))backlog.set(k,c);
      }
    }catch{return 0;}
    return drain();
  }
  return {start,restore,state,wait,stop(owner,id,segment){const k=key(owner,id,segment);backlog.delete(k);jobs.get(k)?.abort();jobs.delete(k);void drain();},close(){closed=true;backlog.clear();for(const c of jobs.values())c.abort();jobs.clear();}};
}
