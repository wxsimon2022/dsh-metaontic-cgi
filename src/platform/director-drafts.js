// Short, typed calls stage director source without repeating a giant JSON payload.
// Drafts are session-local, bounded and ephemeral, never production projects.
import {randomUUID} from 'node:crypto';
import {creativeSchema} from '../businesses/director/schema.js';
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
function summarize(id,source){
  const s=source.storyboard,v=s.visualBible,m=s.visualDesign?.motionDesign;
  return {draftId:id,status:'staging',title:source.title,
    sections:{style:!!v.style,subjects:v.subjects.map(x=>x.id),locations:v.locations.map(x=>x.id),shots:s.shots.map(x=>x.id),references:s.references?.map(x=>x.id)??[],groups:s.groups?.map(x=>x.id)??[],editorial:!!s.editorial,campaign:!!s.campaign,visualDesign:!!s.visualDesign,effects:s.visualDesign?.effects?.map(x=>x.shotId)??[],motionArt:!!m?.art,motionEvents:m?.events?.map(x=>x.shotId)??[],typographyPlan:!!m?.typographyPlan,referenceTransfer:!!m?.referenceTransfer},
    notice:'仅暂存导演源字段，不是已编译方案或制作授权。全部模块写完后用 cgi_director_compile_draft；已有条目按 ID 完整替换。'};
}
export function createDirectorDrafts({now=Date.now}={}){
  const drafts=new Map();
  const prune=()=>{for(const [id,d] of drafts)if(now()-d.touched>=ttl)drafts.delete(id);};
  function get(id,owner){
    prune();
    const d=drafts.get(id);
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
        drafts.set(id,{owner,source,touched:now()});return summarize(id,source);
      }
      case 'status':{
        checkKeys(input,['action','draftId']);
        const d=get(input.draftId,owner);return summarize(input.draftId,d.source);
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
        d.source=source;return summarize(input.draftId,source);
      }
      default:throw Error('导演草稿动作无效');
    }
  }
  function read(id,owner){
    const source=structuredClone(get(id,owner).source);
    // Shots and motion events may be written in any order; canonical timeline
    // is identical to the original compiler contract.
    const s=source.storyboard;
    s.shots.sort((a,b)=>a.startMs-b.startMs);
    const m=s.visualDesign?.motionDesign;
    if(m)m.events.sort((a,b)=>s.shots.findIndex(x=>x.id===a.shotId)-s.shots.findIndex(x=>x.id===b.shotId));
    return source;
  }
  return {execute,read,clear:()=>drafts.clear()};
}
