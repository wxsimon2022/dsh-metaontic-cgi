// DSH parses JSON before calling execute(). Publish a single object with
// scalar leaves only. Never interpret malformed JSON or embedded JSON text.
import {canonicalDraftPath,directorDraftPatchSchema,fieldSchema} from './draft-contract.js';
import {DraftFieldError} from './director-drafts.js';
const {draftId,section,shotNo,entryId}=directorDraftPatchSchema.properties;
const base={draftId,section,shotNo,entryId};
const {path,text,number,flag,empty,chunk,more}=fieldSchema.properties;
const shape=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const byteLimit=3200;
export const fieldCount=8;
const order=new Intl.Collator('en',{numeric:true});
export const scalarPatch=shape({...base,path,text,number,flag,empty,chunk,more},['draftId','section','path']);
const pairs={};
for(let i=1;i<=fieldCount;i++){
  pairs['path'+i]={type:'string',maxLength:path.maxLength};
  pairs['value'+i]={anyOf:[text,number,flag]};
}
export const flatBatch=shape({...base,section:{...section,enum:[...section.enum,'bundle']},...pairs},['draftId','section','path1','value1']);
export const flatUsage='每次一个 section，单主体或单场景可省略 entryId，复用返回的 ID，新增其他条目须指定新 ID，shot/effect/motionEvent 也可用同一 shotNo。列表用 .0、.1 连续索引。禁止传数组、嵌套对象或编码 JSON。';
export const flatDescription='合写用 section=bundle，路径以模块名开头，如 treatment.coreMessage、style.palette，最多8对，仅支持 treatment、style、subject、location、editorial、campaign。其余'+flatUsage+'顶层 path1、value1 为第一对路径和值，第二对用 path2、value2，依次编号。值只用文本、整数或布尔。建议 6 对以内，最多 '+fieldCount+' 对、整次 '+byteLimit+' UTF-8 字节。失败原子回滚。长文、清空或首次 JSON 错误立即改用 cgi_director_draft_patch 单字段。';
export const scalarDescription=flatUsage+'顶层 path 加 text、number、flag 或 empty:true 之一，清空数组用 empty，根路径为空串。长文本每段最多 800 字符，chunk 从 0 连续递增，未完成 more:true。传输失败先查 status 的 unfinished/nextChunk，复用同一 draftId。';
function fail(message,split=false){
  throw new DraftFieldError([{code:split?'DRAFT_LIMIT':'DRAFT_PACKET',message}],false,split);
}
function entriesOf(rest){
  // Keep calls already decoded by older sessions, without advertising the
  // old nested format or allowing mixed formats to discard a field.
  if(Object.hasOwn(rest,'values')){
    const {values}=rest;
    if(Object.keys(rest).length!==1||!values||typeof values!=='object'||Array.isArray(values)||!Object.keys(values).length)
      fail('旧版 values 必须单独传非空键值对象');
    return Object.entries(values);
  }
  const entries=[];
  for(let i=1;i<=fieldCount;i++){
    const key='path'+i,val='value'+i;
    if(!Object.hasOwn(rest,key)&&!Object.hasOwn(rest,val))continue;
    if(entries.length!==i-1||typeof rest[key]!=='string'||!Object.hasOwn(rest,val))
      fail('从 path1 和 value1 开始连续成对填写，第 '+i+' 对缺项或跳号');
    entries.push([rest[key],rest[val]]);
  }
  if(!entries.length)fail('请传 path1 和 value1');
  return entries;
}
export function flatInput(method,input){
  const batch=method==='batch';
  const schema=batch?flatBatch:scalarPatch;
  if(Buffer.byteLength(JSON.stringify(input))>byteLimit)fail('单次最多 '+byteLimit+' UTF-8 字节',true);
  const keys=Object.keys(input);
  if(batch&&keys.some(k=>/^(path|value)[1-9]\d*$/.test(k)&&!Object.hasOwn(pairs,k)))fail('单次最多 '+fieldCount+' 对字段',true);
  if(keys.some(k=>!Object.hasOwn(schema.properties,k)&&!(batch&&k==='values')))fail('只传当前模块的扁平参数');
  const {draftId,section,shotNo,entryId,...rest}=input;
  const out={draftId,section,...(shotNo!==undefined?{shotNo}:{}),...(entryId!==undefined?{entryId}:{})};
  if(!batch){
    if(typeof rest.path!=='string'||Object.values(rest).some(v=>v===null||typeof v==='object'))fail('单字段用顶层 path 和标量值');
    return {...out,fields:[rest]};
  }
  const entries=entriesOf(rest);
  if(entries.length>fieldCount)fail('单次最多 '+fieldCount+' 个字段',true);
  if(section==='bundle'){
    if(shotNo!==undefined||entryId!==undefined)fail('合写只用于单主体和单场景，指定条目请单独写入');
    const modules=new Map();
    for(const [path,value] of entries){
      const split=path.indexOf('.'),name=path.slice(0,split),key=path.slice(split+1);
      if(split<1||!key||!['treatment','style','subject','location','editorial','campaign'].includes(name))
        fail('合写路径须以 treatment、style、subject、location、editorial 或 campaign 开头');
      if(!modules.has(name))modules.set(name,Object.create(null));
      const values=modules.get(name);
      if(Object.hasOwn(values,key))fail('合写字段重复');
      values[key]=value;
    }
    const packets=Array.from(modules,([name,values])=>{
      const {draftId:unused,...packet}=flatInput('batch',{draftId,section:name,values});
      return packet;
    });
    return {draftId,packets};
  }
  // Populate index 0 before 1 even if the model reverses the field order.
  entries.sort(([a],[b])=>order.compare(canonicalDraftPath(section,a),canonicalDraftPath(section,b)));
  const seen=new Set();
  const fields=entries.map(([path,value])=>{
    const target=canonicalDraftPath(section,path);
    if(seen.has(target))fail('同一批次不能重复写入同一个字段，请核对路径与简写');
    seen.add(target);
    const type=typeof value==='string'?'text':typeof value==='boolean'?'flag':Number.isSafeInteger(value)?'number':null;
    if(!type)fail('字段值只收标量，列表用字段.0、字段.1');
    return {path,[type]:value};
  });
  return {...out,fields};
}
