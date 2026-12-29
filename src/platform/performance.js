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
  if(result?.committed!==false)return;
  group.rejected=(group.rejected??0)+1;
  const reasons=group.reasons??={};
  for(const issue of result.issues??[]){
    const code=draftCodes.has(issue.code)?issue.code:'other';
    reasons[code]=(reasons[code]??0)+1;
  }
}
export function createPerformanceTracker({clock=()=>performance.now(),capacity=48,creationIdFor=()=>null}={}){
  const sessions=new Map(),creations=new Map();
  function record(owner,name,start,args,result,failed,creationId){
    if(!owner)return;
    try{
      let groups=sessions.get(owner);
      if(!groups){groups=new Map();if(sessions.size>=capacity)sessions.delete(sessions.keys().next().value);}
      sessions.delete(owner);sessions.set(owner,groups);
      const key=phase(name),g=groups.get(key)??{calls:0,failures:0,wallMs:0,maxMs:0,inputCharacters:0,inputBytes:0,outputCharacters:0,outputBytes:0};
      const ms=Math.max(0,Math.round(clock()-start)),a=size(args),b=size(result);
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
      const start=clock(),done=(result,failed)=>record(owner,tool.name,start,args,result,failed,tool.name==='cgi_director_brief'?result?.creationId:creationId);
      try{
        const result=tool.execute.call(this,args,exec);
        if(result&&typeof result.then==='function')return result.then(value=>{done(value,false);return value;},error=>{done(null,true);throw error;});
        done(result,false);return result;
      }catch(error){done(null,true);throw error;}
    }};
  }
  return {wrap,report(owner){const phases=Object.fromEntries(sessions.get(owner)??[]);
    return {phases:structuredClone(phases),creations:structuredClone(Object.fromEntries(creations.get(owner)??[])),scope:'当前会话、当前插件运行期；各工具耗时相加，含工具内等待；failures 仅统计抛出异常，不代表所有业务阻塞。不含模型思考、模型真实 tokens、后台执行或并行墙钟时间；字符和UTF-8字节是工具JSON体积代理指标。'};},clear:()=>{sessions.clear();creations.clear();}};
}
