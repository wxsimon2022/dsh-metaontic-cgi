import {digest} from '../providers/seedance/config.js';
import {handoffIssue} from '../businesses/director/motion-design.js';

// Only deterministic handoff errors can short-circuit compilation. Material
// availability and other external checks must always be evaluated afresh.
export function checkHandoffs({storyboard:s}){
  const events=s.visualDesign?.motionDesign?.events;
  if(!events?.length||events.length!==s.shots.length||events.some((e,i)=>e.shotId!==s.shots[i].id))return;
  const issues=[];
  for(const [i,event] of events.entries()){
    const message=handoffIssue(event,i===0);
    if(!message)continue;
    const current=event.handoff;
    issues.push({code:i?'INCOMING_HANDOFF_REQUIRED':'OPENING_HANDOFF_FORBIDDEN',
      severity:'error',section:'motionEvent',entryId:event.shotId,path:'handoff',message,
      actual:{via:!!current?.via,connection:!!current?.connection},
      expected:i?'上一镜进入本镜，填写 via 和 connection':'删除首镜衔接',
      ...(i?{}:{fields:[{path:'handoff',empty:true}]})});
  }
  if(issues.length)return {status:'needs_revision',canPrepare:false,quality:{readyForReview:false,issues},
    notice:'按 entryId 一次修正列出的入镜衔接，保留其他镜头。'};
}

export function createDraftRecovery(now=Date.now){
  const recent=new Map();
  function track(owner,id,phase,result){
    const key=JSON.stringify([owner,id,phase]);
    if(result.status!=='needs_revision'){recent.delete(key);return result;}
    const issues=result.issues??result.quality?.issues??[];
    const fingerprint=digest(issues.map(i=>[i.code,i.section,i.entryId,i.path,i.message]));
    const prior=recent.get(key),time=now();
    const attempts=prior?.fingerprint===fingerprint&&time-prior.time<300000?prior.attempts+1:1;
    recent.delete(key);
    if(recent.size>=96)recent.delete(recent.keys().next().value);
    recent.set(key,{fingerprint,attempts,time});
    const stopRetry=attempts>=3;
    const recovery={attempts,stopRetry};
    if(attempts===1)return {...result,recovery};
    return {...result,recovery,notice:stopRetry?
      '同一问题已连续出现三次。停止自动重试，保留当前草稿，向用户简述阻塞原因。解决具体问题后再继续。':
      '同一问题再次出现。核对出错条目的当前值和预期要求，只改相关字段。不要重复刷新定义或原样重试。'};
  }
  return {track,clear:()=>recent.clear()};
}
