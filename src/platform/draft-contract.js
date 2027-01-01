import {creativeSchema,treatmentSchema} from '../businesses/director/schema.js';
import {directorShotSchema,storyboardSchema,visualBibleSchema,visualDesignSchema} from '../businesses/director/storyboard-schema.js';
export const draftBatchLimits=Object.freeze({packets:8,bytes:19200,groupBytes:4800});
export const draftPacketLimits=Object.freeze({text:1000,fields:48,chunkFields:12,items:120,path:120,entryId:80});
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},sb=storyboardSchema.properties,vb=visualBibleSchema.properties,vd=visualDesignSchema.properties,md=vd.motionDesign.properties;
const visualHeader=object(Object.fromEntries(Object.entries(vd).filter(([k])=>!['effects','motionDesign'].includes(k))),visualDesignSchema.required.filter(k=>k!=='effects'));
export const parts={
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
export const patchSections={treatment:treatmentSchema,...parts};
// Resolve shorthand before duplicate detection as well as before writing.
export function canonicalDraftPath(section,path){
  if(typeof path!=='string')return path;
  // Accept one matching module prefix and numeric bracket notation only.
  // Keep cross-module paths and arbitrary expressions invalid.
  if(section&&path.startsWith(section+'.'))path=path.slice(section.length+1);
  path=path.replace(/\[(0|[1-9]\d*)\](?=\.|$)/g,'.$1');
  if(section==='motionEvent'){
    if(['driver','response'].includes(path))return 'causality.'+path;
    if(['via','connection'].includes(path))return 'handoff.'+path;
  }
  if(section==='shot'){
    if(['size','angle','movement','path','composition','focus','lens'].includes(path))return 'camera.'+path;
    if(['subjectMotion','visibleChange','viewerEffect','emotion','physicalGuard','holdReason'].includes(path))return 'beat.'+path;
  }
  if(section==='campaign'&&path==='shift.visibleChange')return 'shift.visualChange';
  if(section==='visualDesign'){
    if(/^(candidates|selectedRoute|selectionReason|artLock)(\.|$)/.test(path))return 'creativeSelection.'+path;
    if(/^(openingImage|heroComposition|peak)(\.|$)/.test(path))return 'productionDesign.'+path;
  }
  return path;
}
export const fieldSchema=object({
  path:{type:'string',maxLength:draftPacketLimits.path,description:'字段相对路径，如 action、camera.path、knowledge.facts.0.statement；数组从 0 开始，根数组用空路径。条目 ID 由 entryId 提供，无需重复写入。campaign 转折使用 shift.visualChange。'},
  text:{type:'string',maxLength:draftPacketLimits.text},number:{type:'integer'},flag:{type:'boolean'},
  texts:{type:'array',items:{type:'string',maxLength:draftPacketLimits.text},maxItems:draftPacketLimits.items},empty:{type:'boolean'},
  chunk:{type:'integer',minimum:0,description:'仅长文本分段使用，从 0 开始依次递增。'},
  more:{type:'boolean',description:'分段文本还有后续时填 true；最后一段省略或 false。'}
},['path']);
export const directorDraftOpenSchema=object({title:{type:'string',maxLength:80},compact:{type:'boolean'}},['title']);
const shotNo={type:'integer',minimum:1,maximum:sb.shots.maxItems,description:'shot、motionEvent、effect 可用连续镜号代替 entryId，自动对应 shot_1、shot_2…'};
export const directorDraftPatchSchema=object({
  draftId:str,shotNo,section:{type:'string',enum:Object.keys(patchSections)},entryId:{type:'string',maxLength:draftPacketLimits.entryId},
  fields:{type:'array',minItems:1,maxItems:draftPacketLimits.fields,items:fieldSchema}
},['draftId','section','fields']);
const batchPacketSchema=object({shotNo,section:directorDraftPatchSchema.properties.section,entryId:directorDraftPatchSchema.properties.entryId,fields:directorDraftPatchSchema.properties.fields,
  values:{type:'object',minProperties:1,maxProperties:draftPacketLimits.fields,description:'与 fields 二选一。扁平路径键值，如 {"camera.size":"macro","startMs":0}，可用字符串、整数、布尔值、字符串数组。',additionalProperties:{anyOf:[fieldSchema.properties.text,fieldSchema.properties.number,fieldSchema.properties.flag,fieldSchema.properties.texts]}}
},['section']);
export const directorDraftBatchSchema=object({draftId:str,packets:{type:'array',minItems:1,maxItems:draftBatchLimits.packets,items:batchPacketSchema}},['draftId','packets']);
export const draftCompileSchema=object({draftId:str},['draftId']);
export const draftPrepareSchema=object({draftId:str,previewDigest:str},['draftId','previewDigest']);
export const listSections=Object.fromEntries(Object.entries({
  subject:vb.subjects,location:vb.locations,shot:sb.shots,reference:sb.references,
  group:sb.groups,effect:vd.effects,motionEvent:md.events
}).map(([name,node])=>[name,[node.items.properties.id?'id':'shotId',node.maxItems]]));
export const writeInstructions='每包最多'+draftPacketLimits.fields+'字段，内部按'+draftBatchLimits.groupBytes+'字节自动分组，empty=true 可清除可选字段，单次最多'+draftBatchLimits.bytes+' UTF-8字节，批量最多'+draftBatchLimits.packets+'包。text 最多'+draftPacketLimits.text+'字符，具体字段以字段定义为准。长文可用 chunk 连续分段。';
