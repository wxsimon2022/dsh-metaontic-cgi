import {digest} from '../providers/seedance/config.js';
import {handoffIssue} from '../businesses/director/motion-design.js';

// Only deterministic handoff errors can short-circuit compilation. Material
// availability and other external checks must always be evaluated afresh.
export function shotLinks(shots,{partial=false}={}){
  const issues=[];
  for(const [i,shot] of shots.entries()){
    const prev=shots[i-1];
    if(partial&&(!prev||/^shot_\d+$/.test(shot.id)&&/^shot_\d+$/.test(prev.id)&&Number(shot.id.slice(5))!==Number(prev.id.slice(5))+1))continue;
    const expected=prev?.endMs??(i===0?0:null);
    if(Number.isInteger(expected)&&Number.isInteger(shot.startMs)&&shot.startMs!==expected)
      issues.push({code:'SHOT_TIMELINE',severity:'error',section:'shot',entryId:shot.id,path:'startMs',
        actual:shot.startMs,expected,message:shot.id+' 起点 '+shot.startMs+' 毫秒，应衔接 '+expected+' 毫秒。核对相邻镜头的起止时间与转折时点。'});
    if(!prev||shot.transitionIn!=='continuous'||partial&&shot.startMs!==expected)continue;
    for(const [path,prior] of [['locationId','locationId'],['entryState','exitState']]){
      if(prev[prior]!=null&&shot[path]!=null&&prev[prior]!==shot[path])issues.push({code:'SHOT_CONTINUITY',severity:'error',section:'shot',entryId:shot.id,path,expected:prev[prior],
        message:shot.id+' 的 '+path+' 要与 '+prev.id+' 的 '+prior+' 一致。请核对实际衔接，场景变化时选择合适的切镜。'});
    }
  }
  return issues;
}
export function checkHandoffs({storyboard:s}){
  const events=s.visualDesign?.motionDesign?.events;
  const issues=shotLinks(s.shots);
  const aligned=events?.length===s.shots.length&&events.every((e,i)=>e.shotId===s.shots[i].id);
  for(const [i,event] of (aligned?events:[]).entries()){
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

const redesignCodes=new Set(['CREATIVE_EFFECT_EVENT_MISMATCH','MOTION_HERO_UNSTABLE',
  'MOTION_PRODUCT_EVENT_MISSING','CGI_IDEA_EFFECT_ONLY','CGI_CLIMAX_TOO_PASSIVE','CGI9_EMPTY_PEAK']);

export function createDraftRecovery(now=Date.now){
  const recent=new Map();
  function track(owner,id,phase,result){
    const key=JSON.stringify([owner,id,phase]);
    if(result.status!=='needs_revision'){recent.delete(key);return result;}
    const issues=result.issues??result.quality?.issues??[];
    const prior=recent.get(key),time=now(),counts=new Map();
    let attempts=1,repeat;
    for(const issue of issues){
      if(issue.severity==='warning')continue;
      const ids=issue.shotIds?.length?issue.shotIds:[issue.entryId??issue.packet];
      for(const id of ids){
        const fingerprint=digest([issue.code??issue.message,issue.section,id,issue.path]);
        if(counts.has(fingerprint))continue;
        const count=prior&&time-prior.time<300000?(prior.counts.get(fingerprint)??0)+1:1;
        counts.set(fingerprint,count);
        if(count>attempts||count===2&&attempts===2&&redesignCodes.has(issue.code)){
          attempts=count;
          repeat={code:issue.code??'UNKNOWN',...(typeof id==='string'?{entryId:id}:{})};
        }
      }
    }
    recent.delete(key);
    if(recent.size>=96)recent.delete(recent.keys().next().value);
    recent.set(key,{counts,time});
    const stopRetry=attempts>=3;
    const recovery={attempts,stopRetry,...(repeat?{repeat}:{})};
    if(attempts===1)return {...result,recovery};
    if(stopRetry&&phase==='compile'){
      const errors=issues.filter(i=>i.severity!=='warning');
      return {status:'needs_revision',canPrepare:false,recovery,stopRetry:true,
        quality:{readyForReview:false,issues:errors.slice(0,3)},remainingErrors:Math.max(0,errors.length-3),
        notice:'同一问题连续出现三次。草稿已保留，本轮停止自动修改和重编，简述阻塞原因。'};
    }
    if(stopRetry&&phase==='write'){
      const {retry,nextTool,nextPatch,...paused}=result;
      return {...paused,recovery,notice:'同一写入问题已连续出现三次。停止自动重试，保留当前草稿，简述阻塞原因。'};
    }
    const redesign=phase==='compile'&&repeat.entryId&&redesignCodes.has(repeat.code);
    if(redesign&&!stopRetry)recovery.redesignShotId=repeat.entryId;
    return {...result,recovery,notice:repeatedNotice(redesign)};
  }
  function repeatedNotice(redesign){
    return redesign?'停止试换枚举。重新设计该镜头的商品动作、节拍、主效果和动态事件，一批写入后复核，仅同步必要的相邻衔接和落点。':
      '同一问题再次出现。核对出错条目的当前值和预期要求，只改相关字段。不要重复刷新定义或原样重试。';
  }
  return {track,clear:()=>recent.clear()};
}
