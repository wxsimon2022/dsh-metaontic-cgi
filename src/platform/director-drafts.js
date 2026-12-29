import {createDraftGuide} from './draft-guide.js';
import {isDeepStrictEqual} from 'node:util';
import {digest} from '../providers/seedance/config.js';
import {recommendCreativeDirection} from '../businesses/director/creative-engine.js';
import {recommendVisualDirection} from '../businesses/director/visual-direction.js';
import {StoryboardLayoutError} from '../businesses/director/storyboard-layout.js';
// Short, typed calls stage director source without repeating a giant JSON payload.
// Drafts are session-local, bounded and ephemeral, never production projects.
import {randomUUID} from 'node:crypto';
import {creativeSchema,treatmentSchema} from '../businesses/director/schema.js';
import {directorShotSchema,storyboardSchema,visualBibleSchema,visualDesignSchema} from '../businesses/director/storyboard-schema.js';
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},sb=storyboardSchema.properties,vb=visualBibleSchema.properties,vd=visualDesignSchema.properties,md=vd.motionDesign.properties;
const visualHeader=object(Object.fromEntries(Object.entries(vd).filter(([k])=>!['effects','motionDesign'].includes(k))),visualDesignSchema.required.filter(k=>k!=='effects'));
const parts={
  style:vb.style,subject:vb.subjects.items,location:vb.locations.items,
  shot:directorShotSchema,reference:sb.references.items,group:sb.groups.items,
  editorial:sb.editorial,campaign:sb.campaign,visualDesign:visualHeader,
  effect:vd.effects.items,motionArt:md.art,motionEvent:md.events.items,
  typographyPlan:md.typographyPlan,referenceTransfer:md.referenceTransfer
};
export const directorDraftSchema=object({
  action:{type:'string',enum:['start','write','status']},draftId:str,title:str,creative:creativeSchema,
  part:object(parts,[])
},['action']);
// Small tool contracts: no model-generated nested storyboard JSON in the
// production path. Paths are resolved against the existing canonical schemas.
const patchSections={treatment:treatmentSchema,...parts};
const fieldSchema=object({
  path:{type:'string',maxLength:120,description:'字段相对路径，如 action、camera.path、knowledge.facts.0.statement；数组从 0 开始，根数组用空路径。条目 ID 由 entryId 提供，无需重复写入。campaign 转折使用 shift.visualChange。'},
  text:{type:'string',maxLength:240},number:{type:'integer'},flag:{type:'boolean'},
  texts:{type:'array',items:{type:'string',maxLength:240},maxItems:12},empty:{type:'boolean'},
  chunk:{type:'integer',minimum:0,description:'仅长文本分段使用，从 0 开始依次递增。'},
  more:{type:'boolean',description:'分段文本还有后续时填 true；最后一段省略或 false。'}
},['path']);
export const directorDraftOpenSchema=object({title:{type:'string',maxLength:80},compact:{type:'boolean'}},['title']);
export const directorDraftPatchSchema=object({
  draftId:str,section:{type:'string',enum:Object.keys(patchSections)},entryId:{type:'string',maxLength:80},
  fields:{type:'array',minItems:1,maxItems:12,items:fieldSchema}
},['draftId','section','fields']);
const batchPacketSchema=object({section:directorDraftPatchSchema.properties.section,entryId:directorDraftPatchSchema.properties.entryId,fields:directorDraftPatchSchema.properties.fields},['section','fields']);
export const directorDraftBatchSchema=object({draftId:str,packets:{type:'array',minItems:1,maxItems:4,items:batchPacketSchema}},['draftId','packets']);
export const draftBatchLimits=Object.freeze({packets:4,bytes:4800});
export const draftPacketLimits=Object.freeze({characters:900,bytes:1800,text:240,fields:12});
export const draftCompileSchema=object({draftId:str},['draftId']);
export const draftPrepareSchema=object({draftId:str,previewDigest:str},['draftId','previewDigest']);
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
const listSections={subject:['id',12],location:['id',12],shot:['id',120],reference:['id',9],group:['id',75],effect:['shotId',120],motionEvent:['shotId',120]};
export const draftGuide=createDraftGuide(patchSections,listSections);
export class DraftFieldError extends Error{
  constructor(issues,batch){
    const notice=(batch?'整批未写入，修正后重发整批':'本次未写入，修正后重发')+'。不确定时调用 cgi_director_draft_fields 查询对应模块。';
    super(issues.map(i=>i.message).join('；')+'。'+notice);
    this.result={status:'needs_revision',committed:false,issues,notice};
  }
}
function fitsPacket(input){
  const serialized=JSON.stringify(input);
  return serialized.length<=draftPacketLimits.characters&&Buffer.byteLength(serialized)<=draftPacketLimits.bytes;
}
// Split only at field boundaries. A fragment, array or enum is indivisible.
function splitPacket(input){
  if(fitsPacket(input))return [input];
  const parts=[];
  let current={...input,fields:[]};
  for(const field of input.fields){
    const next={...current,fields:[...current.fields,field]};
    if(fitsPacket(next)){current=next;continue;}
    if(current.fields.length)parts.push(current);
    current={...input,fields:[field]};
    if(!fitsPacket(current))throw Error('单个字段超过微包容量，请按 chunk 分段文本或按索引写数组');
  }
  parts.push(current);
  return parts;
}
function validatePacket(input,batch=false){
  checkKeys(input,['draftId','section','entryId','fields']);
  const l=draftPacketLimits;
  if(!batch&&Buffer.byteLength(JSON.stringify(input))>draftBatchLimits.bytes)
    throw Error('短字段草稿单次参数超限，最多4800 UTF-8字节，请按模块分批写入');
  if(!own(patchSections,input.section)||!Array.isArray(input.fields)||!input.fields.length||input.fields.length>l.fields)throw Error('短字段草稿模块或字段数无效');
  if(own(listSections,input.section)){
    if(typeof input.entryId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(input.entryId))throw Error('重复模块需要有效 entryId；保持同一条目 ID');
  }else if(own(input,'entryId'))throw Error('此模块不使用 entryId');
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
    return '用 texts 写字符串数组，最多 '+Math.min(12,schema.maxItems??12)+' 项'+(schema.items.enum?'，可选值 '+schema.items.enum.join('、'):'');
  }
  if(schema.type==='string')return schema.enum?'用 text，可选值 '+schema.enum.join('、'):'用 text，每段最多 '+Math.min(draftPacketLimits.text,schema.maxLength??Infinity)+' 字符';
  return schema.type==='integer'?'用 number 写整数':'用 flag 写布尔值';
}
function leafTarget(parent,key,schema,path,identity){
  if(typeof path!=='string'||path.length>120)throw Error('短字段路径无效');
  const root=parent[key];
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
    parent=container;key=index;schema=next;
    if(!own(parent,key)&&(schema.type==='object'||schema.type==='array'))parent[key]=schema.type==='object'?{}:[];
  }
  return {parent,key,schema};
}
const shortText=x=>typeof x==='string'&&[...x].length<=draftPacketLimits.text;
function validString(schema,value){
  if(typeof value!=='string'||schema.enum&&!schema.enum.includes(value)||schema.maxLength!==undefined&&value.length>schema.maxLength)throw Error('导演草稿文本或枚举不符合字段规范');
}
function writeField(target,op,fragments,fragmentKey){
  checkKeys(op,Object.keys(fieldSchema.properties));
  const {parent,key,schema}=target;
  const types=['text','number','flag','texts','empty'].filter(k=>own(op,k));
  if(types.length!==1)throw Error('每个短字段必须恰有一种值');
  const type=types[0],chunked=own(op,'chunk');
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
  let value=op[type];
  if(type==='text'&&schema.type==='string'&&shortText(value))validString(schema,value);
  else if(type==='number'&&schema.type==='integer'&&Number.isSafeInteger(value)){}
  else if(type==='flag'&&schema.type==='boolean'&&typeof value==='boolean'){}
  else if(type==='texts'&&schema.type==='array'&&schema.items.type==='string'&&Array.isArray(value)&&value.length<=(schema.maxItems??120)&&value.length<=12&&value.every(shortText)){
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
        const d=get(input.draftId,owner);return {...openSummary(d),unfinished:unfinished(d.fragments).slice(0,20),unfinishedCount:unfinished(d.fragments).length};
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
          checkKeys(value,Object.keys(visualHeader.properties));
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
    if(d.modern&&checkpoints){const {source,fragments,creationId,compact}=d;checkpoints.save('draft',d.owner,{id,source,fragments:[...fragments],creationId,compact,modern:true});}
  }
  function openSummary(d){
    const summary=summarize(d.id,d.source);
    if(!d.compact)return summary;
    const source=structuredClone(d.source);
    deriveExactFields(source);
    return {...summary,preflight:preflight(source),...draftGuide.guide(source)};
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
      if(prior){const d=get(prior.id,owner);return {...openSummary(d),resumed:true,unfinishedCount:unfinished(d.fragments).length};}
    }
    const source=structuredClone({title:input.title,creative:{request,treatment:{}},storyboard:{visualBible:{subjects:[],locations:[]},shots:[]}});
    if(JSON.stringify(source).length>maxDraft)throw Error('导演草稿容量超限');
    prune();if(drafts.size>=maxDrafts)throw Error('临时导演草稿容量已满，请稍后重试');
    const id=randomUUID(),d={id,owner,source,fragments:new Map(),modern:true,compact:input.compact===true,creationId,touched:now()};persist(d);drafts.set(id,d);
    return openSummary(d);
  }
  function patch(input,owner){
    validatePacket(input);
    const d=get(input.draftId,owner),source=structuredClone(d.source),fragments=structuredClone(d.fragments);
    const issues=[];
    const fields=applyPacket(source,fragments,input,issues);
    if(issues.length)throw new DraftFieldError(issues,false);
    const guidance=d.compact?draftGuide.guide(source,d.source):{};
    commit(d,source,fragments);
    const pending=unfinished(fragments);
    return {draftId:input.draftId,status:'written',...guidance,section:input.section,...(input.entryId?{entryId:input.entryId}:{}),written:fields.map(f=>f?.path),unfinished:pending.filter(p=>p.section===input.section&&p.entryId===input.entryId).slice(0,10),unfinishedCount:pending.length};
  }
  function batch(input,owner){
    checkKeys(input,['draftId','packets']);
    const l=draftBatchLimits,serialized=JSON.stringify(input);
    if(!Array.isArray(input.packets)||!input.packets.length||input.packets.length>l.packets||Buffer.byteLength(serialized)>l.bytes)throw Error('批量草稿参数超限，最多4包、4800 UTF-8字节，请按模块分批写入');
    const d=get(input.draftId,owner),source=structuredClone(d.source),fragments=structuredClone(d.fragments);
    const issues=[];
    const written=input.packets.map((p,i)=>{
      try{
        checkKeys(p,['section','entryId','fields']);
        const packet={...p,draftId:input.draftId};
        validatePacket(packet,true);
        const fields=applyPacket(source,fragments,packet,issues,i);
        return {section:p.section,...(p.entryId?{entryId:p.entryId}:{}),written:fields.map(f=>f?.path)};
      }
      catch(error){
        issues.push({packet:i,message:'packets['+i+'] '+error.message});
        return null;
      }
    });
    if(issues.length)throw new DraftFieldError(issues,true);
    const guidance=d.compact?draftGuide.guide(source,d.source):{};
    commit(d,source,fragments);
    const pending=unfinished(fragments);
    return {draftId:input.draftId,status:'written',...guidance,written,unfinished:pending.slice(0,10),unfinishedCount:pending.length};
  }
  function applyPacket(source,fragments,input,issues,packet){
    const fields=splitPacket(input).flatMap(part=>applyFields(source,fragments,part,issues,packet));
    // A hold clears old timing once per original packet, not per split.
    if(input.section==='motionEvent'&&fields.some(f=>f?.path==='kind')&&!fields.some(f=>f?.path==='turnMs'&&own(f,'number'))){
      const [root,key]=sectionTarget(source,input.section,input.entryId);
      if(root[key].kind==='hold')delete root[key].turnMs;
    }
    return fields;
  }
  function applyFields(source,fragments,input,issues,packet){
    const [root,key]=sectionTarget(source,input.section,input.entryId);
    const identity=listSections[input.section]?.[0];
    const fields=input.fields.map(op=>{
      if(input.section==='campaign'&&op?.path==='shift.visibleChange')return {...op,path:'shift.visualChange'};
      if(input.section==='visualDesign'&&typeof op?.path==='string'&&/^(candidates|selectedRoute|selectionReason|artLock)(\.|$)/.test(op.path))
        return {...op,path:'creativeSelection.'+op.path};
      return op;
    });
    for(const op of fields){
      const path=typeof op?.path==='string'&&op.path.length<=120?op.path:'';
      const label=(packet===undefined?'':'packets['+packet+'] ')+input.section+(path?'.'+path:'');
      let target;
      try{
        if(identity&&op?.path===identity&&op.text===input.entryId){
          checkKeys(op,['path','text']);
          continue;
        }
        if(input.section==='motionEvent'&&op?.path==='turnMs'&&op.empty===true){
          checkKeys(op,['path','empty']);
          delete root[key].turnMs;
          continue;
        }
        target=leafTarget(root,key,patchSections[input.section],op?.path,identity);
        writeField(target,op,fragments,JSON.stringify([input.section,input.entryId??'',op.path]));
      }catch(error){
        const hint=target?'。'+fieldHint(target.schema,path?null:identity):'';
        issues.push({...(packet===undefined?{}:{packet}),section:input.section,path,message:label+' '+error.message+hint});
      }
    }
    return fields;
  }
  function commit(d,source,fragments){
    if(JSON.stringify(source).length>maxDraft||JSON.stringify([...fragments]).length>maxDraft*2)throw Error('导演草稿容量超限，请精简冗余文字但保留创意及约束');
    if(isDeepStrictEqual(d.source,source)&&isDeepStrictEqual(d.fragments,fragments))return;
    persist({...d,source,fragments});d.source=source;d.fragments=fragments;
  }
  function compactMode(id,owner){return get(id,owner).compact===true;}
  function read(id,owner,{production=false}={}){
    const d=get(id,owner),pending=unfinished(d.fragments);
    if(pending.length)throw Error('导演草稿有未完成文本片段；请先用 status 核对并续写：'+JSON.stringify(pending.slice(0,5)));
    const source=structuredClone(d.source);
    // The model cannot opt out of the new route contract in new production
    // drafts. Old frozen projects/full-input callers remain compatible.
    if(d.compact)deriveExactFields(source);
    const visual=source.storyboard.visualDesign;
    if(production&&d.modern&&source.storyboard.visualBible.subjects.some(s=>s.kind==='product')){
      const request=source.creative.request,direction=recommendVisualDirection(request,recommendCreativeDirection(request).type);
      if(direction.approach==='cgi_tvc'&&direction.commercialDesignRequired&&!visual?.creativeSelection)
        throw new StoryboardLayoutError([{code:'CGI_CREATIVE_SELECTION_REQUIRED',severity:'error',path:'storyboard.visualDesign.creativeSelection',message:'新商品 CGI 草稿缺少创意筛选契约',expected:'candidates（3项）、selectedRoute、selectionReason、artLock',actualType:'missing',recommendation:'通过短字段 patch 补完当前商品真实创意候选及统一美术后重新编译。'}]);
    }
    // Shots and motion events may be written in any order; canonical timeline
    // is identical to the original compiler contract.
    const s=source.storyboard;
    s.shots.sort((a,b)=>a.startMs-b.startMs);
    const m=s.visualDesign?.motionDesign;
    if(m)m.events.sort((a,b)=>s.shots.findIndex(x=>x.id===a.shotId)-s.shots.findIndex(x=>x.id===b.shotId));
    return source;
  }
  return {execute,open,patch,batch,read,compactMode,assertCreation(id,owner,creationId){const d=get(id,owner);if(d.creationId&&d.creationId!==creationId)throw Error('草稿属于其他创作，请使用当前创作的草稿ID');},clear:()=>drafts.clear()};
}

// Only exact duplicate contract fields. No guessed facts, timing, action,
// direction or overriding authored conflicting fields; the full compiler
// continues to validate all derived fields and the preview digest.
function deriveExactFields(source){
  const s=source.storyboard,v=s.visualDesign;
  if(!v)return;
  const selected=v.creativeSelection?.candidates?.find(c=>c.route===v.creativeSelection.selectedRoute);
  const fill=(obj,key,value)=>{if(obj&&!Object.hasOwn(obj,key)&&value!==undefined)obj[key]=structuredClone(value);};
  if(selected?.feature?.aspect&&selected.feature.basis&&selected.feature.statement)fill(v.productIdea,'feature',selected.feature);
  if(typeof selected?.concept==='string')fill(s.campaign,'concept',selected.concept);
  if(typeof s.campaign?.heroShotId==='string')fill(v,'heroShotId',s.campaign.heroShotId);
  if(typeof v.heroShotId==='string')fill(s.campaign,'heroShotId',v.heroShotId);
  const focused=s.visualBible.subjects.filter(p=>p.kind==='product'&&s.editorial?.focusSubjectIds?.includes(p.id));
  if(focused.length===1)fill(v.productIdea,'subjectId',focused[0].id);
  for(const shot of s.shots){
    if(typeof shot.action==='string')fill(shot.beat,'visibleChange',shot.action);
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
  if(!sb.visualBible.style)missing.push('style');else visit(sb.visualBible.style,vb.style,'style');
  for(const [key,part] of [['subjects','subject'],['locations','location']]){
    if(!sb.visualBible[key].length)missing.push(part);
    for(const item of sb.visualBible[key])visit(item,parts[part],part+'.'+item.id);
  }
  if(!sb.shots.length)missing.push('shot');
  for(const shot of sb.shots)visit(shot,parts.shot,'shot.'+shot.id);
  for(const part of ['editorial','campaign','visualDesign'])if(sb[part])visit(sb[part],parts[part],part);
  for(const [part,list] of [['effect',sb.visualDesign?.effects],['motionEvent',sb.visualDesign?.motionDesign?.events]])for(const item of list??[])visit(item,parts[part],part+'.'+item.shotId);
  return {missingCount:missing.length,truncated:missing.length>=60,missing:missing.slice(0,20),notice:'仅列已建立模块的必填缺项；最终以 compile_draft 完整校验为准。'};
}
