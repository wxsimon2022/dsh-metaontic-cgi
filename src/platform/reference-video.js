import {mkdtemp,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest} from '../providers/seedance/config.js';
import {validAttachmentId} from '../businesses/video/material-reference.js';
import {readMp4Metadata} from '../businesses/video/technical-review.js';
import {extractVideoFrames,referenceSampleTargets,referenceSceneHints,referenceMotionHints,referenceEventTargets,sampledTemporalFingerprint,videoFingerprint,MAX_REVIEW_FRAMES} from '../businesses/video/frame-sampler.js';
import {visualEvidenceOutput} from './visual-host.js';
import {sessionOwner} from '../businesses/video/store.js';

// Only actual DSH user-admitted generic-file attachments. No model-supplied
// path/URL, no attachment ID parsing or provider upload. Read via the documented
// readFileStream seam and stream to a private temp file for bounded local decode.
const MAX_BYTES=128*1024*1024;
export const REFERENCE_TECHNIQUES=Object.freeze({
  art_direction:'商业色彩、光学材质、三维图形空间与构图',
  product_event:'商品自身结构、特征或材质的视觉变化',
  scale:'从整品到局部/微距的尺度与纵深变化',
  handoff:'相邻样本间形状、运动、材质或因果连接',
  rhythm:'可观察的状态变化密度、速度或停留倾向',
  graphic:'品牌图形或字形参与空间运动的方式',
  hero:'最终商品揭示、视觉汇聚与稳定构图'
});
const dynamic=new Set(['product_event','scale','handoff','rhythm','graphic']);
const safeText=v=>typeof v==='string'&&v.trim()&&v.length<=500&&!/https?:\/\/|Bearer\s+|base64,/iu.test(v);
const usable=r=>r&&validAttachmentId(r.attachmentId)&&typeof r.name==='string'&&/\.(mp4|mov)$/i.test(r.name)&&Number.isSafeInteger(r.bytes)&&r.bytes>=12&&r.bytes<=MAX_BYTES;
const unavailable=reason=>({status:'unavailable',reason,notice:'未取得有效视频证据；不得声称已分析参考片，可请用户提供真实连续截图或文字描述，继续原创设计。'});
const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const str={type:'string'};
const beatSchema=object({frameIds:{type:'array',minItems:1,maxItems:12,items:str},visibleChange:str,handoff:str});
const checkSchema=object({techniqueId:{type:'string',enum:Object.keys(REFERENCE_TECHNIQUES)},status:{type:'string',enum:['observed','uncertain']},frameIds:{type:'array',maxItems:12,items:str},observation:str,reusablePrinciple:str});
export function createReferenceVideoAnalysis({getAttachments,host,extract=extractVideoFrames,metadata=readMp4Metadata,checkpoints=null,sceneHints=extract===extractVideoFrames?referenceSceneHints:async()=>[],motionHints=extract===extractVideoFrames?referenceMotionHints:async()=>[]}){
  // Temporary evidence and abstract reports have bounded per-process retention,
  // keyed by actual session owner. Prepared projects freeze reports in their digest.
  const sessions=new Map();
  function state(owner){let data=sessions.get(owner);if(!data){if(sessions.size>=64)sessions.delete(sessions.keys().next().value);data={receipts:new Map(),profiles:new Map()};sessions.set(owner,data);}return data;}
  const put=(map,key,value)=>{if(map.size>=8&&!map.has(key))map.delete(map.keys().next().value);map.set(key,value);};
  async function catalog(exec){
    const store=getAttachments(exec),session=exec?.agent?.session;
    if(typeof store?.readFileStream!=='function'||typeof session?.readEvents!=='function')return null;
    const refs=new Map();
    for(const event of await session.readEvents()){
      if(event?.type!=='user/message'||event.data?.source?.kind!=='user'||event.data?.role!=='user'||!Array.isArray(event.data.content))continue;
      for(const part of event.data.content)if(part?.type==='file'&&usable(part.attachment))refs.set(part.attachment.attachmentId,part.attachment);
    }
    return {store,refs};
  }
  async function list(exec){
    try{
      const c=await catalog(exec);if(!c)return unavailable('DSH 当前版本没有可用的通用文件流读取能力');
      return {status:'available',videos:[...c.refs.values()].slice(-30).map(r=>({attachmentId:r.attachmentId,name:r.name.replace(/^.*[\\/]/,'').slice(0,150),bytes:r.bytes})),
        notice:'选择用户实际上传的 MP4/MOV（最多128 MiB，抽样支持0.2–60秒），不自动读其他会话或路径。'};
    }catch{return unavailable('无法读取本会话真实文件记录');}
  }
  async function sample(input,exec){
    const owner=sessionOwner(exec);
    if(!validAttachmentId(input?.attachmentId)||typeof exec?.callId!=='string'||!exec.callId)return unavailable('缺少真实附件或工具调用凭据');
    let route,c;
    try{route=await host.capabilities(exec);c=await catalog(exec);}catch{return unavailable('当前宿主视觉或文件能力不可用');}
    if(!route.available)return unavailable(route.reason);
    const ref=c?.refs.get(input.attachmentId);
    if(!ref)return unavailable('附件不属于当前会话真实用户视频，或格式/大小不支持');
    const dir=await mkdtemp(join(tmpdir(),'metaontic-cgi-reference-')),file=join(dir,'reference.mp4');
    let handle;
    try{
      handle=await open(file,'wx',0o600);let count=0;
      for await(const chunk of c.store.readFileStream(ref,exec.signal)){
        if(exec.signal?.aborted||!(chunk instanceof Uint8Array))throw Error('读取取消或无效数据');
        count+=chunk.byteLength;
        if(count>ref.bytes||count>MAX_BYTES)throw Error('文件大小越界');
        await handle.writeFile(chunk);
      }
      await handle.close();handle=null;
      if(count!==ref.bytes)throw Error('视频字节长度不匹配');
      const videoHash=await videoFingerprint(file,ref.bytes,exec.signal);
      if(!input.detailed){
        const cached=[...state(owner).profiles.values(),...(checkpoints?.load('reference',owner)??[])].find(p=>p.videoHash===videoHash&&p.version==='reference-motion-v1'&&p.styleFingerprint?.temporalCoverage&&p.techniques?.length>=4);
        if(cached){put(state(owner).profiles,cached.profileId,cached);return {status:'profile_ready',...cached,reused:true,notice:'当前真实视频哈希匹配已验证风格档案；复用抽象手法，无重复图片输入。证据不足可显式详细解析。'};}
      }
      const meta=await metadata(file,{expectedBytes:ref.bytes});
      const durationMs=Math.round(meta.durationSeconds*1000);
      if(meta.videoTrackCount!==1||!Number.isSafeInteger(durationMs)||durationMs<200||durationMs>60000)throw Error('无法核实唯一视频轨、时长或超过60秒');
      const limit=Math.min(input.detailed?MAX_REVIEW_FRAMES:durationMs<=15000?8:MAX_REVIEW_FRAMES,route.maxImages);
      const hints=await sceneHints(file,{signal:exec.signal});
      const motion=input.detailed?await motionHints(file,{signal:exec.signal}):[];
      const targets=input.detailed?referenceEventTargets(durationMs,limit,hints,motion):referenceSampleTargets(durationMs,limit,hints);
      const decoded=await extract(file,targets,{signal:exec.signal});
      if(!Array.isArray(decoded)||decoded.length<2||decoded.length>limit)throw Error('实际抽样不足');
      let bytes=0;const frames=[];
      for(const [index,f] of decoded.entries()){
        if(!Number.isSafeInteger(f.timeMs)||f.timeMs<0||f.timeMs>=durationMs||(index&&f.timeMs<=decoded[index-1].timeMs)||!Buffer.isBuffer(f.data)||f.data.length>route.maxImageBytes)throw Error('无效真实采样帧');
        const frameId='r'+String(index+1).padStart(2,'0'),image=await host.saveFrame(f.data,frameId+'-'+f.timeMs+'ms.jpg',exec);
        bytes+=image.bytes;if(bytes>route.maxBytes||image.bytes>route.maxImageBytes)throw Error('视觉输入容量不足');
        frames.push({frameId,timeMs:f.timeMs,image});
      }
      const current=await host.capabilities(exec);
      if(exec.signal?.aborted||!current.available||current.provider!==route.provider||current.model!==route.model||await videoFingerprint(file,ref.bytes,exec.signal)!==videoHash)throw Error('文件或模型状态变化');
      const receipt={source:'user_video_sample',attachmentId:ref.attachmentId,videoHash,durationMs,provider:route.provider,model:route.model,callId:exec.callId,frames,references:[]};
      receipt.evidenceId=digest(receipt);put(state(owner).receipts,receipt.evidenceId,receipt);
      return {...receipt,status:'evidence_ready',context:{requiredTechniques:REFERENCE_TECHNIQUES,sampling:input.detailed&&(hints.length||motion.length)?'event_cluster':hints.length?'scene_hint_adaptive':'even_fallback',temporalCoverage:sampledTemporalFingerprint(frames,durationMs)},notice:'仅按真实解码帧时间观察，未播放音频或完整逐帧视频。运动、节奏或转场必须至少引用两个时间不同的真实帧，无法判断用 uncertain。只提炼通用创作手法，不复用原品牌、文字、水印、音乐或商品身份。当前视觉模型可能产生图像 token 用量，不调用视频生成。'};
    }catch(e){return unavailable(e?.message?.startsWith('宿主未安装 FFmpeg')?'宿主未安装 FFmpeg，无法解码真实参考视频':'无法核实或解码真实参考视频（仅支持可解析 MP4/MOV，0.2–60秒）');}
    finally{if(handle)await handle.close().catch(()=>{});await rm(dir,{recursive:true,force:true});}
  }
  async function report(input,exec){
    const data=state(sessionOwner(exec)),r=data.receipts.get(input?.evidenceId);
    if(!r)throw Error('找不到本会话真实参考片抽样凭据，请重新解析');
    const route=await host.capabilities(exec);
    if(!route.available||route.provider!==r.provider||route.model!==r.model||!await host.delivered(r,exec)||exec.signal?.aborted)throw Error('尚未验证实际图片投递至同一视觉模型');
    if(!Array.isArray(input.checks)||input.checks.length!==Object.keys(REFERENCE_TECHNIQUES).length)throw Error('参考片报告必须覆盖全部七项手法');
    const seen=new Set(),ids=new Map(r.frames.map(f=>[f.frameId,f.timeMs]));
    const checks=input.checks.map(c=>{
      if(!c||Object.keys(c).some(k=>!['techniqueId','status','frameIds','observation','reusablePrinciple'].includes(k))||!Object.hasOwn(REFERENCE_TECHNIQUES,c.techniqueId)||seen.has(c.techniqueId)||!['observed','uncertain'].includes(c.status)||!safeText(c.observation)||!safeText(c.reusablePrinciple)||!Array.isArray(c.frameIds)||c.frameIds.length>12||new Set(c.frameIds).size!==c.frameIds.length||c.frameIds.some(id=>!ids.has(id))||c.status==='observed'&&c.frameIds.length<(dynamic.has(c.techniqueId)?2:1))throw Error('参考片手法证据无效或抽样不足，证据不足须标记 uncertain');
      seen.add(c.techniqueId);
      return {techniqueId:c.techniqueId,status:c.status,observation:c.observation,reusablePrinciple:c.reusablePrinciple,frames:c.frameIds.map(id=>({id,timeMs:ids.get(id)})).sort((a,b)=>a.timeMs-b.timeMs)};
    });
    if(!Array.isArray(input.beats)||input.beats.length<2||input.beats.length>12)throw Error('参考片须按真实抽样顺序提供2–12个视觉阶段');
    let previousEnd=-1;
    const beats=input.beats.map((b,index)=>{
      if(!b||Object.keys(b).some(k=>!['frameIds','visibleChange','handoff'].includes(k))||!Array.isArray(b.frameIds)||!b.frameIds.length||b.frameIds.length>12||new Set(b.frameIds).size!==b.frameIds.length||b.frameIds.some(id=>!ids.has(id))||!safeText(b.visibleChange)||!safeText(b.handoff))throw Error('参考片视觉阶段证据无效');
      const frames=b.frameIds.map(id=>({id,timeMs:ids.get(id)})).sort((a,z)=>a.timeMs-z.timeMs);
      const fromMs=frames[0].timeMs,toMs=frames.at(-1).timeMs;
      if(fromMs<previousEnd||toMs<=previousEnd)throw Error('参考片视觉阶段顺序冲突');
      previousEnd=toMs;
      return {beatId:'beat'+(index+1),fromMs,toMs,frames,visibleChange:b.visibleChange,handoff:b.handoff};
    });
    const profile={version:'reference-motion-v1',beats,evidenceId:r.evidenceId,videoHash:r.videoHash,durationMs:r.durationMs,techniques:checks.filter(c=>c.status==='observed'),uncertainTechniques:checks.filter(c=>c.status==='uncertain').map(c=>c.techniqueId),notice:'同一 Agent 的真实抽帧解读，不是逐帧动态/音频鉴定。仅迁移通用美术与运动规律；原片商品、品牌、文字、水印、音乐不得作为新商品身份或内容。'};
    // Phase positions are measured sample fractions, not inferred cut points.
    // This makes the same observed rhythm portable to another duration.
    profile.styleFingerprint={version:'reference-style-v4',principles:Object.fromEntries(profile.techniques.map(t=>[t.techniqueId,t.reusablePrinciple])),
      phases:beats.map(b=>({beatId:b.beatId,fromRatio:Math.round(b.fromMs/r.durationMs*1000)/1000,toRatio:Math.round(b.toMs/r.durationMs*1000)/1000,referenceFrameIds:b.frames.map(f=>f.id)})),
      temporalCoverage:sampledTemporalFingerprint(r.frames,r.durationMs),uncertain:profile.uncertainTechniques,notice:'阶段比例来自实际样本，不是剪辑点或固定时间模板；按新商品、新片长做原创节奏设计。'};
    profile.profileId=digest(profile);put(data.profiles,profile.profileId,profile);
    checkpoints?.save('reference',sessionOwner(exec),[...data.profiles.values()]);
    return {status:'profile_ready',...profile};
  }
  const lookup=(owner,id)=>sessions.get(owner)?.profiles.get(id)??(checkpoints?.load('reference',owner)??[]).find(p=>p.profileId===id)??null;
  return {list,sample,report,lookup,clear:()=>sessions.clear()};
}
export function referenceVideoTools(analysis,guard,ctx){
  const tool=(name,description,parameters,handler)=>({name,description,parameters,async execute(args,exec){guard(exec,ctx);return handler(args,exec);}});
  return [
    tool('cgi_reference_videos','列出本会话真实用户上传的 MP4/MOV 通用文件附件；仅查元数据、不读内容、不生成、不计费。用户要求参考片风格/复刻视觉表现时优先调用。',object({}),(_a,e)=>analysis.list(e)),
    {...tool('cgi_reference_sample','用户明确要求解析/参考上传视频时，选择 cgi_reference_videos 实际返回的 attachmentId；用宿主文件流及 FFmpeg 解码至真实图片，当前视觉模型可能产生图像 token，不发起视频生成。返回 profile_ready 时直接复用已核实文件的风格档案；只有 evidence_ready 并实际投递图片后才调用报告。禁止凭描述伪造抽帧。',object({attachmentId:str,detailed:{type:'boolean',description:'仅在抽样证据不足或用户要求重新详细解析时 true，最多12帧；否则复用同一真实文件风格档案。'}},['attachmentId']),(a,e)=>analysis.sample(a,e)),timeoutMs:120000,output:visualEvidenceOutput},
    tool('cgi_reference_report','仅在看到真实参考片抽样图片后，按抽样顺序报告2–12个 beats（画面变化与交接，不声称精确剪辑点），逐项报告七类通用手法，observed 必须引用实际 frameIds（动态维度至少两帧），无法判断 uncertain；输出 profileId 及 techniqueId 供 motionDesign.referenceTransfer 使用。不要复用原片品牌、商品、精确画面、文字或声音。',object({evidenceId:str,checks:{type:'array',minItems:7,maxItems:7,items:checkSchema},beats:{type:'array',minItems:2,maxItems:12,items:beatSchema}}),(a,e)=>analysis.report(a,e))
  ];
}
