// DSH parses tool JSON before execute(). Expose only scalar leaves for draft
// writes. Canonical arrays are built here, never repaired from malformed JSON.
import {directorDraftPatchSchema,fieldSchema} from './draft-contract.js';
import {DraftFieldError} from './director-drafts.js';
const {draftId,section,shotNo,entryId}=directorDraftPatchSchema.properties;
const base={draftId,section,shotNo,entryId};
const {path,text,number,flag,empty,chunk,more}=fieldSchema.properties;
const shape=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const fieldCount=16,byteLimit=3200;
const order=new Intl.Collator('en',{numeric:true});
export const scalarPatch=shape({...base,path,text,number,flag,empty,chunk,more},['draftId','section','path']);
export const flatBatch=shape({...base,values:{
  type:'object',minProperties:1,maxProperties:fieldCount,
  additionalProperties:{anyOf:[text,number,flag]},
  description:'点路径到单个值。字符串列表也按索引逐项写，如 {"beat.roles.0":"evidence","camera.size":"macro"}。'
}},['draftId','section','values']);
export const flatUsage='每次一个 section，重复条目用 entryId，shot/effect/motionEvent 也可用同一 shotNo。列表用 .0、.1 连续索引。禁止传数组或编码 JSON。';
export const flatDescription=flatUsage+'values 只用扁平路径到文本、整数或布尔值，最多 '+fieldCount+' 项、整次 '+byteLimit+' UTF-8 字节。失败原子回滚，超限拆小。长文、清空或 JSON 错误改用 cgi_director_draft_patch 单字段。';
export const scalarDescription=flatUsage+'顶层 path 加 text、number、flag 或 empty:true 之一，清空数组用 empty，根路径为空串。长文本每段最多 800 字符，chunk 从 0 连续递增，未完成 more:true。传输失败先查 status 的 unfinished/nextChunk，复用同一 draftId。';
function fail(message,split=false){
  throw new DraftFieldError([{code:split?'DRAFT_LIMIT':'DRAFT_PACKET',message}],false,split);
}
export function flatInput(method,input){
  const batch=method==='batch';
  const schema=batch?flatBatch:scalarPatch;
  if(Object.keys(input).some(k=>!Object.hasOwn(schema.properties,k)))fail('只传当前模块的扁平参数');
  if(Buffer.byteLength(JSON.stringify(input))>byteLimit)fail('单次最多 '+byteLimit+' UTF-8 字节',true);
  const {draftId,section,shotNo,entryId,...rest}=input;
  const out={draftId,section,...(shotNo!==undefined?{shotNo}:{}),...(entryId!==undefined?{entryId}:{})};
  if(!batch){
    if(typeof rest.path!=='string'||Object.values(rest).some(v=>v===null||typeof v==='object'))fail('单字段用顶层 path 和标量值');
    return {...out,fields:[rest]};
  }
  const {values}=rest;
  if(!values||typeof values!=='object'||Array.isArray(values)||!Object.keys(values).length)fail('values 需为非空扁平对象');
  const entries=Object.entries(values);
  if(entries.length>fieldCount)fail('单次最多 '+fieldCount+' 个字段',true);
  // JSON object key ordering is not a transport guarantee. Populate index 0
  // before 1 even when the host sorts or reverses keys.
  entries.sort(([a],[b])=>order.compare(a,b));
  const fields=entries.map(([path,value])=>{
    const type=typeof value==='string'?'text':typeof value==='boolean'?'flag':Number.isSafeInteger(value)?'number':null;
    if(!type)fail('values 只收标量，列表用字段.0、字段.1');
    return {path,[type]:value};
  });
  return {...out,fields};
}
