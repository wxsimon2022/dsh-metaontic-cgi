// Session-scoped aggregate measurements only; never retain prompt content,
// provider secrets, individual arguments, outputs or model-token estimates.
import {performance} from 'node:perf_hooks';
import {sessionOwner} from '../businesses/video/store.js';
const phase=name=>name.includes('rules')?'rules':name.includes('draft')&&!name.includes('compile')&&!name.includes('prepare')?'draft':
  name.includes('compile')||name.includes('prepare')?'compile':name.includes('keyframe')?'keyframes':
  name.includes('visual')||name.includes('acceptance')||name.includes('quality_compare')||name.includes('reference')?'visual_review':
  name.includes('status')||name.includes('download')||name.includes('submit')?'video_io':
  name.includes('brief')||name.includes('research')||name.includes('materials')||name.includes('assets')?'brief':'other';
function size(value){try{const s=JSON.stringify(value??null);return {characters:s.length,bytes:Buffer.byteLength(s)};}catch{return {characters:0,bytes:0};}}
// Bounded categories only. Never use an arbitrary field path or error text as a key.
const draftCodes=new Set(['DRAFT_LIMIT','DRAFT_PATH','DRAFT_VALUE','DRAFT_PACKET','DRAFT_CHUNK','DRAFT_ENUM']);
function recordDraft(group,result){
  if(result?.committed===true)group.commits=(group.commits??0)+1;
  if(result?.committed!==false||result.status==='retained')return;
  group.rejected=(group.rejected??0)+1;
  const reasons=group.reasons??={};
  for(const issue of result.issues??[]){
    const code=draftCodes.has(issue.code)?issue.code:'other';
    reasons[code]=(reasons[code]??0)+1;
  }
}
// Count distinct creations, never retries. No percentage without a sample.
function planningReport(traces){
  const rows=[...traces.values()];
  const checked=rows.filter(t=>t.checks),passed=checked.filter(t=>t.checks.firstPassed).length;
  const targetMs=120000;
  function timing(key,limit=targetMs){
    const times=rows.map(t=>t.timeline?.[key]).filter(Number.isFinite);
    return {completed:times.length,withinTarget:times.filter(ms=>ms<=limit).length};
  }
  return {targetMs,script:{targetMs:45000,...timing('firstScriptMs',45000)},timeline:timing('firstTimelineMs'),reviewable:timing('firstPlanMs'),
    checked:checked.length,firstPassed:passed,firstPassPercent:checked.length?Math.round(passed*1000/checked.length)/10:null};
}
export function createPerformanceTracker({clock=()=>performance.now(),epoch=performance.timeOrigin,capacity=48,creationIdFor=()=>null}={}){
  const sessions=new Map(),creations=new Map();
  // Keep host timestamps out of the tool response and the exported report.
  const requests=new WeakMap(),origins=new WeakMap();
  const popupTimes=new WeakMap();
  function startPopup(record){
    const start=clock();
    return ()=>record(Math.max(0,Math.round(clock()-start)));
  }
  function markBrief(result,time,popupMs){
    if(Number.isFinite(popupMs)&&popupMs>0)popupTimes.set(result,popupMs);
    if(Number.isSafeInteger(time)&&time>0)requests.set(result,time-epoch);
  }
  function milestone(trace,name,start,end,result){
    if(name==='cgi_director_brief'&&!origins.has(trace)){
      const request=requests.get(result);
      const fromUser=request!==undefined&&request<=start;
      origins.set(trace,fromUser?request:start);
      trace.timeline={from:fromUser?'user_message':'brief'};
    }
    if(!origins.has(trace))return;
    const elapsed=Math.max(0,Math.round(end-origins.get(trace)));
    const timeline=trace.timeline;
    if(name==='cgi_director_brief'){
      timeline.firstBriefMs??=elapsed;
      const wait=popupTimes.get(result);
      if(wait)timeline.specPopupMs=(timeline.specPopupMs??0)+wait;
    }
    if(result?.committed&&result.scriptPreview){
      timeline.firstScriptMs??=elapsed;
      if(timeline.firstBriefMs!==undefined)timeline.briefToScriptMs??=elapsed-timeline.firstBriefMs;
      if(result.scriptPreview.kind==='timeline')timeline.firstTimelineMs??=elapsed;
    }
    if(name.includes('compile')&&result?.quality?.readyForReview)timeline.firstPlanMs??=elapsed;
    if(timeline.specPopupMs){
      for(const key of ['firstScript','firstTimeline','firstPlan']){
        const total=timeline[key+'Ms'];
        if(total===elapsed)timeline[key+'ExcludingSpecsMs']??=Math.max(0,total-timeline.specPopupMs);
      }
    }
    if(result?.delivery)timeline.firstDeliveryMs??=elapsed;
  }
  function record(owner,name,start,args,result,failed,creationId){
    if(!owner)return;
    try{
      let groups=sessions.get(owner);
      if(!groups){groups=new Map();if(sessions.size>=capacity)sessions.delete(sessions.keys().next().value);}
      sessions.delete(owner);sessions.set(owner,groups);
      const key=phase(name),g=groups.get(key)??{calls:0,failures:0,wallMs:0,maxMs:0,inputCharacters:0,inputBytes:0,outputCharacters:0,outputBytes:0};
      const end=clock(),ms=Math.max(0,Math.round(end-start)),a=size(args),b=size(result);
      g.calls++;g.failures+=failed?1:0;g.wallMs+=ms;g.maxMs=Math.max(g.maxMs,ms);
      g.inputCharacters+=a.characters;g.inputBytes+=a.bytes;g.outputCharacters+=b.characters;g.outputBytes+=b.bytes;
      if(name==='cgi_director_rules'&&!failed&&['loaded','delta','already_loaded'].includes(result?.status)){
        g.ruleCacheHits=(g.ruleCacheHits??0)+(result.status==='already_loaded'?1:0);
        g.ruleDeltaLoads=(g.ruleDeltaLoads??0)+(result.status==='delta'?1:0);
        g.ruleDeliveredModules=(g.ruleDeliveredModules??0)+(Array.isArray(result.modules)?result.modules.length:0);
        g.ruleReusedModules=(g.ruleReusedModules??0)+(result.reusedCount??0);
        g.ruleSuppressedInstructionCharacters=(g.ruleSuppressedInstructionCharacters??0)+(result.suppressedInstructionCharacters??0);
      }
      const blocked=['needs_revision','unavailable','blocked','submission_unknown'].includes(result?.status);
      if(blocked)g.businessBlocks=(g.businessBlocks??0)+1;
      if(key==='draft')recordDraft(g,result);
      groups.set(key,g);
      if(typeof creationId==='string'&&/^[a-f0-9-]{36}$/.test(creationId)){
        let scoped=creations.get(owner);
        if(!scoped){if(creations.size>=capacity)creations.delete(creations.keys().next().value);scoped=new Map();creations.set(owner,scoped);}
        const trace=scoped.get(creationId)??{calls:0,wallMs:0,inputBytes:0,outputBytes:0,failures:0,businessBlocks:0,phases:{}};
        if(!failed)milestone(trace,name,start,end,result);
        if(!failed&&['cgi_director_compile','cgi_director_compile_draft'].includes(name)&&
            (typeof result?.quality?.readyForReview==='boolean'||result?.status==='needs_revision')){
          trace.checks??={attempts:0,firstPassed:result?.quality?.readyForReview===true};
          trace.checks.attempts++;
        }
        const stage=trace.phases[key]??{calls:0,wallMs:0};
        if(key==='draft')recordDraft(stage,result);
        stage.calls++;stage.wallMs+=ms;trace.phases[key]=stage;
        trace.calls++;trace.wallMs+=ms;trace.inputBytes+=a.bytes;trace.outputBytes+=b.bytes;trace.failures+=failed?1:0;trace.businessBlocks+=blocked?1:0;
        if(scoped.size>=8&&!scoped.has(creationId))scoped.delete(scoped.keys().next().value);
        scoped.set(creationId,trace);
      }
    }catch{/* telemetry cannot change tool outcome */}
  }
  function wrap(tool){
    return {...tool,execute(args,exec){
      let owner;try{owner=sessionOwner(exec);}catch{}
      let creationId;try{creationId=creationIdFor(exec);}catch{}
      const start=clock(),done=(result,failed)=>record(owner,tool.name,start,args,result,failed,tool.name==='cgi_director_brief'||result?.delivery?result?.creationId:creationId);
      try{
        const result=tool.execute.call(this,args,exec);
        if(result&&typeof result.then==='function')return result.then(value=>{done(value,false);return value;},error=>{done(null,true);throw error;});
        done(result,false);return result;
      }catch(error){done(null,true);throw error;}
    }};
  }
  return {wrap,markBrief,startPopup,report(owner){const phases=Object.fromEntries(sessions.get(owner)??[]);
    const traces=creations.get(owner)??new Map();
    return {phases:structuredClone(phases),creations:structuredClone(Object.fromEntries(traces)),planning:planningReport(traces),scope:'当前会话、当前插件运行期。planning 统计保留的最多 8 次创作，首稿按 45 秒，时间轴与可审核方案分别按 120 秒统计已完成样本，首次通过率只统计取得校验结果的创作。timeline 从首次简报所在轮的用户消息起算，缺少时间时从简报调用起算，briefToScriptMs 单独统计首次简报返回到首稿的间隔。记录首次简报、脚本、可审核方案和首次返回原片的实际间隔，含等待与工具间隔。specPopupMs 为规格弹窗实际等待，ExcludingSpecsMs 仅扣除此项。wallMs 为工具耗时之和，并行会重复计时。failures 仅统计异常。字节与字符仅表示工具 JSON 体积，不代表模型 tokens。'};},clear:()=>{sessions.clear();creations.clear();}};
}
