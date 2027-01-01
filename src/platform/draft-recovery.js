import {missingOpeningEffect} from '../businesses/director/visual-direction.js';
import {digest} from '../providers/seedance/config.js';
import {handoffIssue} from '../businesses/director/motion-design.js';

// Only deterministic draft errors can short-circuit compilation. Material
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

// Suggest a real target, never invent an effect or mutate the authored shots.
function openingRepair(story){
  if(!story)return;
  const gap=missingOpeningEffect(story,story.shots.at(-1)?.endMs);
  if(!gap)return;
  const shots=story.shots.filter(s=>gap.ids.includes(s.id));
  const target=shots.find(s=>['subject','environment'].includes(s.beat?.subjectMotion))??shots[0];
  return {section:'effect',entryId:target.id,eligibleShotIds:gap.ids,latestStartMs:gap.limit,
    fields:['technique','element','motion','startState','endState','guard'],
    instruction:'任选一个合格开场镜头，让商品特征引起可见变化。同步该镜 shot、motionEvent，并用 draft_batch 单独写 effect。只扫光、推镜、静物微距或改文案无效。商品静止、环境运动时 subjectMotion 用 environment。保留无关镜头。'};
}

const redesignCodes=new Set(['CGI_HOOK_TOO_LATE','CGI10_DECISION','CREATIVE_EFFECT_EVENT_MISMATCH','MOTION_HERO_UNSTABLE',
  'MOTION_PRODUCT_EVENT_MISSING','CGI_IDEA_EFFECT_ONLY','CGI_CLIMAX_TOO_PASSIVE','CGI9_EMPTY_PEAK']);

export function createDraftRecovery(now=Date.now){
  const recent=new Map();
  // A single redesign can take longer than the generic five-minute window.
  // Scope creative failures to the draft lifetime and the actual peak shot.
  const peakCodes=new Set(['CGI_CLIMAX_TOO_PASSIVE','MOTION_PRODUCT_EVENT_MISSING','CGI_IDEA_EFFECT_ONLY',
    'CGI9_EMPTY_PEAK','CREATIVE_EFFECT_EVENT_MISMATCH','CREATIVE_SELECTED_NOT_EXECUTED']);
  // After two failed checks, an unchanged opening cannot pass a third one.
  // Re-run the full compiler as soon as any eligible dynamic effect is present.
  function blockedOpening(owner,id,story){
    const prior=recent.get(JSON.stringify([owner,id,'compile']));
    if(!prior?.opening||now()-prior.time>=300000)return;
    const gap=missingOpeningEffect(story,story.shots.at(-1)?.endMs);
    if(!gap||prior.opening!==gap.id)return;
    return {status:'needs_revision',canPrepare:false,quality:{readyForReview:false,issues:[
      {code:'CGI_HOOK_TOO_LATE',shotIds:[gap.id],severity:'error',message:gap.message}
    ]}};
  }
  function track(owner,id,phase,result,story){
    const key=JSON.stringify([owner,id,phase]);
    if(result.status!=='needs_revision'){recent.delete(key);return result;}
    const issues=result.issues??result.quality?.issues??[];
    const prior=recent.get(key),time=now(),counts=new Map();
    let attempts=1,repeat,opening,peakAttempts=0;
    for(const issue of issues){
      if(issue.severity==='warning')continue;
      const ids=issue.shotIds?.length?issue.shotIds:[issue.entryId??issue.packet];
      for(const id of ids){
        const peak=phase==='compile'&&peakCodes.has(issue.code)&&id&&id===story?.visualDesign?.climaxShotId;
        const fingerprint=peak?'peak:'+id:issue.code==='BRIEF_CHANGED'?issue.code:digest([issue.code??issue.message,issue.section,id,issue.path]);
        if(counts.has(fingerprint))continue;
        const count=prior&&time-prior.time<(peak?3600000:300000)?(prior.counts.get(fingerprint)??0)+1:1;
        counts.set(fingerprint,count);
        if(issue.code==='CGI_HOOK_TOO_LATE'&&count>=2)opening=id;
        if(peak)peakAttempts=count;
        if(count>attempts||count===attempts&&count>=2&&(peak||!peakAttempts&&redesignCodes.has(issue.code))){
          attempts=count;
          repeat={code:issue.code??'UNKNOWN',...(typeof id==='string'?{entryId:id}:{})};
        }
      }
    }
    // Partial validation can report a different blocker before reaching the peak.
    if(prior&&time-prior.time<3600000)for(const [k,n] of prior.counts){
      if(k.startsWith('peak:')&&!counts.has(k))counts.set(k,n);
    }
    recent.delete(key);
    if(recent.size>=96)recent.delete(recent.keys().next().value);
    recent.set(key,{counts,time,opening});
    const stopRetry=attempts>=3||attempts>=2&&repeat?.code==='BRIEF_CHANGED';
    const recovery={attempts,stopRetry,...(repeat?{repeat}:{})};
    const repair=phase==='compile'&&issues.some(i=>i.code==='CGI_HOOK_TOO_LATE'&&i.severity!=='warning')&&openingRepair(story);
    if(repair&&!stopRetry)recovery.openingRepair=repair;
    if(attempts===1)return {...result,recovery};
    if(stopRetry&&phase==='compile'){
      const errors=issues.filter(i=>i.severity!=='warning');
      return {status:'needs_revision',canPrepare:false,recovery,stopRetry:true,
        quality:{readyForReview:false,issues:errors.slice(0,3)},remainingErrors:Math.max(0,errors.length-3),
        notice:'同一问题反复出现。草稿已保留，本轮停止重试。只简述阻塞和未生成状态，勿复述时间线、要求回复继续或弹窗追问。'};
    }
    if(stopRetry&&phase==='write'){
      const {retry,nextTool,nextPatch,...paused}=result;
      return {...paused,recovery,notice:'同一写入问题已连续出现三次。停止自动重试，保留当前草稿，简述阻塞原因。'};
    }
    if(phase==='compile'&&repeat?.code==='ART_DIRECTION_REQUIRED'){
      recovery.strategy='replace_field';
      return {...result,recovery,notice:'仅用 nextPatch 一次补齐商业美术整段，禁止反复清空或修改风格。'};
    }
    if(phase==='compile')recovery.strategy='rebuild_affected_section';
    if(phase==='write'&&result.nextPatch){
      recovery.strategy='single_field';
      return {...result,recovery,nextTool:'cgi_director_draft_patch',notice:'同一字段第二次写入失败，改用 nextPatch 单独修正，勿重发整批。'};
    }
    const redesign=phase==='compile'&&repeat.entryId&&redesignCodes.has(repeat.code);
    if(redesign&&repeat.code==='CGI_HOOK_TOO_LATE'&&repair){
      recovery.redesignShotId=repair.entryId;
      return {...result,recovery,notice:'开场再次未通过。先按 openingRepair 重新设计一个合格镜头，补齐独立动态效果，再校验。不要改其他无关镜头。'};
    }
    if(redesign)recovery.redesignShotId=repeat.entryId;
    if(phase==='compile'&&peakCodes.has(repeat.code)&&repeat.entryId===story?.visualDesign?.climaxShotId){
      recovery.redesignShotId=repeat.entryId;
      recovery.strategy='switch_peak_route';
      return {...result,recovery,notice:'同一高潮已两次失败。停止微调，改用有依据的另一种商品动作方案。联动更新候选、主效果、动作和事件，保留其他镜头。只再校验一次。'};
    }
    if(redesign&&['CGI9_EMPTY_PEAK','CGI10_DECISION'].includes(repeat.code))
      return {...result,recovery,notice:'先重构商品特征带来的转折，同步选中候选 concept、payoff、campaign.concept 和高潮 action、受力反馈，保留无关镜头。未改动不要重编。'};
    return {...result,recovery,notice:repeatedNotice(redesign)};
  }
  function repeatedNotice(redesign){
    return redesign?'停止试换枚举。重新设计该镜头的商品动作、节拍、主效果和动态事件，一批写入后复核，仅同步必要的相邻衔接和落点。':
      '同一问题再次出现。核对出错条目的当前值和预期要求，只改相关字段。不要重复刷新定义或原样重试。';
  }
  return {track,blockedOpening,reset:(owner,id)=>recent.delete(JSON.stringify([owner,id,'compile'])),clear:()=>recent.clear()};
}
