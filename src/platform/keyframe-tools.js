import {createHash} from 'node:crypto';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {resolveConfig} from '../providers/seedance/config.js';
import {resolveImageConfig} from '../providers/seedream/config.js';
import {createKeyframeService} from '../businesses/keyframe/service.js';
import {createKeyframeWorkflow,anchoredCheckDimensions} from '../businesses/keyframe/workflow.js';
import {presentPlan} from './plan-presentation.js';
import {createQuestionAdapter} from './video-tools.js';

const str={type:'string'},bool={type:'boolean'};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const frameFields={boardId:str,frameId:str};
const masterSchema=object({...frameFields,assetId:str},['boardId','frameId','assetId']);
const sha=data=>createHash('sha256').update(data).digest('hex');
// Real DSH-native image attachment output, distinct from user-uploaded image
// catalog and the evidence collector. Never registers this as product identity.
export function createKeyframeHost(getAttachments){
  return {async deliver(saved,frame,exec){
    if(exec?.signal?.aborted)throw Error('图片显示已取消');
    const host=getAttachments(exec);
    if(typeof host?.saveImage!=='function'||typeof host?.readImage!=='function')return null;
    const name='cgi-'+frame.id+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[saved.mediaType]);
    const returned=await host.saveImage({data:saved.data,mediaType:saved.mediaType,name});
    if(!returned||typeof returned.attachmentId!=='string'||!returned.attachmentId||['mediaType','bytes','width','height'].some(k=>returned[k]!==saved[k]))return null;
    const ref={attachmentId:returned.attachmentId,mediaType:returned.mediaType,bytes:returned.bytes,width:returned.width,height:returned.height,name};
    const result=await host.readImage(ref,exec?.signal);
    if(!result?.ref||['attachmentId','mediaType','bytes','width','height'].some(k=>result.ref[k]!==ref[k])||
      !(result.data instanceof Uint8Array)||result.data.byteLength!==ref.bytes||sha(result.data)!==saved.sha256)return null;
    return ref;
  },async verify(ref,expectedSha256,exec){
    const host=getAttachments(exec);if(typeof host?.readImage!=='function')throw Error('无法核验原图片附件');
    const result=await host.readImage(ref,exec?.signal);
    if(!result?.ref||['attachmentId','mediaType','bytes','width','height'].some(k=>result.ref[k]!==ref[k])||
      !(result.data instanceof Uint8Array)||result.data.byteLength!==ref.bytes||sha(result.data)!==expectedSha256)throw Error('实际图片附件字节已变化');
    return true;
  }};
}
export const keyframeImageOutput={schema:{type:'object'},render(_args,value){
  if(value?.status!=='image_ready'||!value.image)return [{type:'text',text:JSON.stringify(value)}];
  const {image,...summary}=value;
  return [{type:'text',text:JSON.stringify(summary)},{type:'text',text:'AI 关键帧 · '+value.label},{type:'image',attachment:image}];
}};
export const keyframeDeliveryOutput={schema:{type:'object'},render(_args,value){
  const {deliveries=[],...board}=value;
  const deliverySummary=deliveries.map(({frameId,status})=>({frameId,status}));
  const blocks=[{type:'text',text:JSON.stringify(deliveries.length?{...board,deliverySummary}:board)}];
  for(const delivery of deliveries)blocks.push(...keyframeImageOutput.render({},delivery));
  return blocks;
}};
export const keyframeEvidenceOutput={schema:{type:'object'},render(_args,value){
  if(value?.status!=='evidence_ready')return [{type:'text',text:JSON.stringify(value)}];
  const {frames,references,...summary}=value;
  const blocks=[{type:'text',text:JSON.stringify({...summary,frames:frames.map(({image,...f})=>f),references:references.map(({image,...r})=>r)})}];
  for(const f of frames)blocks.push({type:'text',text:'AI 设计关键帧 '+f.frameId+' · '+f.label+' v'+f.version},{type:'image',attachment:f.image});
  for(const r of references)blocks.push({type:'text',text:'真实已绑定商品参考 '+r.referenceId+' · '+r.scope},{type:'image',attachment:r.image});
  return blocks;
}};
export function createKeyframeTools(ctx,config,guard,dependencies={}){
  const videoConfigSource=dependencies.configSource??(()=>resolveConfig(config));
  const imageConfigSource=dependencies.imageConfigSource??(()=>resolveImageConfig(videoConfigSource()));
  const videoStore=dependencies.store??createStore();
  const service=createKeyframeService({videoStore,configSource:imageConfigSource,videoConfigSource,
    materials:dependencies.materials,host:dependencies.keyframeHost,ask:createQuestionAdapter(ctx),
    clientFactory:dependencies.imageClientFactory,download:dependencies.imageDownload,pause:dependencies.imagePause});
  const workflow=createKeyframeWorkflow({videoStore,keyframes:service,configSource:videoConfigSource,keyframeHost:dependencies.keyframeHost,visualHost:dependencies.visualHost,materials:dependencies.materials,ask:createQuestionAdapter(ctx)});
  const tool=(name,description,parameters,execute,timeoutMs=90000)=>({name,description,parameters,timeoutMs,
    execute(args,exec){guard(exec,ctx);return execute(args??{},exec);}});
  const owner=sessionOwner;
  async function collect(args,exec){
    const board=await service.status(args,owner(exec),exec);
    const ids=args.frameIds??[args.frameId],deliveries=[];
    for(const frame of board.frames){
      if(exec?.signal?.aborted)break;
      if(!ids.includes(frame.id)||frame.state!=='succeeded')continue;
      try{
        deliveries.push(await service.getImage({boardId:board.boardId,frameId:frame.id},owner(exec),exec));
      }catch{
        deliveries.push({frameId:frame.id,status:'delivery_unavailable',notice:'读取原图失败，请查询原任务，禁止重提。'});
      }
    }
    return deliveries.length?{...board,deliveries}:board;
  }
  async function submitAndCollect(args,exec){
    const board=await service.submit(args,owner(exec),exec);
    if(board.reason||exec?.signal?.aborted||!board.frames.some(f=>args.frameIds.includes(f.id)&&f.taskId&&
      ['submitted','running','artifact_pending','succeeded'].includes(f.state)))return board;
    try{return await collect({boardId:args.boardId,frameIds:args.frameIds,waitSeconds:90},exec);}
    catch{return {...board,reason:'已提交，自动取件未完成。请查原任务，禁止重新付费提交。'};}
  }
  const selectionFields={selectionId:str};
  return [
    tool('cgi_keyframes_revise','用户明确要求单张重绘后，按 boardId、frameId 和 change 创建独立新版本草案。已成功原图默认复用为 AI 设计参考，useParentImage=false 可明确不复用；原真实参考优先。未提交、任务不明不可重绘，旧版保留。仅规划，不扣费；另行使用 submit 确认付费。',object({...frameFields,change:{type:'string',minLength:3,maxLength:800},useParentImage:bool},['boardId','frameId','change']),(a,e)=>service.revise(a,owner(e))),
    tool('cgi_keyframes_select','根据用户选择冻结同一原分镜的关键帧版本：baseBoardId 为原始方案，frames 每个原镜头恰好一项 boardId/frameId/assetId（实际已生成资产）。使用真实保存图片校验，拒绝画幅不符、跨商品或跨会话资产。创建选择草案，不付费、不绑定。',object({baseBoardId:str,frames:{type:'array',minItems:1,maxItems:4,items:object({...frameFields,assetId:str},['boardId','frameId','assetId'])}},['baseBoardId','frames']),(a,e)=>workflow.select(a,owner(e))),
    {...tool('cgi_keyframes_consistency','对已选择的真实关键帧使用当前对话视觉模型审查。action=sample 会返回所有实际图像附件及 evidenceId（可能发生当前对话模型图像 token 用量）；只有实际图像可用时，才根据图像提交 requiredDimensions 指定的四维或五维报告。action=read 仅查询已有选择及报告。无视觉能力应提示人工看图，不伪造，不调用额外图片或视频生成。',object({...selectionFields,action:{type:'string',enum:['sample','read']}},['selectionId','action']),(a,e)=>{
      if(a.action==='sample')return workflow.inspect({selectionId:a.selectionId},owner(e),e);
      if(a.action==='read')return workflow.read(a.selectionId,owner(e));
      throw Error('一致性审查动作无效');
    }),output:keyframeEvidenceOutput},
    tool('cgi_keyframes_consistency_report','仅收到真正的 cgi_keyframes_consistency 图片证据后，由同一视觉 Agent 记录实际观察。旧独立方案四维；视觉母版方案五维（另 reference_fidelity），按实际 requiredDimensions；母版一致性通过需涵盖全部选图。真实商品比较仅引用真实 referenceIds，缺图标 uncertain，不得把 AI 一致性当实物鉴定。',object({...selectionFields,evidenceId:str,checks:{type:'array',minItems:4,maxItems:5,items:object({dimension:{type:'string',enum:anchoredCheckDimensions},status:{type:'string',enum:['consistent','issue','uncertain']},observation:{type:'string',maxLength:500},frameIds:{type:'array',minItems:1,maxItems:4,items:str},referenceIds:{type:'array',maxItems:4,items:str}},['dimension','status','observation','frameIds'])}},['selectionId','evidenceId','checks']),(a,e)=>workflow.report(a,owner(e),e)),
    tool('cgi_keyframes_bind','用户明确选择用已选关键帧生成视频后，确认准确版本及一致性状态，并创建使用该组 AI 图作为全参考的独立 Seedance 视频草案。当前渠道须明确启用本地图片和全参考；无法自动审查时仅用户已看图明确人工确认才传 manualReview=true；新版母版已观察问题须先修图。真实用户弹窗仍必需。本次不扣费、不发起生成，之后按新 projectId 走原视频审核及独立费用确认。',object({...selectionFields,manualReview:bool},['selectionId'] ),async(a,e)=>presentPlan(await workflow.bind(a,owner(e),e)),300000),
    tool('cgi_keyframes_config','只读核对 Seedream 5.5 关键帧配置，固定 MetaOntic AI、1K 横竖版请求尺寸并核对视频渠道全参考及本地附件能力。若要用图片驱动视频，先检查 videoReferenceReady；不显示密钥、不联网、不计费。',object({}),()=>{
      const image=service.config();let videoReferenceReady=false;
      try{const v=videoConfigSource();videoReferenceReady=v.configured&&v.route.referenceImages===true&&v.route.inlineImages===true;}catch{}
      return {...image,videoReferenceReady,videoReferenceNotice:videoReferenceReady?'已明确启用全参考与本地图片；实际模型权限仍需验证。':'关键帧可独立生成，但当前视频渠道未配置或未开启全参考与本地图片，不能用于视频绑定。'};
    }),
    tool('cgi_keyframes_plan','基于已保存且质量通过的4–15秒单段商品 CGI 分镜，按开场、高潮、主视觉自动选择独立关键帧，includeProof=true 可追加不重合的证据镜头。mode=anchored（新 CGI 默认）：校验视频全参考能力与图数，先主视觉母版，后续图复用该真实 AI 图片。mode=master_only 先做单张主视觉，可人工确认绑定或扩展完整预演复用母版；mode=independent 仅独立出图。可传 master={boardId,frameId:kf_hero,assetId} 复用同原分镜已生成主视觉建立新母版方案，不收费、不调用模型。返回真实图片方案及张数。',object({projectId:str,includeProof:bool,mode:{type:'string',enum:['anchored','independent','master_only']},master:masterSchema},['projectId']),(a,e)=>service.plan(a,owner(e))),
    {...tool('cgi_keyframes_submit','提交后自动查询90秒并返回原图。仅用户明确选择实际生成关键帧并查看数量、规格及参考用途后调用。传 boardId、实际 frameIds（1–4张未提交帧）。母版模式先仅提交 kf_hero，取件并让用户确认；其余图提交时传 master（真实 boardId、kf_hero、assetId），已锁定时可省略。明确费用确认后依真实图、母版、重绘图顺序发送，单独任务。提交结果不明停止后续请求，不自动重试，不生成视频。',object({boardId:str,frameIds:{type:'array',minItems:1,maxItems:4,uniqueItems:true,items:str},master:masterSchema},['boardId','frameIds']),submitAndCollect,480000),output:keyframeDeliveryOutput},
    {...tool('cgi_keyframes_status','查询本会话原图片任务及取得真实图片原件。指定 frameId 或 frameIds（1–4张，共享等待窗口）；waitSeconds 最大90秒。成功自动展示原图或返回本地文件。仅 retryable=true 可重查原任务，不重新付费。',object({...frameFields,frameIds:{type:'array',minItems:1,maxItems:4,uniqueItems:true,items:{type:'string'}},waitSeconds:{type:'integer',minimum:0,maximum:90}},['boardId']),collect,240000),output:keyframeDeliveryOutput},
    {...tool('cgi_keyframes_get','只读取已成功保存的真实关键帧原图并验证内容摘要，支持宿主通过真实图片附件输出，宿主能力不足仅返回已核实的本地文件。生成图不是用户实物照片、不自动绑定视频，不收费。只有实际结果含图片附件才称为图片已返回。',object(frameFields,['boardId','frameId']),(a,e)=>service.getImage(a,owner(e),e)),output:keyframeImageOutput},
    tool('cgi_keyframes_boards','读取本会话真实关键帧方案及状态；action=list 或 read，不联网。正常只展示简明状态，用户明确要完整图像提示词时 read 并传 includePrompts=true。',object({action:{type:'string',enum:['list','read']},boardId:str,includePrompts:bool},['action']),(a,e)=>{
      if(a.action==='list')return service.list(owner(e));
      if(a.action==='read')return service.read(a.boardId,owner(e),a.includePrompts===true);
      throw Error('关键帧读取动作无效');
    }),
  ];
}
