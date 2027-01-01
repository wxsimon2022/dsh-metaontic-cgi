// Frozen current-brief constraints across the single Agent's tool calls.
// A new brief supersedes the prior one; saved historical projects are intact.
import {randomUUID} from 'node:crypto';
import {digest} from '../providers/seedance/config.js';
import {recommendBrief} from '../businesses/director/brief.js';
import {sessionOwner} from '../businesses/video/store.js';

export async function turnContext(exec){
  try{
    const events=await exec?.agent?.session?.readEvents?.();
    const turn=events?.findLast(e=>e.type==='turn/start')?.seq;
    const message=events?.findLast(e=>e.seq>turn&&e.type==='user/message'&&e.data?.source?.kind==='user');
    const reason=events?.findLast(e=>e.type==='turn/end')?.data?.reason;
    const unavailable=reason?.kind==='error'&&typeof reason.error?.message==='string'&&/\bmodel_not_found\b/.test(reason.error.message);
    const content=message?.data?.content;
    const userText=Array.isArray(content)?content.filter(c=>c.type==='text').map(c=>c.text).join(' '):content;
    const uploadIds=Array.isArray(content)?content.filter(p=>p?.type==='image'||p?.type==='file')
      .map(p=>p.attachment?.attachmentId).filter(id=>typeof id==='string'):[];
    return {uploadIds,turn:Number.isSafeInteger(turn)?turn:null,unavailable,requestTime:message?.time,
      ...(typeof userText==='string'&&userText.trim()?{userText}:{})};
  }catch{return {turn:null,unavailable:false};}
}
// Recognize only an exact, unqualified request for this product. Do not
// reinterpret nuanced briefs, references, continuations, or explicit ads.
export function plainProductVideo(request,text){
  if(!['food','product','agriculture','commercial'].includes(request.scene)||typeof text!=='string'||typeof request.subject!=='string'||
    request.referenceStyleRequired||request.referenceStyleProfileId||request.narration||request.dialogue?.length||request.constraints?.length)return false;
  const compact=s=>s.normalize('NFKC').replace(/\s+/gu,'');
  const literal=compact(text).replace(/[。！!]+$/u,'');
  if(/广告|品牌片|推广|宣传|大片|带货|介绍|演示|纪实|特效|动画|CGI|TVC|三维|参考|分镜|镜头/iu.test(literal))return false;
  const subject=compact(request.subject);
  const match=/^(?:请|帮我|给我|我想|我要|麻烦)*(?:生成|做|制作|拍摄|拍|创作)(?:一?[个条部段])?(?:(?:15|十五)(?:秒钟?|s)的?)?(.+?)的?(?:短视频|视频|短片)$/iu.exec(literal);
  return !!match&&match[1]===subject;
}

export async function currentTurn(exec){
  return (await turnContext(exec)).turn;
}
const text=v=>String(v??'').normalize('NFKC').trim();
// Only the current user's own words can establish a new origin. A place
// embedded in a product name, a model-generated goal or a search is not proof.
export function supportsOrigin(userText,subject,origin){
  if(!userText||typeof origin!=='string'||!origin.trim())return false;
  const place=text(origin).replace(/\s+/gu,'');
  const name=text(subject).replace(/\s+/gu,'');
  return text(userText).split(/[。；，,;！!\n]/u).some(part=>{
    const clause=part.replace(/\s+/gu,'');
    if(/[?？]|吗$/.test(clause))return false;
    if(/不确定|未知|未确认|不是|并非|不来自|不产自|不要|假设|可能|是否|并不/.test(clause))return false;
    const mentions=clause.split(place);
    return mentions.slice(0,-1).some((prefix,i)=>
      /(?:产自|来自|原产于|产地|来源地|产于|种植于|采自|出产于)(?:为|是|在|[:：])?$/u.test(prefix)||
      (!name.includes(place)&&/^(?:出产|生产|种植|产的|原产)/u.test(mentions[i+1])));
  });
}
export function createDirectorIntent({checkpoints=null}={}){
  const entries=new Map();
  function current(owner){
    const active=entries.get(owner)??checkpoints?.load('brief',owner);
    if(active&&!entries.has(owner)){if(entries.size>=64)entries.delete(entries.keys().next().value);entries.set(owner,active);}
    return active;
  }
  function capture(exec,brief,turn,mode='auto'){
    const owner=sessionOwner(exec),previous=current(owner);
    if(Number.isSafeInteger(turn)&&previous?.turn===turn&&text(previous.request.subject)===text(brief.request.subject)&&previous.request.productFidelity==='reference_required'&&brief.request.productFidelity!=='reference_required')
      throw Error('同一轮内不得将严格实物还原要求降级为创意示意；只有用户明确变更需求后才可重新建立简报');
    if(Number.isSafeInteger(turn)&&previous?.turn===turn&&text(previous.request.subject)===text(brief.request.subject)&&previous.request.referenceStyleRequired&&!brief.request.referenceStyleRequired)
      throw Error('同一轮不得擅自取消用户要求的参考视频风格，需用户明确改变要求');
    if(entries.size>=64&&!entries.has(owner))entries.delete(entries.keys().next().value);
    const matched=previous&&text(previous.request.subject)===text(brief.request.subject)&&text(previous.request.origin)===text(brief.request.origin);
    const same=matched&&(mode==='new'?previous.mode==='new'&&turn!==null&&turn===previous.turn:
      mode==='continue'||mode.startsWith('reselect')||turn!==null&&turn===previous.turn||previous.request.goal===brief.request.goal);
    const record={creationId:same?previous.creationId:randomUUID(),mode,request:structuredClone(brief.request),decision:structuredClone(brief.decision),blocked:brief.blockers.length>0,turn,...(same&&previous.projectId&&digest(previous.request)===digest(brief.request)?{projectId:previous.projectId}:{})};
    checkpoints?.save('brief',owner,record);
    entries.set(owner,record);
    return record.creationId;
  }
  function inheritReferenceStyle(exec,request,mode){
    const active=current(sessionOwner(exec));
    // Explicit continuation may omit unchanged fields. Never inherit from a
    // different product/origin or on a new creation. Reselect clears only its field.
    if(active&&['continue','reselect','reselect_duration','reselect_both'].includes(mode)&&text(active.request.subject)===text(request.subject)&&
      (!request.origin||text(active.request.origin)===text(request.origin))){
      const merged={...active.request,...request};
      // The choice store owns specs; it restores saved explicit choices only
      // when there is no live choice record, so status/provenance stays honest.
      for(const k of ['ratio','durationSeconds'])if(!Object.hasOwn(request,k))delete merged[k];
      if(Object.hasOwn(request,'referenceStyleRequired')&&!Object.hasOwn(request,'referenceStyleProfileId'))delete merged.referenceStyleProfileId;
      return merged;
    }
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
    for(const k of ['goal','scene','facts','constraints','dialogue','style','audience','visualApproach','campaignType','platform'])
      if(digest(request[k]??null)!==digest(active.request[k]??null))throw Object.assign(Error('导演简报原始需求已变化：'+k+'；请重新确认简报'),{code:'BRIEF_CHANGED',field:k});
  }
  function assertSource(exec,source,route){
    const active=current(sessionOwner(exec));
    if(!active)return; // legacy/standalone compile remains compatible
    const brief=recommendBrief(source.creative?.request,route);
    compare(active,brief.request,brief.decision);
  }
  async function assertProject(exec,project){
    const active=current(sessionOwner(exec));
    // Historical playback in a new turn is allowed. Never guess turn identity.
    if(!active||active.turn===null||active.turn!==await currentTurn(exec))return;
    compare(active,project.creative?.request,{durationSeconds:project.totalDurationMs/1000,ratio:project.ratio,resolution:project.resolution,generateAudio:project.generateAudio});
  }
  function draftRequest(exec){
    const active=current(sessionOwner(exec));
    if(!active||active.blocked)throw Error('请先调用 cgi_director_brief 并解决规格阻塞项，再建立当前草稿');
    return structuredClone(active.request);
  }
  async function assetRequest(exec){
    const active=current(sessionOwner(exec)),turn=await currentTurn(exec);
    if(!active||active.blocked||turn===null||active.turn!==turn)throw Error('请先完成当前对话的商品简报及画幅确认，再选择历史商品资料');
    return structuredClone(active.request);
  }
  function priorOrigin(exec,subject,mode){
    const active=current(sessionOwner(exec));
    if(['continue','reselect','reselect_duration','reselect_both'].includes(mode)&&
      active&&text(active.request.subject)===text(subject))return active.request.origin;
  }
  function researchOrigin(exec,subject,turn){
    const active=current(sessionOwner(exec));
    if(turn!==null&&active?.turn===turn&&!active.blocked&&text(active.request.subject)===text(subject))
      return active.request.origin;
  }
  return {capture,inheritReferenceStyle,outlineRequest:exec=>current(sessionOwner(exec))?.request,assertSource,assertProject,draftRequest,assetRequest,researchOrigin,priorOrigin,creationId:exec=>current(sessionOwner(exec))?.creationId??null,
    restoreSpecs(exec,request,mode){
      const active=current(sessionOwner(exec));
      if(!checkpoints||!active||!['continue','reselect','reselect_duration','reselect_both'].includes(mode)||text(active.request.subject)!==text(request.subject)||text(active.request.origin)!==text(request.origin))return {};
      return Object.fromEntries(['ratio','durationSeconds'].filter(k=>Object.hasOwn(active.request,k)).map(k=>[k,active.request[k]]));
    },
    attachProject(exec,project){
      const owner=sessionOwner(exec),active=current(owner);
      if(!active||!project?.projectId||project.creationId!==active.creationId)return;
      const record={...active,projectId:project.projectId};checkpoints?.save('brief',owner,record);entries.set(owner,record);
    },
    activeProject:exec=>{const active=current(sessionOwner(exec));return active?.projectId?{projectId:active.projectId}:null;},
    activeDraft:exec=>{const owner=sessionOwner(exec),active=current(owner),saved=checkpoints?.load('draft',owner);return saved&&active?.creationId===saved.creationId&&saved.id&&digest(active.request)===digest(saved.source?.creative?.request??null)?{draftId:saved.id}:null;},
    clear:()=>entries.clear()};
}
