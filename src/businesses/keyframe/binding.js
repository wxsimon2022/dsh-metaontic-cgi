import {assertMasterLineage} from './visual-anchor.js';
import {anchorState} from '../director/motion-design.js';
import {join} from 'node:path';
import {digest,hash} from '../../providers/seedance/config.js';
import {createKeyframeFiles} from './image-file.js';
import {MAX_IMAGE_BYTES} from '../../providers/seedream/artifact.js';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function keyframeAssetId(boardId,frameId,sha256){return hash('cgi-generated-keyframe:'+boardId+':'+frameId+':'+sha256);}
export function validateBinding(spec,route){
  const b=spec.keyframeBinding;if(!b)return null;
  const {keyframeBinding,...original}=spec;
  if(b.version!=='keyframe-video-v1'||!hex(b.selectionId)||!hex(b.sourceProjectId)||b.sourceDigest!==digest({spec:original,route})||
    !['consistent','manual_confirmed'].includes(b.approval?.mode)||typeof b.approval?.at!=='string'||spec.plan.segments.length!==1||
    !Array.isArray(b.frames)||b.frames.length<1||b.frames.length>4)throw Error('生成关键帧绑定合同无效');
  if(route.inlineImages!==true||route.referenceImages!==true)throw Error('当前渠道未明确启用本地图片及全参考能力，不能绑定生成关键帧');
  const existing=spec.plan.segments[0].referenceIds.map(id=>spec.plan.references.find(r=>r.id===id));
  if(existing.some(r=>r?.role!=='reference_image'))throw Error('已存在首尾帧约束，不能与全参考关键帧混用；请重新设计原分镜，不自动改写真实参考');
  if(existing.length+b.frames.length>9)throw Error('原参考与生成关键帧合计超过9张，不能自动丢弃真实参考');
  if(new Set(b.frames.map(f=>f.frameId)).size!==b.frames.length)throw Error('关键帧角色重复');
  let bytes=0,last=-1;
  for(const f of b.frames){
    const m=f.metadata,shot=spec.storyboard?.shots.find(s=>s.id===f.shotId);
    if(!hex(f.boardId)||!/^kf_(opening|proof|climax|hero)$/.test(f.frameId)||f.frameId!=='kf_'+f.role||
      !shot||f.timeMs!==anchorState(spec.storyboard,shot,f.role).timeMs||f.timeMs<=last||!Number.isSafeInteger(f.version)||f.version<1||typeof f.label!=='string'||
      !m||!hex(m.sha256)||f.assetId!==keyframeAssetId(f.boardId,f.frameId,m.sha256)||
      !['image/png','image/jpeg','image/webp'].includes(m.mediaType)||!Number.isSafeInteger(m.bytes)||m.bytes<24||
      !Number.isSafeInteger(m.width)||!Number.isSafeInteger(m.height)||m.width<=0||m.height<=0||
      m.ratioMismatch!==false||Math.abs(m.width/m.height-(spec.ratio==='16:9'?16/9:9/16))>.03)throw Error('绑定关键帧版本、原镜头、画幅或图像元数据无效');
    bytes+=m.bytes;last=f.timeMs;
  }
  if(bytes>MAX_IMAGE_BYTES)throw Error('生成关键帧原图合计超过24 MiB');
  if(b.designMaster)assertMasterLineage(b.frames,b.designMaster);
  else if(b.frames.some(f=>f.designMaster))throw Error('生成关键帧缺少同一视觉母版绑定');
  return b;
}
export function effectiveKeyframePrompt(spec,segment,route){
  const b=validateBinding(spec,route);
  if(!b)return segment.prompt;
  let n=segment.referenceIds.length;
  const lines=b.frames.map(f=>'@图片'+(++n)+'：AI 设计关键帧 '+f.label+'（计划镜头 '+f.shotId+'，对应 '+(f.timeMs/1000).toFixed(3)+' 秒附近的可见状态）。');
  const masterIndex=b.designMaster?b.frames.findIndex(f=>f.assetId===b.designMaster.assetId):-1;
  if(['seedance-storyboard-v17','seedance-storyboard-v18','seedance-storyboard-v19','seedance-storyboard-v20'].includes(spec.compilerVersion)){
    const prompt=segment.prompt+'\n已确认 AI 静态美术参考（非首尾帧/实物）：'+lines.join(' ')+'\n'+(masterIndex>=0?'统一视觉母版 @图片'+(segment.referenceIds.length+masterIndex+1)+' 只锁定光色、材质、空间及主体外形，不复制末镜姿态。':'')+'真实商品参考优先；按原时序执行变化，不做静态幻灯片。';
    if(prompt.length>16000)throw Error('关键帧编排后提示词过长，请精简原分镜');
    return prompt;
  }
  const masterInstruction=masterIndex>=0?'\n统一视觉母版 @图片'+(segment.referenceIds.length+masterIndex+1)+'：仅统一主色/辅色、真实商品可见外形、空间材质、主补光和反射；不要把末镜姿态复制到开场。其他参考图仅描述各自计划镜头瞬间，仍按原时间轴执行实际动态事件。':'';
  const prompt=segment.prompt+'\n已确认 CGI 视觉设计参考（不是视频首尾帧/实物证据）：\n'+lines.join('\n')+masterInstruction+
    (spec.storyboard?.visualDesign?.motionDesign?'\n按原分镜时序、动态事件轨迹、速度变化、视觉交接与高潮三阶段连接上述静态视觉；':'\n按原分镜时序、镜头动作与高潮三阶段连接上述静态视觉；')+'保留同一商品的形态、表面纹理、色泽、光线方向与空间逻辑。在镜头间用原计划的运动及匹配衔接，不复制成静态幻灯片，不把生成图当作身份或真实产地依据。真实商品参考与原事实优先，禁止额外杜撰。';
  if(prompt.length>16000)throw Error('关键帧编排后提示词过长，请精简原分镜');
  return prompt;
}
export async function readBoundKeyframeImages(spec,route,root){
  const b=validateBinding(spec,route),images=new Map();
  if(!b)return images;
  const files=createKeyframeFiles(join(root,'keyframes'));
  for(const f of b.frames)images.set(f.assetId,await files.read(f.boardId,f.frameId,f.metadata));
  return images;
}
export function checkGeneratedImage(image,frame){
  if(!image||!Buffer.isBuffer(image.data)||image.sha256!==frame.metadata.sha256||hash(image.data)!==frame.metadata.sha256||
    image.mediaType!==frame.metadata.mediaType||image.data.length!==frame.metadata.bytes)throw Error('已确认关键帧原图不可用或摘要已变化，未提交视频');
}
