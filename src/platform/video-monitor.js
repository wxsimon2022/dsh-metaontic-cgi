// Bounded background retrieval of already submitted tasks, including delayed
// artifacts and expired signed URLs. Never submits or re-generates.
import {setTimeout as sleep} from 'node:timers/promises';
import {pendingDelivery,retryableQuery} from '../businesses/video/task-state.js';
export function createVideoMonitor(service,{maxActive=4,intervalMs=5000,maxWaitMs=10*60*1000,pause=sleep,now=Date.now}={}){
  const jobs=new Map();let closed=false;
  const key=(owner,id,segment)=>JSON.stringify([owner,id,segment]);
  const state=(owner,id,segment)=>jobs.has(key(owner,id,segment))?'monitoring':'idle';
  async function start(id,segment,owner,view,{restored=false}={}){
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
      let current=task,attempt=0,transient=0,deliveryFailures=0;
      try{
        while(!signal.aborted&&now()<deadline&&pendingDelivery(current)){
          const error=current.queryError;
          if(error&&!retryableQuery(error))break;
          if(error&&++transient>3)break;
          if(!error)transient=0;
          if(current.state==='succeeded'&&current.resultAvailable&&!error){
            const result=await service.downloadResult(id,segment,owner,{signal});
            // Legacy/mock delivery returns no structured error; production does.
            if(!result?.deliveryError)break;
            if(++deliveryFailures>2)break;
            // A stale signed URL is refreshed by a GET of the SAME task.
          }
          const delay=Math.min(intervalMs*4,intervalMs*(1+Math.floor(attempt++/3))*(error||deliveryFailures?2:1));
          await pause(delay,undefined,{signal,ref:false});
          if(signal.aborted||now()>=deadline)break;
          const next=await service.status(id,segment,owner,{signal},{waitSeconds:0});
          current=next.segments.find(s=>s.segmentId===segment);
          if(!current||current.taskId!==task.taskId)break;
        }
      }catch{/* The original task remains recoverable. No automatic POST. */}
      finally{clearTimeout(timeout);if(jobs.get(k)===controller)jobs.delete(k);}
    };
    void run();return {status:'monitoring',deduplicated:false};
  }
  async function restore(){
    if(closed||!service.recoverMonitors)return 0;
    let count=0;
    try{for(const c of await service.recoverMonitors(maxActive)){
      if(closed)break;
      try{const r=await start(c.projectId,c.segmentId,c.owner,c.view,{restored:true});if(r.status==='monitoring'&&!r.deduplicated)count++;}catch{}
    }}catch{}
    return count;
  }
  return {start,restore,state,stop(owner,id,segment){const k=key(owner,id,segment);jobs.get(k)?.abort();jobs.delete(k);},close(){closed=true;for(const c of jobs.values())c.abort();jobs.clear();}};
}
