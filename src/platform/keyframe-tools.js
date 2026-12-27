import {createHash} from 'node:crypto';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {resolveConfig} from '../providers/seedance/config.js';
import {resolveImageConfig} from '../providers/seedream/config.js';
import {createKeyframeService} from '../businesses/keyframe/service.js';
import {createQuestionAdapter} from './video-tools.js';

const str={type:'string'},bool={type:'boolean'};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const frameFields={boardId:str,frameId:str};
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
  }};
}
export const keyframeImageOutput={schema:{type:'object'},render(_args,value){
  if(value?.status!=='image_ready'||!value.image)return [{type:'text',text:JSON.stringify(value)}];
  const {image,...summary}=value;
  return [{type:'text',text:JSON.stringify(summary)},{type:'text',text:'AI 关键帧 · '+value.label},{type:'image',attachment:image}];
}};
export function createKeyframeTools(ctx,config,guard,dependencies={}){
  const videoConfigSource=dependencies.configSource??(()=>resolveConfig(config));
  const imageConfigSource=dependencies.imageConfigSource??(()=>resolveImageConfig(videoConfigSource()));
  const service=createKeyframeService({videoStore:dependencies.store??createStore(),configSource:imageConfigSource,
    materials:dependencies.materials,host:dependencies.keyframeHost,ask:createQuestionAdapter(ctx),
    clientFactory:dependencies.imageClientFactory,download:dependencies.imageDownload,pause:dependencies.imagePause});
  const tool=(name,description,parameters,execute,timeoutMs=90000)=>({name,description,parameters,timeoutMs,
    execute(args,exec){guard(exec,ctx);return execute(args??{},exec);}});
  const owner=sessionOwner;
  return [
    tool('cgi_keyframes_config','只读核对 Seedream 5.5 关键帧配置，固定 MetaOntic AI、1K 和实际支持的横竖版请求尺寸；不显示密钥、不联网、不计费。',object({}),()=>service.config()),
    tool('cgi_keyframes_plan','基于已保存且质量通过的4–15秒单段商品 CGI 分镜，按开场、高潮、主视觉自动选择独立关键帧，includeProof=true 可追加不重合的证据镜头。冻结原方案摘要、静态画面提示词和真实参考用途，返回图片方案 ID 与数量。只保存本地图片草案，不调用模型、不计费、不绑定视频。',object({projectId:str,includeProof:bool},['projectId']),(a,e)=>service.plan(a,owner(e))),
    tool('cgi_keyframes_submit','仅用户明确选择实际生成关键帧并查看数量、规格及参考用途后调用。传 boardId、实际 frameIds（1–4张未提交帧），宿主一次集中付费确认，每张单独提交真实 Seedream 任务；仅在确认后才读取/发送已确认参考。提交结果不明停止后续请求，不自动重试，不生成视频。',object({boardId:str,frameIds:{type:'array',minItems:1,maxItems:4,uniqueItems:true,items:str}},['boardId','frameIds']),(a,e)=>service.submit(a,owner(e),e),360000),
    tool('cgi_keyframes_status','查询本会话原图片任务及取得真实图片原件。每次指定一张 frameId；waitSeconds 最大90秒。成功后保存不可变原图及摘要；取件失败稍后查询原任务，不重提或新增生成费用。不声称原图已在对话显示。',object({...frameFields,waitSeconds:{type:'integer',minimum:0,maximum:90}},['boardId','frameId']),(a,e)=>service.status(a,owner(e),e),240000),
    {...tool('cgi_keyframes_get','只读取已成功保存的真实关键帧原图并验证内容摘要，支持宿主通过真实图片附件输出，宿主能力不足仅返回已核实的本地文件。生成图不是用户实物照片、不绑定视频，不收费。只有实际结果含图片附件才称为图片已返回。',object(frameFields,['boardId','frameId']),(a,e)=>service.getImage(a,owner(e),e)),output:keyframeImageOutput},
    tool('cgi_keyframes_boards','读取本会话真实关键帧方案及状态；action=list 或 read，不联网。正常只展示简明状态，用户明确要完整图像提示词时 read 并传 includePrompts=true。',object({action:{type:'string',enum:['list','read']},boardId:str,includePrompts:bool},['action']),(a,e)=>{
      if(a.action==='list')return service.list(owner(e));
      if(a.action==='read')return service.read(a.boardId,owner(e),a.includePrompts===true);
      throw Error('关键帧读取动作无效');
    }),
  ];
}
