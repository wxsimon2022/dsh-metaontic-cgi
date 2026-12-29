import {createHash} from 'node:crypto';
import {validatePlan} from '../../core/plan-validator.js';
import {digest} from '../../providers/seedance/config.js';
import {validAttachmentId} from './material-reference.js';
import {validateBinding,effectiveKeyframePrompt,checkGeneratedImage} from '../keyframe/binding.js';
import {normalizeCreative} from '../director/brief.js';
const text=v=>typeof v==='string'&&v.trim().length>0;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
export function validateHttps(value){
  let url;
  try{url=new URL(value);}catch{throw Error('素材必须提供有效 HTTPS URL');}
  const h=url.hostname.toLowerCase();
  if(url.protocol!=='https:'||url.username||url.password||url.port||h==='localhost'||h.endsWith('.local')||!h.includes('.')||/^[\d.]+$/.test(h)||h.includes(':'))throw Error('素材必须为正常公网 HTTPS 域名 URL；暂不支持本地文件或内网地址');
  if(typeof value!=='string'||value.length>8192)throw Error('素材 URL 无效或过长');
  return value;
}
function rejectUnrecognized(obj,fields,label){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error(label+'必须为对象');
  if(Object.keys(obj).some(key=>!fields.includes(key)))throw Error(label+'含未支持字段');
}
export function normalizeSpec(input,route,{attachmentLookup=()=>null}={}){
  rejectUnrecognized(input,['title','ratio','resolution','generateAudio','plan','creative'],'制作参数');
  const {title,ratio,resolution,generateAudio,plan}=input;
  if(!text(title)||title.length>120)throw Error('标题必须为1–120字符');
  if(!route.ratios.includes(ratio)||!route.resolutions.includes(resolution))throw Error('当前制作层仅接受已配置的画幅及分辨率');
  if(typeof generateAudio!=='boolean')throw Error('必须明确是否生成原生音频');
  if(generateAudio&&!route.allowAudio)throw Error('当前渠道配置未启用原生音频');
  rejectUnrecognized(plan,['totalDurationMs','modelFamily','shots','segments','references'],'分镜计划');
  if(plan.modelFamily!==route.family)throw Error('计划系列与当前真实模型配置不一致');
  if(!Number.isSafeInteger(plan.totalDurationMs)||plan.totalDurationMs<4000||plan.totalDurationMs>300000)throw Error('制作总时长须为4–300秒');
  if(!Array.isArray(plan.shots)||plan.shots.length>120||!Array.isArray(plan.segments)||plan.segments.length>75||!Array.isArray(plan.references)||plan.references.length>9)throw Error('镜头、生成段或参考数量不合法');
  const references=plan.references.map(ref=>{
    rejectUnrecognized(ref,['id','kind','role','url','attachmentId','contentSha256'],'参考素材');
    if(!validId(ref.id)||ref.kind!=='image'||!['first_frame','last_frame','reference_image'].includes(ref.role))throw Error('当前制作层支持首帧、首尾帧与明确启用的图片参考');
    return {id:ref.id,kind:ref.kind,role:ref.role,...normalizeReferenceLocator(ref,route,attachmentLookup)};
  });
  const shots=plan.shots.map(s=>{
    rejectUnrecognized(s,['id','startMs','endMs','purpose'],'镜头');
    if(!validId(s.id)||!text(s.purpose)||s.purpose.length>4000)throw Error('镜头 ID 或叙事目的无效');
    return {...s};
  });
  const segments=plan.segments.map(s=>{
    rejectUnrecognized(s,['id','startMs','endMs','prompt','referenceIds'],'生成段');
    if(!validId(s.id)||!text(s.prompt)||s.prompt.length>16000||!Array.isArray(s.referenceIds))throw Error('生成段字段无效');
    return {...s,referenceIds:[...s.referenceIds]};
  });
  const spec={title:title.trim(),ratio,resolution,generateAudio,plan:{totalDurationMs:plan.totalDurationMs,modelFamily:plan.modelFamily,shots,segments,references}};
  const check=validatePlan(spec.plan);
  if(!check.valid)throw Error(check.errors.join('；'));
  if(Object.hasOwn(input,'creative'))spec.creative=normalizeCreative(input.creative,route,spec);
  for(const segment of segments)buildBody(spec,segment.id,route,{validateOnly:true});
  return spec;
}
// The only accepted locator alternatives: HTTPS or a host-owned immutable attachment.
export function normalizeReferenceLocator(ref,route,lookup){
  const local=Object.hasOwn(ref,'attachmentId'),remote=Object.hasOwn(ref,'url');
  if(local===remote)throw Error('素材必须且只能提供 url 或 attachmentId');
  if(remote){if(ref.contentSha256!==undefined)throw Error('外部URL不可声称已锁定原图内容');return {url:validateHttps(ref.url)};}
  const material=validAttachmentId(ref.attachmentId)?lookup(ref.attachmentId):null;
  if(!material)throw Error('未找到当前会话真实上传的图片附件，请先读取素材清单');
  if(route.inlineImages!==true)throw Error('当前渠道未启用本地附件传输；请确认渠道支持图片 Base64 后在配置中显式开启，或提供真实 HTTPS 图片');
  const hash=material.contentSha256;
  if(ref.contentSha256!==undefined&&ref.contentSha256!==hash)throw Error('参考原图内容已变化，请重新编译及审核');
  if(hash!==undefined&&!/^[a-f0-9]{64}$/.test(hash))throw Error('参考原图摘要无效');
  return {attachmentId:ref.attachmentId,...(hash?{contentSha256:hash}:{})};
}
export const publicReferenceLocator=ref=>ref.attachmentId?{attachmentId:ref.attachmentId,materialType:'session_image',...(ref.contentSha256?{contentSha256:ref.contentSha256}:{})}:{host:new URL(ref.url).hostname};
export function buildBody(spec,segmentId,route,{validateOnly=false,images=new Map(),generatedImages=new Map()}={}){
  const segment=spec.plan.segments.find(s=>s.id===segmentId);
  if(!segment)throw Error('没有找到该生成段');
  const duration=(segment.endMs-segment.startMs)/1000;
  if(!Number.isInteger(duration)||duration<route.minSeconds||duration>route.maxSeconds)throw Error('生成段不满足配置的单次时长限制');
  const refs=segment.referenceIds.map(id=>{
    const ref=spec.plan.references.find(x=>x.id===id);
    if(!ref)throw Error('未登记参考素材');
    return ref;
  });
  const binding=validateBinding(spec,route),prompt=effectiveKeyframePrompt(spec,segment,route);
  const roles=refs.map(x=>x.role);
  const generic=roles.includes('reference_image');
  if(generic&&(!route.referenceImages||roles.some(x=>x!=='reference_image')))throw Error('全参考模式必须显式启用且不能与首尾帧混用');
  if(!generic&&roles.length>0&&!(roles.length===1&&roles[0]==='first_frame')&&!(roles.length===2&&roles[0]==='first_frame'&&roles[1]==='last_frame'))throw Error('首尾帧顺序或组合无效');
  for(const [,kind,n] of prompt.matchAll(/(?:@\s*)?(图片|视频|音频)\s*(\d+)/g)){
    if(kind!=='图片'||Number(n)<1||Number(n)>refs.length+(binding?.frames.length??0))throw Error('提示词引用了不存在的素材：'+kind+n);
  }
  const content=[{type:'text',text:prompt}];
  let inlineBytes=0;
  for(const r of refs){
    if(r.attachmentId){
      if(route.inlineImages!==true)throw Error('当前渠道未启用本地附件传输');
      if(validateOnly)continue;
      const image=images.get(r.attachmentId);
      if(!image||!['image/png','image/jpeg','image/webp'].includes(image.mediaType)||!Buffer.isBuffer(image.data))throw Error('真实附件尚未通过宿主读取，未提交');
      if(r.contentSha256&&createHash('sha256').update(image.data).digest('hex')!==r.contentSha256)throw Error('参考原图与已审核版本不一致，未提交，请重新审核');
      inlineBytes+=image.data.length;
      content.push({type:'image_url',image_url:{url:'data:'+image.mediaType+';base64,'+image.data.toString('base64')},role:r.role});
    }else content.push({type:'image_url',image_url:{url:r.url},role:r.role});
  }
  if(binding&&!validateOnly){
    for(const frame of binding.frames){
      const image=generatedImages.get(frame.assetId);checkGeneratedImage(image,frame);
      inlineBytes+=image.data.length;
      if(inlineBytes>24*1024*1024)throw Error('用户本地参考和生成关键帧合计超过24 MiB，未提交');
      content.push({type:'image_url',image_url:{url:'data:'+image.mediaType+';base64,'+image.data.toString('base64')},role:'reference_image'});
    }
  }
  return {model:route.model,content,
    duration,ratio:spec.ratio,resolution:spec.resolution,generate_audio:spec.generateAudio};
}
export const productionDigest=(spec,route)=>digest({spec,route});
