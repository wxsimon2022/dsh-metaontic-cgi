import {buildSeven} from './seven-shot.js';
import {shotLinks} from './draft-recovery.js';
import {draftScript} from './draft-script.js';
import {decisionLimits,decisionHelp,outlineAdvice} from '../businesses/director/ad-decision.js';
import {creativeDepth} from '../businesses/director/cgi-creative-lab.js';
import {conceptPreflight,creativeWarnings,primaryProduct,identityEvidence} from './draft-creative.js';
import {deriveDraftLinks} from './draft-links.js';
import {handoffIssue} from '../businesses/director/motion-design.js';
import {createDraftGuide} from './draft-guide.js';
import {isDeepStrictEqual} from 'node:util';
import {digest} from '../providers/seedance/config.js';
import {recommendCreativeDirection} from '../businesses/director/creative-engine.js';
import {recommendVisualDirection,photographyOnly} from '../businesses/director/visual-direction.js';
import {StoryboardLayoutError} from '../businesses/director/storyboard-layout.js';
// Short, typed calls stage director source without repeating a giant JSON payload.
// Drafts are session-local, bounded and ephemeral, never production projects.
import {randomUUID} from 'node:crypto';
import {treatmentSchema} from '../businesses/director/schema.js';
import {visualBibleSchema,visualDesignSchema} from '../businesses/director/storyboard-schema.js';
import {canonicalDraftPath,patchSections,parts,listSections,fieldSchema,draftPacketLimits,draftBatchLimits} from './draft-contract.js';
export {directorDraftSchema,directorDraftPatchSchema,directorDraftOpenSchema,directorDraftBatchSchema,
  draftCompileSchema,draftPrepareSchema,draftPacketLimits,draftBatchLimits} from './draft-contract.js';
const vb=visualBibleSchema.properties,vd=visualDesignSchema.properties;
const maxPart=9000,maxDraft=600000,ttl=60*60*1000,maxDrafts=48;
const own=(o,k)=>Object.hasOwn(o,k);
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function checkKeys(value,allowed){
  if(!isObject(value)||Object.keys(value).some(k=>!allowed.includes(k)))throw Error('导演草稿参数无效');
}
function upsert(list,value,key,max){
  if(!isObject(value)||typeof value[key]!=='string'||!value[key].trim()||value[key].length>80)throw Error('草稿条目 ID 无效');
  const i=list.findIndex(item=>item[key]===value[key]);
  if(i<0){if(list.length>=max)throw Error('导演草稿条目数超限');list.push(value);}
  else list[i]=value;
}
const candidateFeature=vd.creativeSelection.properties.candidates.items.properties.feature.properties;
function fieldHints(){
  return {
    style:{text:[...vb.style.required]},
    'visualDesign.creativeSelection.candidates.0.feature':{
      aspect:[...candidateFeature.aspect.enum],basis:[...candidateFeature.basis.enum]
    }
  };
}
function summarize(id,source){
  const s=source.storyboard,v=s.visualBible,m=s.visualDesign?.motionDesign;
  return {draftId:id,status:'staging',title:source.title,fieldHints:fieldHints(),
    sections:{style:!!v.style,subjects:v.subjects.map(x=>x.id),locations:v.locations.map(x=>x.id),shots:s.shots.map(x=>x.id),references:s.references?.map(x=>x.id)??[],groups:s.groups?.map(x=>x.id)??[],editorial:!!s.editorial,campaign:!!s.campaign,visualDesign:!!s.visualDesign,effects:s.visualDesign?.effects?.map(x=>x.shotId)??[],motionArt:!!m?.art,motionEvents:m?.events?.map(x=>x.shotId)??[],typographyPlan:!!m?.typographyPlan,referenceTransfer:!!m?.referenceTransfer},
    notice:'仅暂存导演源字段，不是已编译方案或制作授权。全部短字段及模块写完后用 cgi_director_compile_draft；新版 patch 按路径局部更新，旧版 write 按 ID 完整替换。'};
}
export const draftGuide=createDraftGuide(patchSections,listSections);
export class DraftFieldError extends Error{
  constructor(issues,batch,split=false){
    const retry=split?'split_request':batch?'resend_batch':'resend_patch';
    const notice=split?'本次未写入，拆成多个请求，长文用 chunk，数组按索引。':(batch?'整批未写入，修正后重发整批':'本次未写入，修正后重发')+'。不确定时调用 cgi_director_draft_fields 查询对应模块。';
    super(issues.map(i=>i.message).join('；')+'。'+notice);
    this.result={status:'needs_revision',committed:false,retry,issues,notice};
  }
}
// A request is already parsed locally. Validate the envelope once, then
// stage whole fields so array replacement and fragment cleanup stay atomic.
function requestLimit(batch){
  throw new DraftFieldError([{code:'DRAFT_LIMIT',message:'参数超限，最多'+draftBatchLimits.packets+'包、'+draftBatchLimits.bytes+' UTF-8字节'}],batch,true);
}
function validatePacket(input,story){
  checkKeys(input,['draftId','section','entryId','shotNo','fields']);
  const l=draftPacketLimits;
  if(!own(patchSections,input.section)||!Array.isArray(input.fields)||!input.fields.length||input.fields.length>l.fields)throw Error('短字段草稿模块或字段数无效');
  if(own(input,'shotNo')){
    if(!['shot','motionEvent','effect'].includes(input.section)||own(input,'entryId')||
       !Number.isSafeInteger(input.shotNo)||input.shotNo<1||input.shotNo>listSections.shot[1])
      throw Error('shotNo 仅用于分镜、动态事件和特效，不能与 entryId 同传');
    input={...input,entryId:'shot_'+input.shotNo};
  }
  if(own(listSections,input.section)){
    if(!own(input,'entryId')){
      const idKey=listSections[input.section][0];
      const explicit=input.fields.find(f=>f?.path===idKey);
      let entryId=explicit?.text;
      if(!explicit&&story&&['subject','location'].includes(input.section)){
        const rows=story.visualBible[input.section==='subject'?'subjects':'locations'];
        if(rows.length>1)throw Error('多个条目，请指定目标 entryId。例如修改第一条时传 '+JSON.stringify({section:input.section,entryId:rows[0].id,path:input.fields[0]?.path})+'，新增请用新 ID。');
        const kind=input.fields.find(field=>field?.path==='kind')?.text;
        if(input.section==='subject'&&kind&&rows[0]?.kind&&kind!==rows[0].kind)
          throw Error('主体类型与已有条目不同。修改请传 entryId='+rows[0].id+'，新增请指定其他 entryId。');
        entryId=rows[0]?.id??input.section+'_1';
      }
      input={...input,entryId};
    }
    if(typeof input.entryId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(input.entryId))throw Error(
      ['shot','effect','motionEvent'].includes(input.section)
        ?'请在顶层指定对应镜号 shotNo（从 1 开始）或原 entryId，缺少镜号时先查草稿状态，不猜测目标镜头。'
        :'重复模块需要有效 entryId；保持同一条目 ID');
  }else if(own(input,'entryId'))throw Error('此模块不使用 entryId');
  return input;
}
function sectionTarget(source,section,entryId){
  const s=source.storyboard,v=s.visualBible;
  let parent,key,list;
  switch(section){
    case 'treatment':parent=source.creative;key='treatment';break;
    case 'style':parent=v;key='style';break;
    case 'subject':list=v.subjects;break;
    case 'location':list=v.locations;break;
    case 'shot':list=s.shots;break;
    case 'reference':list=s.references??=[];break;
    case 'group':list=s.groups??=[];break;
    case 'editorial':case 'campaign':parent=s;key=section;break;
    case 'visualDesign':s.visualDesign??={effects:[]};parent=s;key=section;break;
    default:{
      const design=s.visualDesign??={effects:[]};
      if(section==='effect')list=design.effects;
      else{
        const motion=design.motionDesign??={events:[]};
        if(section==='motionEvent')list=motion.events;
        else{parent=motion;key=section==='motionArt'?'art':section;}
      }
    }
  }
  if(list){
    const [idKey,max]=listSections[section];
    let i=list.findIndex(x=>x[idKey]===entryId);
    if(i<0){
      if(list.length>=max)throw Error('导演草稿条目数超限');
      i=list.length;list.push({[idKey]:entryId});
    }
    return [list,i];
  }
  parent[key]??=patchSections[section].type==='array'?[]:{};
  return [parent,key];
}
function fieldHint(schema,identity){
  if(schema.type==='object')return '按子路径分别写入，可用字段 '+Object.keys(schema.properties).filter(k=>k!==identity).join('、');
  if(schema.type==='array'){
    if(schema.items.type!=='string')return '用数字索引逐项写入，从 0 开始';
    return '按 .0、.1 连续索引写入文本，最多 '+Math.min(draftPacketLimits.items,schema.maxItems??draftPacketLimits.items)+' 项'+(schema.items.enum?'，可选值 '+schema.items.enum.join('、'):'');
  }
  if(schema.type==='string')return schema.enum?'用 text，可选值 '+schema.enum.join('、'):'用 text，'+(schema.maxLength?'合计最多 '+schema.maxLength:'每段最多 '+draftPacketLimits.text)+' 字符';
  return schema.type==='integer'?'用 number 写整数':'用 flag 写布尔值';
}
function leafTarget(parent,key,schema,path,identity){
  if(typeof path!=='string'||path.length>draftPacketLimits.path)throw Error('短字段路径无效');
  const root=parent[key];
  let optional=false;
  const tokens=path===''?[]:path.split('.');
  if(tokens.length>12||tokens.some(x=>!x||['__proto__','prototype','constructor'].includes(x))||identity&&tokens[0]===identity)
    throw Error('短字段路径无效；条目 ID 固定');
  for(const token of tokens){
    let next,index;
    const container=parent[key];
    if(schema.type==='object'&&own(schema.properties,token)&&isObject(container)){next=schema.properties[token];index=token;}
    else if(schema.type==='array'&&Array.isArray(container)&&/^(0|[1-9][0-9]*)$/.test(token)){
      index=Number(token);
      if(!Number.isSafeInteger(index)||index>= (schema.maxItems??120)||index>container.length)throw Error('数组索引无效；请按顺序写入，不允许跳项');
      next=schema.items;
    }else throw Error('短字段不属于导演规范。'+fieldHint(schema,parent[key]===root?identity:null));
    optional=schema.type==='object'&&Array.isArray(schema.required)&&!schema.required.includes(token);
    parent=container;key=index;schema=next;
    if(!own(parent,key)&&(schema.type==='object'||schema.type==='array'))parent[key]=schema.type==='object'?{}:[];
  }
  return {parent,key,schema,optional};
}
const shortText=x=>typeof x==='string'&&[...x].length<=draftPacketLimits.text;
function validString(schema,value){
  if(typeof value!=='string'||schema.enum&&!schema.enum.includes(value))throw Error('导演草稿文本或枚举不符合字段规范');
  if(schema.maxLength!==undefined&&value.length>schema.maxLength)throw Error('字段总长度超过 '+schema.maxLength+'，分段也须满足总上限');
}
function writeField(target,op,fragments,fragmentKey,compact){
  checkKeys(op,Object.keys(fieldSchema.properties));
  const {parent,key,schema}=target;
  const types=['text','number','flag','texts','empty'].filter(k=>own(op,k));
  if(types.length!==1)throw Error('每个短字段必须恰有一种值');
  let type=types[0];
  const chunked=own(op,'chunk');
  if(own(op,'more')&&(!chunked||typeof op.more!=='boolean'))throw Error('more 仅用于分段文本');
  if(chunked){
    if(type!=='text'||schema.type!=='string'||schema.enum||!shortText(op.text)||!op.text||!Number.isSafeInteger(op.chunk)||op.chunk<0||op.chunk>=120)
      throw Error('长文本分段格式无效');
    let state=fragments.get(fragmentKey);
    if(!state){if(op.chunk!==0)throw Error('缺少前序文本片段，从 chunk=0 开始');state={chunks:[],done:false};}
    if(op.chunk<state.chunks.length){
      const old=state.chunks[op.chunk];
      if(old.text!==op.text||old.more!==(op.more===true))throw Error('分段重试内容不一致；如需改稿，先直接替换字段再分段');
      return;
    }
    if(state.done||op.chunk!==state.chunks.length)throw Error('文本分段顺序无效；请核对 status 的 nextChunk');
    const value=state.chunks.map(c=>c.text).join('')+op.text;
    validString(schema,value);
    state.chunks.push({text:op.text,more:op.more===true});state.done=op.more!==true;
    fragments.set(fragmentKey,state);parent[key]=value;return;
  }
  if(type==='empty'&&op.empty===true&&target.optional&&schema.type!=='array'){
    const [section,id,path]=JSON.parse(fragmentKey);
    for(const k of fragments.keys()){
      const [s,i,p]=JSON.parse(k);
      if(section===s&&id===i&&(p===path||p.startsWith(path+'.')))fragments.delete(k);
    }
    delete parent[key];
    return;
  }
  let value=op[type];
  // Only convert unambiguous scalar encodings for the declared target.
  if(compact&&type==='text'&&typeof value==='string'){
    if(schema.type==='integer'&&/^(?:0|[1-9]\d*)$/.test(value)&&Number.isSafeInteger(Number(value))){
      type='number';value=Number(value);
    }else if(schema.type==='boolean'&&['true','false'].includes(value)){
      type='flag';value=value==='true';
    }else if(schema.enum&&!schema.enum.includes(value)){
      const matches=schema.enum.filter(item=>typeof item==='string'&&item.toLowerCase()===value.trim().toLowerCase());
      if(matches.length===1)value=matches[0];
    }
  }
  if(type==='text'&&schema.type==='string'&&shortText(value))validString(schema,value);
  else if(type==='number'&&schema.type==='integer'&&Number.isSafeInteger(value)){}
  else if(type==='flag'&&schema.type==='boolean'&&typeof value==='boolean'){}
  else if(type==='texts'&&schema.type==='array'&&schema.items.type==='string'&&Array.isArray(value)&&value.length<=(schema.maxItems??120)&&value.length<=draftPacketLimits.items&&value.every(shortText)){
    for(const item of value)validString(schema.items,item);
  }else if(type==='empty'&&schema.type==='array'&&value===true)value=[];
  else throw Error('短字段值类型或长度不符合导演规范');
  if(schema.type==='array'&&value.length<(schema.minItems??0))throw Error('导演草稿数组元素不足');
  // Replacing an array also replaces the text fragments of its descendants.
  const prefix=JSON.parse(fragmentKey);
  for(const k of fragments.keys()){
    const p=JSON.parse(k);
    if(p[0]===prefix[0]&&p[1]===prefix[1]&&(p[2]===prefix[2]||schema.type==='array'&&(prefix[2]===''||p[2].startsWith(prefix[2]+'.'))))fragments.delete(k);
  }
  parent[key]=structuredClone(value);
}
function unfinished(fragments){
  return [...fragments].filter(([,state])=>!state.done).map(([k,state])=>{
    const [section,entryId,path]=JSON.parse(k);return {section,...(entryId?{entryId}:{}),path,nextChunk:state.chunks.length};
  });
}
export function createDirectorDrafts({now=Date.now,checkpoints=null}={}){
  const drafts=new Map();
  const prune=()=>{for(const [id,d] of drafts)if(now()-d.touched>=ttl)drafts.delete(id);};
  function get(id,owner){
    prune();
    let d=drafts.get(id);
    if(!d&&checkpoints){
      const saved=checkpoints.load('draft',owner);
      if(saved?.id===id&&saved.source&&Array.isArray(saved.fragments)&&saved.modern){
        d={...saved,owner,fragments:new Map(saved.fragments),touched:now()};drafts.set(id,d);
      }
    }
    if(!d||d.owner!==owner)throw Error('当前会话找不到导演草稿或草稿已过期；请重新建立草稿');
    d.touched=now();return d;
  }
  function execute(input,owner){
    if(typeof owner!=='string'||!owner)throw Error('导演草稿需要可识别的会话');
    if(JSON.stringify(input??{}).length>maxPart)throw Error('单次导演草稿参数过长；请逐模块或逐镜写入，禁止截断内容');
    switch(input?.action){
      case 'start':{
        checkKeys(input,['action','title','creative']);
        if(typeof input.title!=='string'||!input.title.trim()||!isObject(input.creative)||!isObject(input.creative.request)||!isObject(input.creative.treatment))throw Error('导演草稿需要标题及完整 creative');
        prune();if(drafts.size>=maxDrafts)throw Error('临时导演草稿容量已满，请稍后重试');
        const id=randomUUID(),source=structuredClone({title:input.title,creative:input.creative,storyboard:{visualBible:{subjects:[],locations:[]},shots:[]}});
        drafts.set(id,{owner,source,fragments:new Map(),touched:now()});return summarize(id,source);
      }
      case 'status':{
        checkKeys(input,['action','draftId']);
        const d=activeView(get(input.draftId,owner));
        const script=d.compact?draftScript(scriptView(d.source),d.fragments):null;
        const pending=unfinished(d.fragments);
        return {...openSummary(d),...(script?{scriptPreview:script}:{}),
          ...(d.lastWrite?{lastWrite:structuredClone(d.lastWrite)}:{}),
          unfinished:pending.slice(0,20),unfinishedCount:pending.length};
      }
      case 'write':{
        checkKeys(input,['action','draftId','part']);
        checkKeys(input.part,Object.keys(parts));
        const entries=Object.entries(input.part);
        if(entries.length!==1)throw Error('每次仅写入一个模块或一个镜头条目');
        const [key,raw]=entries[0],value=structuredClone(raw);
        if(key==='typographyPlan'?!Array.isArray(value):!isObject(value))throw Error('导演草稿模块格式无效');
        const d=get(input.draftId,owner),source=structuredClone(d.source),s=source.storyboard,v=s.visualBible;
        if(key==='style')v.style=value;
        else if(key==='subject')upsert(v.subjects,value,'id',12);
        else if(key==='location')upsert(v.locations,value,'id',12);
        else if(key==='shot')upsert(s.shots,value,'id',120);
        else if(key==='reference')upsert(s.references??=[],value,'id',9);
        else if(key==='group')upsert(s.groups??=[],value,'id',75);
        else if(key==='editorial'||key==='campaign')s[key]=value;
        else if(key==='visualDesign'){
          checkKeys(value,Object.keys(parts.visualDesign.properties));
          s.visualDesign={...value,effects:s.visualDesign?.effects??[],...(s.visualDesign?.motionDesign?{motionDesign:s.visualDesign.motionDesign}:{})};
        }else{
          if(!s.visualDesign)throw Error('请先写入 visualDesign 主设计，再写效果和动态事件');
          if(key==='effect')upsert(s.visualDesign.effects,value,'shotId',120);
          else{
            const m=s.visualDesign.motionDesign??={events:[]};
            if(key==='motionArt')m.art=value;
            else if(key==='motionEvent')upsert(m.events,value,'shotId',120);
            else m[key]=value;
          }
        }
        if(JSON.stringify(source).length>maxDraft)throw Error('导演草稿容量超限，请精简冗余文字但保留创意及约束');
        // Legacy whole-entry replacement must not leave orphaned fragment state.
        for(const k of d.fragments.keys()){
          const [section,entryId]=JSON.parse(k);
          if(section===key&&(!own(listSections,key)||entryId===value[listSections[key][0]]))d.fragments.delete(k);
        }
        d.source=source;return summarize(input.draftId,source);
      }
      default:throw Error('导演草稿动作无效');
    }
  }
  function persist(d,id=d.id){
    if(d.modern&&checkpoints){const {source,fragments,creationId,compact}=d;checkpoints.save('draft',d.owner,{id,source,fragments:[...fragments],creationId,compact,modern:true,startedAt:d.startedAt,lastWrite:d.lastWrite});}
  }
  // Packets may arrive out of order. Only infer position from known timeline values.
  function linkedView(source,options){
    const s=source.storyboard;
    const storyboard={...s,shots:s.shots.map(shot=>({...shot})),visualDesign:{...s.visualDesign}};
    const view={...source,storyboard};
    deriveDraftLinks(view,options);
    return view;
  }
  // Infer adjacent starts for preview, never the unconfirmed end of a draft.
  const scriptView=source=>linkedView(source,{inferEnd:false});
  function handoffWarnings(source){
    const s=source.storyboard;
    const events=s.visualDesign?.motionDesign?.events;
    if(!events?.length)return {};
    const starts=new Map(s.shots.map(shot=>[shot.id,shot.startMs]));
    const warnings=[];
    for(const event of events){
      const start=starts.get(event.shotId);
      if(!Number.isInteger(start))continue;
      const issue=handoffIssue(event,start===0);
      if(issue)warnings.push(issue);
      if(warnings.length===5)break;
    }
    return warnings.length?{handoffWarnings:warnings}:{};
  }
  const visualSections=new Set(['visualDesign','motionArt','effect','motionEvent','typographyPlan','referenceTransfer']);
  function natural(d){
    const request=d.source.creative.request;
    return !!(d.modern&&d.compact&&request.goal&&photographyOnly(request,recommendCreativeDirection(request).type));
  }
  // Old compact drafts may have a partial CGI subtree. Retain the saved
  // snapshot until a successful edit. Never change a frozen production plan.
  function cleanPhoto(source,fragments){
    delete source.storyboard.visualDesign;
    for(const key of fragments.keys())if(visualSections.has(JSON.parse(key)[0]))fragments.delete(key);
  }
  function needsConcept(d){
    if(!d.compact||!d.creationId||!d.source.creative.request.goal)return false;
    const request=d.source.creative.request,direction=recommendVisualDirection(request,recommendCreativeDirection(request).type);
    return direction.approach==='cgi_tvc'&&direction.commercialDesignRequired;
  }
  function activeView(d){
    if(!d.source.storyboard.visualDesign||!natural(d))return d;
    const view={...d,source:structuredClone(d.source),fragments:new Map(d.fragments)};
    cleanPhoto(view.source,view.fragments);
    if(visualSections.has(view.lastWrite?.section))delete view.lastWrite;
    return view;
  }
  function openSummary(d){
    const summary=summarize(d.id,d.source);
    if(!d.compact)return {...summary,...handoffWarnings(d.source)};
    const source=structuredClone(d.source);
    deriveExactFields(source,unfinished(d.fragments));
    const guide=draftGuide.guide(source);
    if(source.storyboard.visualBible.subjects.length&&needsConcept(d)){
      guide.conceptPreflight=conceptPreflight(source,unfinished(d.fragments));
      if(!guide.conceptPreflight.ready&&!source.storyboard.shots.length)
        guide.fieldGuide=draftGuide.lookup({sections:['visualDesign','motionArt']}).sections;
    }
    return {...summary,...handoffWarnings(source),...creativeWarnings(source),preflight:preflight(source),...guide};
  }
  function open(input,request,owner,creationId){
    checkKeys(input,['title','compact']);
    if(input.compact!==undefined&&typeof input.compact!=='boolean')throw Error('compact 必须为布尔值');
    if(typeof input.title!=='string'||!input.title.trim()||input.title.length>80||!isObject(request))throw Error('请先完成导演简报，再用短标题建立草稿');
    if(typeof owner!=='string'||!owner)throw Error('导演草稿需要可识别的会话');
    // A repeated open with identical current creation + title + brief is
    // idempotent. Never re-open on JSON transport failure or erase progress.
    if(creationId&&input.compact===true){
      prune();
      const candidates=[...drafts.values()].filter(d=>d.owner===owner&&d.modern&&d.compact);
      const saved=checkpoints?.load('draft',owner);
      if(saved?.id&&!candidates.some(d=>d.id===saved.id))candidates.push({...saved,owner});
      const prior=candidates.find(d=>d.creationId===creationId&&d.source?.title===input.title&&digest(d.source?.creative?.request)===digest(request));
      if(prior){const d=activeView(get(prior.id,owner));return {...openSummary(d),resumed:true,unfinishedCount:unfinished(d.fragments).length};}
    }
    const source=structuredClone({title:input.title,creative:{request,treatment:{}},storyboard:{visualBible:{subjects:[],locations:[]},shots:[]}});
    if(JSON.stringify(source).length>maxDraft)throw Error('导演草稿容量超限');
    prune();if(drafts.size>=maxDrafts)throw Error('临时导演草稿容量已满，请稍后重试');
    const id=randomUUID(),d={id,owner,source,fragments:new Map(),modern:true,compact:input.compact===true,creationId,startedAt:now(),touched:now()};persist(d);drafts.set(id,d);
    return {...openSummary(d),...(d.compact?{nextAction:'先调用 cgi_director_draft_outline，只写开场、展开、收尾各一句，每句尽量 40 字内。风格、声音稍后补。'}:{})};
  }
  // A transport retry may arrive after the first write committed. Never
  // replace earlier text, partial chunks or a more advanced timeline here.
  function outline(input,owner){
    const paths=['hook','development','ending'];
    checkKeys(input,['draftId',...paths]);
    const {draftId}=input,d=get(draftId,owner);
    const treatment=d.source.creative.treatment;
    if(paths.some(path=>own(treatment,path)||d.fragments.has(JSON.stringify(['treatment','',path])))){
      const preview=draftScript(scriptView(d.source),d.fragments);
      return {draftId,status:'retained',committed:false,
        ...(preview?{scriptPreview:preview}:{}),
        notice:'已有脚本或片段，已保留原文。查 status 后只用 patch 补缺或按用户要求修改。'};
    }
    const fields=paths.map(path=>({path,text:input[path]}));
    for(const {path,text} of fields){
      if(typeof text!=='string'||!text.trim()||[...text].length>160||/https?:\/\/|Bearer\s|[\x00-\x08]/iu.test(text))
        throw new DraftFieldError([{code:'DRAFT_VALUE',section:'treatment',path,message:'请写一句 1–160 字的纯画面描述，不含链接或凭据。'}],false);
    }
    const result=write({draftId,section:'treatment',fields},owner,false);
    return {...result,progressHint:'三段初稿已保存。沿用原文，用 batch 的 bundle 合写 treatment.coreMessage、treatment.visualStyle、treatment.soundDesign 和 style 各字段。单主体和单场景可省略 entryId，后续镜头沿用返回的 ID。',
      ...outlineAdvice(input,d.source.creative.request)};
  }
  function write(input,owner,batch){
    // Authentication, expiry and failed persistence are not field revisions.
    const d=get(input?.draftId,owner);
    if(Buffer.byteLength(JSON.stringify(input))>draftBatchLimits.bytes)requestLimit(batch);
    if(batch){
      try{checkKeys(input,['draftId','packets']);}
      catch(error){throw new DraftFieldError([{code:'DRAFT_PACKET',message:error.message}],true);}
      if(!Array.isArray(input.packets)||!input.packets.length)
        throw new DraftFieldError([{code:'DRAFT_PACKET',message:'缺少 packets'}],true);
      if(input.packets.length>draftBatchLimits.packets)requestLimit(true);
    }
    const source=structuredClone(d.source),fragments=structuredClone(d.fragments);
    const issues=[],packets=batch?input.packets:[input];
    if(natural(d)){
      cleanPhoto(source,fragments);
      if(packets.some(p=>visualSections.has(p?.section))){
        if(!packets.every(p=>visualSections.has(p?.section)))
          throw new DraftFieldError([{code:'PHOTO_FIELDS',message:'自然摄影请仅写普通分镜。'}],batch);
        commit(d,source,fragments,visualSections.has(d.lastWrite?.section)?undefined:d.lastWrite);
        return {draftId:d.id,status:'retained',committed:false,notice:'当前为自然摄影，已排除不适用的特效模块。保留原镜头，勿补特效、重开简报或改风格。时间线完整后直接编译。'};
      }
    }
    const written=packets.map((raw,i)=>{
      const index=batch?i:undefined;
      try{
        if(batch&&isObject(raw)&&own(raw,'values')){
          const {values,...rest}=raw;
          if(!isObject(values)||own(rest,'fields'))throw Error('values 用扁平路径键值，与 fields 二选一');
          const fields=Object.entries(values).map(([path,value])=>{
            const type=Array.isArray(value)?'texts':typeof value==='boolean'?'flag':typeof value==='number'?'number':'text';
            return {path,[type]:value};
          });
          raw={...rest,fields};
        }
        if(batch)checkKeys(raw,['section','entryId','shotNo','fields']);
        const packet=validatePacket(raw,d.compact?source.storyboard:null);
        const fields=applyPacket(source,fragments,packet,issues,index,d.compact);
        return {section:packet.section,...(packet.entryId?{entryId:packet.entryId}:{}),written:fields.map(f=>f?.path)};
      }catch(error){
        issues.push({code:'DRAFT_PACKET',...(batch?{packet:i}:{}),message:(batch?'packets['+i+'] ':'')+error.message});
      }
    });
    if(issues.length)throw new DraftFieldError(issues,batch,issues.some(i=>i.code==='DRAFT_LIMIT')||packets.some(p=>p?.fields?.length>draftPacketLimits.fields));
    const guidance=d.compact?draftGuide.guide(source,d.source):{};
    const view=d.compact?linkedView(source):source;
    if(d.compact){
      const addingShot=source.storyboard.shots.length>d.source.storyboard.shots.length;
      if((addingShot||!source.storyboard.shots.length&&source.storyboard.visualBible.subjects.length)&&needsConcept(d)){
        const check=conceptPreflight(view,unfinished(fragments));
        // Keep the automatic choice provisional until the first shot commits.
        // An authored route always stays in the source and wins over ranking.
        const choice=source.storyboard.visualDesign?.creativeSelection;
        if(check.ready&&check.ranking&&!choice.selectedRoute){
          if(addingShot)choice.selectedRoute=check.selectedRoute;
          else view.storyboard.visualDesign.creativeSelection={...choice,selectedRoute:check.selectedRoute};
        }
        if(addingShot&&!check.ready)return {draftId:input.draftId,status:'needs_revision',committed:false,
          conceptPreflight:check,issues:[check],nextTool:'cgi_director_draft_batch',notice:'本次未写入。先补创意，再重发本镜。'};
        if(!addingShot){
          const {ranking,...summary}=check;
          guidance.conceptPreflight=ranking&&written.some(w=>w.section==='visualDesign'&&w.written.some(p=>p.startsWith('creativeSelection.candidates.')))?check:summary;
          if(guidance.fieldGuide?.editorial||!primaryProduct(d.source.storyboard)&&primaryProduct(source.storyboard))
            guidance.fieldGuide={...guidance.fieldGuide,...draftGuide.lookup({sections:['visualDesign','motionArt']}).sections};
          if(!check.ready&&guidance.fieldGuide?.shot)
            guidance.fieldGuide=draftGuide.lookup({sections:['visualDesign','motionArt']}).sections;
          if(check.ready&&!conceptPreflight(linkedView(d.source),unfinished(d.fragments)).ready)
            guidance.fieldGuide={...guidance.fieldGuide,...draftGuide.lookup({sections:['shot','effect','motionEvent']}).sections};
        }
      }
      const warnings=creativeWarnings(view).creativeWarnings;
      if(warnings){
        const previous=creativeWarnings(linkedView(d.source)).creativeWarnings??[];
        const fresh=warnings.filter(w=>!previous.some(old=>isDeepStrictEqual(old,w)));
        if(fresh.length)guidance.creativeWarnings=fresh;
      }
      const ready=(value,parts)=>['coreMessage','hook','ending'].every(key=>
        value.creative.treatment[key]?.trim()&&parts.get(JSON.stringify(['treatment','',key]))?.done!==false);
      if(ready(source,fragments)&&!ready(d.source,d.fragments)&&!draftScript(scriptView(d.source),d.fragments)){
        const chars=Array.from(source.creative.treatment.coreMessage);
        guidance.progressSummary=chars.slice(0,160).join('')+(chars.length>160?'…':'');
        guidance.progressHint='核心信息、开场和结尾已暂存。简述创意后继续分镜，不等确认。';
      }else{
        const stage=s=>{
          const shots=s.storyboard.shots;
          if(!shots.length)return 0;
          const complete=shots.every(x=>x.action&&x.camera?.composition&&x.beat?.subjectMotion);
          return complete&&shots.some(x=>x.endMs===s.creative.request.durationSeconds*1000)?2:1;
        };
        const next=stage(source);
        if(next>stage(d.source)){
          guidance.progressSummary=next===2?'已暂存 '+source.storyboard.shots.length+' 个镜头的动作与构图，接下来核对衔接和高潮。':'分镜已开始暂存，正在安排商品动作、构图和镜头节奏。';
        }
      }
      if(!guidance.progressSummary&&!source.storyboard.shots.length){
        if(!d.source.storyboard.visualBible.subjects.length&&source.storyboard.visualBible.subjects.length)
          guidance.progressSummary='已开始记录主体资料，核对可用依据。';
        else if(!d.source.storyboard.visualDesign?.creativeSelection&&source.storyboard.visualDesign?.creativeSelection)
          guidance.progressSummary='已开始编写商品创意，核对动作与视觉变化。';
      }
      if(written.some(p=>p.section==='shot')){
        // Count committed action and composition pairs, never a recommended total.
        const count=story=>story.shots.filter(x=>x.action&&x.camera?.composition&&x.beat?.subjectMotion).length;
        const done=count(view.storyboard);
        if(done!==count(d.source.storyboard)){
          const elapsed=Number.isFinite(d.startedAt)?' · 建稿后 '+Math.max(0,Math.floor((now()-d.startedAt)/1000))+' 秒':'';
          guidance.progressSummary='分镜已暂存 '+done+' 个镜头的动作与构图'+elapsed;
        }
        const ordered=view.storyboard.shots.filter(s=>Number.isInteger(s.startMs)).sort((a,b)=>a.startMs-b.startMs);
        const links=shotLinks(ordered,{partial:true});
        if(links.length)guidance.shotLinkIssues=links.slice(0,6);
      }
      if(written.some(p=>p.section==='shot'||p.section==='treatment')){
        const next=draftScript(scriptView(source),fragments),prior=draftScript(scriptView(d.source),d.fragments);
        if(next?.kind==='outline'&&!isDeepStrictEqual(next.lines,prior?.lines))
          Object.assign(guidance,outlineAdvice(source.creative.treatment,source.creative.request));
        if(next&&!isDeepStrictEqual(next,prior)&&(!prior||next.kind==='timeline')){
          guidance.scriptPreview=next;
          // Keep the latest version available to status, without adding one
          // full chat card per field correction. Compilation shows the final cut.
          if(prior?.kind==='timeline')guidance.timelineRevision=true;
          if(next.kind==='timeline'&&natural(d)&&!guidance.shotLinkIssues){
            const section=!source.storyboard.editorial?'editorial':null;
            if(section){
              guidance.nextTool='cgi_director_draft_batch';
              guidance.fieldGuide=draftGuide.lookup({sections:[section]}).sections;
              guidance.fieldHelp='先补 editorial，再直接编译。无需特效模块。';
            }else{
              guidance.nextTool='cgi_director_compile_draft';
              guidance.nextArgs={draftId:d.id};
            }
          }
          guidance.progressSummary??=next.kind==='timeline'?'分镜时间线已暂存。':'脚本初稿已暂存。';
          guidance.progressHint=next.kind==='outline'?'三段初稿已暂存，继续分镜，不重复卡片内容。':'分镜脚本已暂存。按 shotLinkIssues 修正衔接，继续校验。';
        }
      }
    }
    if(d.compact&&!guidance.progressSummary&&Number.isFinite(d.startedAt)&&!isDeepStrictEqual(source,d.source)){
      const seconds=Math.max(0,Math.floor((now()-d.startedAt)/1000));
      const done=source.storyboard.shots.filter(x=>x.action&&x.camera?.composition&&x.beat?.subjectMotion).length;
      const stage=done?'核对镜头衔接':source.storyboard.visualDesign?.creativeSelection?'设计商品动作':'整理商品与美术资料';
      if(seconds>=30)guidance.progressSummary=stage+' · 已写 '+done+' 镜 · 建稿后 '+seconds+' 秒';
    }
    // Only persist the paths of the latest committed change. Failed or
    // replayed requests cannot advance this checkpoint.
    const lastWrite=written.at(-1);
    commit(d,source,fragments,{section:lastWrite.section,...(lastWrite.entryId?{entryId:lastWrite.entryId}:{}),paths:[...lastWrite.written]});
    const pending=unfinished(fragments);
    const scoped=batch?pending:pending.filter(p=>p.section===written[0].section&&p.entryId===written[0].entryId);
    return {draftId:input.draftId,status:'written',committed:true,...guidance,...handoffWarnings(view),...(batch?{written}:written[0]),
      unfinished:scoped.slice(0,10),unfinishedCount:pending.length};
  }
  const patch=(input,owner)=>write(input,owner,false);
  const batch=(input,owner)=>write(input,owner,true);
  function applyPacket(source,fragments,input,issues,packet,draftCompact){
    const fields=[];
    // Split on field boundaries only. All groups share the uncommitted clone.
    let group=[],bytes=2;
    const flush=()=>{
      fields.push(...applyFields(source,fragments,{...input,fields:group},issues,packet,fields.length,draftCompact));
      group=[];bytes=2;
    };
    for(const op of input.fields){
      const size=Buffer.byteLength(JSON.stringify(op)??'null');
      if(size+2>draftBatchLimits.groupBytes){
        issues.push({code:'DRAFT_LIMIT',section:input.section,message:'单字段超过'+draftBatchLimits.groupBytes+'字节，文本请分段，数组请逐项写入。'});
        return fields;
      }
      if(group.length&&(group.length>=draftPacketLimits.chunkFields||bytes+size+1>draftBatchLimits.groupBytes))flush();
      bytes+=size+(group.length?1:0);group.push(op);
    }
    if(group.length)flush();
    if(input.section==='motionEvent'&&fields.some(f=>f?.path==='kind')&&!fields.some(f=>f?.path==='turnMs'&&own(f,'number'))){
      const [root,key]=sectionTarget(source,input.section,input.entryId);
      if(root[key].kind==='hold')delete root[key].turnMs;
    }
    return fields;
  }
  function applyFields(source,fragments,input,issues,packet,offset,draftCompact){
    const [root,key]=sectionTarget(source,input.section,input.entryId);
    const identity=listSections[input.section]?.[0];
    const fields=input.fields.map(op=>{
      const path=canonicalDraftPath(input.section,op?.path);
      return path===op?.path?op:{...op,path};
    });
    for(const [field,op] of fields.entries()){
      const path=typeof op?.path==='string'&&op.path.length<=draftPacketLimits.path?op.path:'';
      const label=(packet===undefined?'':'packets['+packet+'] ')+input.section+(path?'.'+path:'');
      let target;
      try{
        if(identity&&op?.path===identity&&op.text===input.entryId){
          checkKeys(op,['path','text']);
          continue;
        }
        if(input.section==='motionEvent'&&['turnMs','handoff'].includes(op?.path)&&op.empty===true){
          checkKeys(op,['path','empty']);
          delete root[key][op.path];
          if(op.path==='handoff'){
            for(const child of ['via','connection'])
              fragments.delete(JSON.stringify([input.section,input.entryId,'handoff.'+child]));
          }
          continue;
        }
        if(input.section==='effect'&&(path==='handoff'||path.startsWith('handoff.')))
          throw Error('衔接属于 motionEvent，请用相同 entryId 修改 motionEvent。首镜禁止 handoff，后续镜头填写上一镜如何进入本镜。');
        target=leafTarget(root,key,patchSections[input.section],op?.path,identity);
        writeField(target,op,fragments,JSON.stringify([input.section,input.entryId??'',op.path]),draftCompact);
        if(input.section==='visualDesign'&&path==='artDirection'&&!op.more&&!target.parent[target.key]?.trim())
          throw Error('商业美术必须是非空文本，请说明商品材质、光线和空间');
      }catch(error){
        const hint=target?'。'+fieldHint(target.schema,path?null:identity):'';
        issues.push({field:offset+field,...(input.entryId?{entryId:input.entryId}:{}),code:!target?'DRAFT_PATH':target.schema.enum?'DRAFT_ENUM':own(op,'chunk')?'DRAFT_CHUNK':'DRAFT_VALUE',...(packet===undefined?{}:{packet}),section:input.section,path,message:label+' '+error.message+hint});
      }
    }
    return fields;
  }
  function commit(d,source,fragments,lastWrite){
    if(JSON.stringify(source).length>maxDraft||JSON.stringify([...fragments]).length>maxDraft*2)throw Error('导演草稿容量超限，请精简冗余文字但保留创意及约束');
    if(isDeepStrictEqual(d.source,source)&&isDeepStrictEqual(d.fragments,fragments))return;
    const change={source,fragments,lastWrite};
    persist({...d,...change});
    Object.assign(d,change);
  }
  function seven(id,owner,input){
    const d=get(id,owner);
    if(!d.compact||!d.modern)throw Error('请沿用当前草稿的逐镜写入方式');
    const source=read(id,owner,{production:true});
    const request=source.creative.request;
    buildSeven(source,input,recommendVisualDirection(request,recommendCreativeDirection(request).type));
    commit(d,source,d.fragments,{section:'shot',entryId:'shot_7',paths:['action']});
  }
  function progress(id,owner){
    const d=get(id,owner);
    const count=d.source.storyboard.shots.filter(s=>s.action&&s.camera?.composition&&s.beat?.subjectMotion).length;
    return '已写 '+count+' 镜'+(Number.isFinite(d.startedAt)?' · 建稿后 '+Math.max(0,Math.floor((now()-d.startedAt)/1000))+' 秒':'');
  }
  function compactMode(id,owner){return get(id,owner).compact===true;}
  function read(id,owner,{production=false}={}){
    const d=get(id,owner),source=structuredClone(d.source),fragments=new Map(d.fragments);
    if(natural(d))cleanPhoto(source,fragments);
    const pending=unfinished(fragments);
    if(pending.length)throw Error('导演草稿有未完成文本片段；请先用 status 核对并续写：'+JSON.stringify(pending.slice(0,5)));
    // The model cannot opt out of the new route contract in new production
    // drafts. Old frozen projects/full-input callers remain compatible.
    if(d.compact)deriveExactFields(source);
    const visual=source.storyboard.visualDesign;
    if(production&&d.modern&&source.storyboard.visualBible.subjects.some(s=>s.kind==='product')){
      const request=source.creative.request,direction=recommendVisualDirection(request,recommendCreativeDirection(request).type);
      if(direction.approach==='cgi_tvc'&&direction.commercialDesignRequired&&!visual?.creativeSelection)
        throw new StoryboardLayoutError([{code:'CGI_CREATIVE_SELECTION_REQUIRED',severity:'error',path:'storyboard.visualDesign.creativeSelection',message:'新商品 CGI 草稿缺少创意筛选契约',expected:'candidates（快速1项或专业3项）、selectedRoute、selectionReason、artLock',actualType:'missing',recommendation:'通过短字段 patch 补完当前商品真实创意候选及统一美术后重新编译。'}]);
      if(direction.approach==='cgi_tvc'&&direction.commercialDesignRequired&&visual?.creativeSelection?.candidates?.length){
        const missing=visual.creativeSelection.candidates.flatMap((c,i)=>Object.keys(decisionLimits).filter(k=>!c?.[k]).map(k=>i+'.'+k));
        if(missing.length)throw new StoryboardLayoutError([{code:'CGI10_REQUIRED',severity:'error',path:'storyboard.visualDesign.creativeSelection.candidates.'+missing[0],message:'创意决策缺项 '+missing.join('、'),expected:'anchor、payoff、swapLoss',actualType:'missing',recommendation:decisionHelp}]);
      }
    }
    // Shots and motion events may be written in any order; canonical timeline
    // is identical to the original compiler contract.
    const s=source.storyboard;
    s.shots.sort((a,b)=>a.startMs-b.startMs);
    const m=s.visualDesign?.motionDesign;
    if(m){
      const order=new Map(s.shots.map((s,i)=>[s.id,i]));
      m.events.sort((a,b)=>(order.get(a.shotId)??-1)-(order.get(b.shotId)??-1));
    }
    return source;
  }
  return {execute,open,outline,patch,batch,read,seven,progress,compactMode,isPhoto:(id,owner)=>natural(get(id,owner)),assertCreation(id,owner,creationId){const d=get(id,owner);if(d.creationId&&d.creationId!==creationId)throw Error('草稿属于其他创作，请使用当前创作的草稿ID');},clear:()=>drafts.clear()};
}

// Only exact duplicate contract fields. No guessed facts, timing, action,
// direction or overriding authored conflicting fields; the full compiler
// continues to validate all derived fields and the preview digest.
function deriveExactFields(source,pending=[]){
  deriveDraftLinks(source);
  const product=primaryProduct(source.storyboard);
  if(product&&!Object.hasOwn(product,'name')&&source.creative.request.subject)
    product.name=source.creative.request.subject;
  // An illustrative product without asserted facts has no evidence to cite.
  if(product?.knowledge?.status==='illustrative'&&!Object.hasOwn(product.knowledge,'facts')&&
    product.knowledge.unknowns?.length&&!product.knowledge.researchId)product.knowledge.facts=[];
  for(const fact of product?.knowledge?.facts??[]){
    const evidence=identityEvidence(product,source.creative.request,fact);
    if(evidence)fact.evidence=evidence;
  }
  const s=source.storyboard,v=s.visualDesign;
  const fill=(obj,key,value)=>{if(obj&&!Object.hasOwn(obj,key)&&value!==undefined)obj[key]=structuredClone(value);};
  for(const shot of s.shots){
    if(typeof shot.action==='string'&&shot.action.length<=parts.shot.properties.beat.properties.visibleChange.maxLength)fill(shot.beat,'visibleChange',shot.action);
  }
  if(!v)return;
  const choice=v.creativeSelection;
  if(choice?.candidates?.length===1&&creativeDepth(source.creative.request)==='quick')
    fill(choice,'selectedRoute',choice.candidates[0]?.route);
  if(!s.shots.length&&choice?.candidates?.length===3&&!choice.selectedRoute){
    const check=conceptPreflight(source,pending);
    if(check.ready)fill(choice,'selectedRoute',check.selectedRoute);
  }
  const selected=choice?.candidates?.find(c=>c?.route===choice.selectedRoute);
  if(selected?.feature?.aspect&&selected.feature.basis&&selected.feature.statement)fill(v.productIdea,'feature',selected.feature);
  if(typeof selected?.concept==='string')fill(s.campaign,'concept',selected.concept);
  if(typeof s.campaign?.heroShotId==='string')fill(v,'heroShotId',s.campaign.heroShotId);
  if(typeof v.heroShotId==='string')fill(s.campaign,'heroShotId',v.heroShotId);
  const focused=s.visualBible.subjects.filter(p=>p.kind==='product'&&s.editorial?.focusSubjectIds?.includes(p.id));
  if(focused.length===1)fill(v.productIdea,'subjectId',focused[0].id);
  // Reuse authored values only on the derived copy. Explicit edits always win.
  for(const event of v.motionDesign?.events??[]){
    const effect=v.effects?.find(e=>e.shotId===event.shotId);
    if(effect?.element)fill(event,'element',effect.element);
    if(event.kind==='hold')fill(event,'tempo','hold');
  }
  if(selected?.technique){
    const effect=v.effects?.find(e=>e.shotId===v.climaxShotId);
    fill(effect,'technique',selected.technique);
  }
  const proof=s.campaign?.evidence?.filter(e=>e?.kind==='observable_feature');
  if(proof?.length===1&&proof[0].observation===v.productIdea?.feature?.statement)
    fill(v.productIdea,'proofShotId',proof[0].shotId);
  const shot=s.shots.find(x=>x.id===v.climaxShotId),peak=v.productionDesign?.peak;
  if(shot&&peak){
    if(typeof shot.entryState==='string')fill(peak,'start',shot.entryState);
    if(typeof shot.exitState==='string')fill(peak,'end',shot.exitState);
    const event=v.motionDesign?.events?.find(e=>e.shotId===shot.id);
    if(typeof peak.turn==='string')fill(event,'midState',peak.turn);
    if(typeof event?.midState==='string')fill(peak,'turn',event.midState);
    if(typeof peak.start==='string')fill(shot,'entryState',peak.start);
    if(typeof peak.end==='string')fill(shot,'exitState',peak.end);
  }
}

// Cheap field-presence preflight for compact drafts. The authoritative compiler
// still checks semantic, cross-field, reference and user constraints.
function preflight(source){
  const missing=[];
  const visit=(value,schema,path)=>{
    if(!schema||missing.length>=60)return;
    if(schema.type==='object'&&value&&typeof value==='object'){
      for(const key of schema.required??[])if(!Object.hasOwn(value,key)&&missing.length<60)missing.push(path+'.'+key);
      for(const [k,child] of Object.entries(schema.properties??{}))if(Object.hasOwn(value,k))visit(value[k],child,path+'.'+k);
    }else if(schema.type==='array'&&Array.isArray(value)){
      if(schema.minItems!==undefined&&value.length<schema.minItems)missing.push(path+' (至少 '+schema.minItems+' 项)');
      for(const [i,item] of value.entries())visit(item,schema.items,path+'.'+i);
    }
  };
  visit(source.creative.treatment,treatmentSchema,'treatment');
  const sb=source.storyboard;
  const count=sb.visualDesign?.creativeSelection?.candidates?.length;
  if(count===2||count===1&&creativeDepth(source.creative.request)==='professional')
    missing.push('visualDesign.creativeSelection.candidates (专业需 3 项)');
  const motion=sb.visualDesign?.motionDesign;
  if(motion){
    if(!motion.art)missing.push('motionArt');
    else visit(motion.art,parts.motionArt,'motionArt');
    for(const shot of sb.shots)if(!motion.events.some(e=>e.shotId===shot.id)&&missing.length<60)
      missing.push('motionEvent.'+shot.id);
  }
  if(!sb.visualBible.style)missing.push('style');else visit(sb.visualBible.style,vb.style,'style');
  for(const [key,part] of [['subjects','subject'],['locations','location']]){
    if(!sb.visualBible[key].length)missing.push(part);
    for(const item of sb.visualBible[key])visit(item,parts[part],part+'.'+item.id);
  }
  if(!sb.shots.length)missing.push('shot');
  for(const shot of sb.shots)visit(shot,parts.shot,'shot.'+shot.id);
  for(const part of ['editorial','campaign','visualDesign'])if(sb[part])visit(sb[part],parts[part],part);
  for(const [part,list] of [['effect',sb.visualDesign?.effects],['motionEvent',sb.visualDesign?.motionDesign?.events]])for(const item of list??[])visit(item,parts[part],part+'.'+item.shotId);
  const shotIds=new Set(sb.shots.map(s=>s.id)),subjectIds=new Set(sb.visualBible.subjects.map(s=>s.id));
  const locations=new Set(sb.visualBible.locations.map(l=>l.id)),refs=new Set((sb.references??[]).map(r=>r.id));
  const conflicts=[];
  function link(ids,id,path){
    if(id!==undefined&&!ids.has(id)&&conflicts.length<20)conflicts.push({code:'UNKNOWN_REFERENCE',path});
  }
  for(const shot of sb.shots){
    link(locations,shot.locationId,'shot.'+shot.id+'.locationId');
    for(const [i,id] of (shot.subjectIds??[]).entries())link(subjectIds,id,'shot.'+shot.id+'.subjectIds.'+i);
  }
  for(const [section,list] of [['effect',sb.visualDesign?.effects],['motionEvent',sb.visualDesign?.motionDesign?.events]])
    for(const row of list??[])link(shotIds,row.shotId,section+'.'+row.shotId);
  for(const group of sb.groups??[]){
    for(const [i,id] of (group.shotIds??[]).entries())link(shotIds,id,'group.'+group.id+'.shotIds.'+i);
    for(const [i,id] of (group.referenceIds??[]).entries())link(refs,id,'group.'+group.id+'.referenceIds.'+i);
  }
  const ordered=[...sb.shots].sort((a,b)=>a.startMs-b.startMs);
  for(const [i,shot] of ordered.entries()){
    const start=i?ordered[i-1].endMs:0;
    if(conflicts.length<20&&((start!==undefined&&shot.startMs!==undefined&&start!==shot.startMs)||shot.endMs<=shot.startMs))
      conflicts.push({code:'TIMELINE_CONFLICT',path:'shot.'+shot.id});
  }
  return {conflicts,missingCount:missing.length,truncated:missing.length>20,missing:missing.slice(0,20),notice:'仅列已建立模块的必填缺项；最终以 compile_draft 完整校验为准。'};
}
