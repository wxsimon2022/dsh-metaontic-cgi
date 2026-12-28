// Frozen current-brief constraints across the single Agent's tool calls.
// A new brief supersedes the prior one; saved historical projects are intact.
import {recommendBrief} from '../businesses/director/brief.js';
import {sessionOwner} from '../businesses/video/store.js';

export async function currentTurn(exec){
  try{
    const events=await exec?.agent?.session?.readEvents?.();
    const turn=events?.findLast(e=>e.type==='turn/start')?.seq;
    return Number.isSafeInteger(turn)?turn:null;
  }catch{return null;}
}
const text=v=>String(v??'').normalize('NFKC').trim();
export function createDirectorIntent(){
  const entries=new Map();
  function capture(exec,brief,turn){
    const owner=sessionOwner(exec),previous=entries.get(owner);
    if(Number.isSafeInteger(turn)&&previous?.turn===turn&&text(previous.request.subject)===text(brief.request.subject)&&previous.request.productFidelity==='reference_required'&&brief.request.productFidelity!=='reference_required')
      throw Error('同一轮内不得将严格实物还原要求降级为创意示意；只有用户明确变更需求后才可重新建立简报');
    if(Number.isSafeInteger(turn)&&previous?.turn===turn&&text(previous.request.subject)===text(brief.request.subject)&&previous.request.referenceStyleRequired&&!brief.request.referenceStyleRequired)
      throw Error('同一轮不得擅自取消用户要求的参考视频风格，需用户明确改变要求');
    if(entries.size>=64&&!entries.has(owner))entries.delete(entries.keys().next().value);
    entries.set(owner,{request:structuredClone(brief.request),decision:structuredClone(brief.decision),blocked:brief.blockers.length>0,turn});
  }
  function inheritReferenceStyle(exec,request,mode){
    const active=entries.get(sessionOwner(exec));
    if(mode==='new'||!active?.request.referenceStyleRequired||text(active.request.subject)!==text(request.subject)||text(active.request.origin)!==text(request.origin)||
      Object.hasOwn(request,'referenceStyleRequired')||Object.hasOwn(request,'referenceStyleProfileId'))return request;
    return {...request,referenceStyleRequired:true,...(active.request.referenceStyleProfileId?{referenceStyleProfileId:active.request.referenceStyleProfileId}:{})};
  }
  function compare(active,request,decision){
    if(!active)return;
    if(active.blocked)throw Error('当前导演简报尚未确认，请先解决阻塞项再制作');
    if(!request||text(request.subject)!==text(active.request.subject)||text(request.origin)!==text(active.request.origin))
      throw Error('当前商品/主体与已确认导演简报不一致；请建立当前商品的新草稿，不沿用旧项目');
    if(active.request.productFidelity==='reference_required'&&request.productFidelity!=='reference_required')throw Error('不得将当前简报的严格实物还原要求降级为创意示意；请保留用户要求或在用户明确修改后重新建立简报');
    if(active.request.referenceStyleRequired!==request.referenceStyleRequired||active.request.referenceStyleProfileId!==request.referenceStyleProfileId)
      throw Error('当前参考风格请求或档案与导演简报不一致，请保留用户选择');
    if(request.narration!==active.request.narration)throw Error('用户原始旁白与当前简报不一致；不得擅自删改。');
    if(JSON.stringify(request.pronunciations??[])!==JSON.stringify(active.request.pronunciations??[]))throw Error('用户明确提供的读音词典与当前简报不一致；不得擅自删除或改写。');
    for(const k of ['durationSeconds','ratio','resolution','generateAudio'])if(decision?.[k]!==active.decision[k])
      throw Error('当前制作规格与导演简报不一致：'+k+'；请保留用户目标或重新确认简报');
  }
  function assertSource(exec,source,route){
    const active=entries.get(sessionOwner(exec));
    if(!active)return; // legacy/standalone compile remains compatible
    const brief=recommendBrief(source.creative?.request,route);
    compare(active,brief.request,brief.decision);
  }
  async function assertProject(exec,project){
    const active=entries.get(sessionOwner(exec));
    // Historical playback in a new turn is allowed. Never guess turn identity.
    if(!active||active.turn===null||active.turn!==await currentTurn(exec))return;
    compare(active,project.creative?.request,{durationSeconds:project.totalDurationMs/1000,ratio:project.ratio,resolution:project.resolution,generateAudio:project.generateAudio});
  }
  function draftRequest(exec){
    const active=entries.get(sessionOwner(exec));
    if(!active||active.blocked)throw Error('请先调用 cgi_director_brief 并解决规格阻塞项，再建立当前草稿');
    return structuredClone(active.request);
  }
  async function assetRequest(exec){
    const active=entries.get(sessionOwner(exec)),turn=await currentTurn(exec);
    if(!active||active.blocked||turn===null||active.turn!==turn)throw Error('请先完成当前对话的商品简报及画幅确认，再选择历史商品资料');
    return structuredClone(active.request);
  }
  return {capture,inheritReferenceStyle,assertSource,assertProject,draftRequest,assetRequest,clear:()=>entries.clear()};
}
