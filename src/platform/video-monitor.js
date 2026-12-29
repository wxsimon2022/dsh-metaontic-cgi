// Bounded, session-safe, process-local background polling of existing tasks.
// No submit, no new approval, no persistently running server or raw secrets.
import {setTimeout as sleep} from 'node:timers/promises';
export function createVideoMonitor(service,{maxActive=4,intervalMs=5000,maxWaitMs=10*60*1000,pause=sleep,now=Date.now}={}){
  const jobs=new Map();let closed=false;
  function key(owner,id,segment){return JSON.stringify([owner,id,segment]);}
  function active(job){return !!job?.taskId&&['queued','running'].includes(job.state);}
  function state(owner,id,segment){return jobs.has(key(owner,id,segment))?'monitoring':'idle';}
  async function start(id,segment,owner,view){
    if(closed)throw Error('后台查询已停止，重新打开插件后可查询原任务');
    const k=key(owner,id,segment);
    if(jobs.has(k))return {status:'monitoring',deduplicated:true};
    const task=view.segments.find(s=>s.segmentId===segment);
    if(!task?.taskId||!active(task)&&!(task.state==='succeeded'&&task.resultAvailable&&!task.localPath))return {status:'not_active'};
    if(jobs.size>=maxActive)return {status:'capacity',notice:'后台查询达到容量，仍可手动查询原任务'};
    const controller=new AbortController(),signal=controller.signal,deadline=now()+maxWaitMs;
    jobs.set(k,controller);
    const timeout=setTimeout(()=>controller.abort(),maxWaitMs);timeout.unref?.();
    const run=async()=>{
      let current=task,attempt=0,transient=0;
      try{
        while(!signal.aborted&&now()<deadline){
          if(current.state==='succeeded'&&current.resultAvailable){
            if(!current.localPath)await service.downloadResult(id,segment,owner,{signal});
            break;
          }
          if(!active(current))break;
          const error=current.queryError;
          if(error&&!([408,429].includes(error.httpStatus)||error.httpStatus>=500&&error.httpStatus<=599))break;
          if(error&&++transient>3)break;
          if(!error)transient=0;
          const delay=Math.min(intervalMs*4,intervalMs*(1+Math.floor(attempt++/3))*(error?2:1));
          await pause(delay,undefined,{signal,ref:false});
          if(signal.aborted||now()>=deadline)break;
          const next=await service.status(id,segment,owner,{signal},{waitSeconds:0});
          current=next.segments.find(s=>s.segmentId===segment);
          if(!current||current.taskId!==task.taskId)break;
        }
      }catch{/* Query/download status is stored by service. No paid retry. */}
      finally{clearTimeout(timeout);if(jobs.get(k)===controller)jobs.delete(k);}
    };
    void run();
    return {status:'monitoring',deduplicated:false};
  }
  return {start,state,stop(owner,id,segment){const k=key(owner,id,segment);jobs.get(k)?.abort();jobs.delete(k);},close(){closed=true;for(const c of jobs.values())c.abort();jobs.clear();}};
}
