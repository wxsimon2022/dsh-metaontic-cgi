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
export function createPerformanceTracker({clock=()=>performance.now(),capacity=48}={}){
  const sessions=new Map();
  function record(owner,name,start,args,result,failed){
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
      groups.set(key,g);
    }catch{/* telemetry cannot change tool outcome */}
  }
  function wrap(tool){
    return {...tool,execute(args,exec){
      let owner;try{owner=sessionOwner(exec);}catch{}
      const start=clock(),done=(result,failed)=>record(owner,tool.name,start,args,result,failed);
      try{
        const result=tool.execute.call(this,args,exec);
        if(result&&typeof result.then==='function')return result.then(value=>{done(value,false);return value;},error=>{done(null,true);throw error;});
        done(result,false);return result;
      }catch(error){done(null,true);throw error;}
    }};
  }
  return {wrap,report(owner){const phases=Object.fromEntries(sessions.get(owner)??[]);
    return {phases:structuredClone(phases),scope:'当前会话、当前插件运行期；各工具耗时相加，含工具内等待；failures 仅统计抛出异常，不代表所有业务阻塞。不含模型思考、模型真实 tokens、后台执行或并行墙钟时间；字符和UTF-8字节是工具JSON体积代理指标。'};},clear:()=>sessions.clear()};
}
