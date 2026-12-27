import {validatePlan} from '../../core/plan-validator.js';
import {digest} from '../../providers/seedance/config.js';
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
export function normalizeSpec(input,route){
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
    rejectUnrecognized(ref,['id','kind','role','url'],'参考素材');
    if(!validId(ref.id)||ref.kind!=='image'||!['first_frame','last_frame','reference_image'].includes(ref.role))throw Error('当前制作层支持首帧、首尾帧与明确启用的图片参考');
    return {id:ref.id,kind:ref.kind,role:ref.role,url:validateHttps(ref.url)};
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
  for(const segment of segments)buildBody(spec,segment.id,route);
  return spec;
}
export function buildBody(spec,segmentId,route){
  const segment=spec.plan.segments.find(s=>s.id===segmentId);
  if(!segment)throw Error('没有找到该生成段');
  const duration=(segment.endMs-segment.startMs)/1000;
  if(!Number.isInteger(duration)||duration<route.minSeconds||duration>route.maxSeconds)throw Error('生成段不满足配置的单次时长限制');
  const refs=segment.referenceIds.map(id=>{
    const ref=spec.plan.references.find(x=>x.id===id);
    if(!ref)throw Error('未登记参考素材');
    return ref;
  });
  const roles=refs.map(x=>x.role);
  const generic=roles.includes('reference_image');
  if(generic&&(!route.referenceImages||roles.some(x=>x!=='reference_image')))throw Error('全参考模式必须显式启用且不能与首尾帧混用');
  if(!generic&&roles.length>0&&!(roles.length===1&&roles[0]==='first_frame')&&!(roles.length===2&&roles[0]==='first_frame'&&roles[1]==='last_frame'))throw Error('首尾帧顺序或组合无效');
  for(const [,kind,n] of segment.prompt.matchAll(/(?:@\s*)?(图片|视频|音频)\s*(\d+)/g)){
    if(kind!=='图片'||Number(n)<1||Number(n)>refs.length)throw Error('提示词引用了不存在的素材：'+kind+n);
  }
  return {model:route.model,content:[{type:'text',text:segment.prompt},...refs.map(r=>({type:'image_url',image_url:{url:r.url},role:r.role}))],
    duration,ratio:spec.ratio,resolution:spec.resolution,generate_audio:spec.generateAudio};
}
export const productionDigest=(spec,route)=>digest({spec,route});
