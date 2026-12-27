import {resolveConfig} from '../providers/seedance/config.js';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {createVideoService} from '../businesses/video/service.js';
import {planDurations} from '../businesses/video/planning.js';
import {creativeSchema} from '../businesses/director/schema.js';

const str={type:'string'},int={type:'integer'},bool={type:'boolean'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const idFields={projectId:str,segmentId:str};
const timeline={id:str,startMs:int,endMs:int};
const shot=object({...timeline,purpose:str},['id','startMs','endMs','purpose']);
const segment=object({...timeline,prompt:str,referenceIds:{type:'array',items:str}},['id','startMs','endMs','prompt','referenceIds']);
const reference=object({id:str,kind:{type:'string',enum:['image']},role:{type:'string',enum:['first_frame','last_frame','reference_image']},url:str},['id','kind','role','url']);
const plan=object({totalDurationMs:int,modelFamily:{type:'string',enum:['seedance-2.0','seedance-2.5']},shots:{type:'array',items:shot},segments:{type:'array',items:segment},references:{type:'array',items:reference}},['totalDurationMs','modelFamily','shots','segments','references']);
export function createQuestionAdapter(ctx){
  return async (exec,question)=>{
    if(exec?.signal?.aborted)return {approved:false};
    let questions,approval;
    try{
      questions=ctx.get?.('userQuestions')??exec?.agent?.ctx?.get?.('userQuestions');
      approval=ctx.get?.('approval')??exec?.agent?.ctx?.get?.('approval');
      const policy=approval?.overrideOf?.(exec?.agent?.session)??approval?.config?.policy;
      if(policy==='never'||typeof questions?.ask!=='function')return {approved:false};
    }catch{return {approved:false};}
    // Only a real response from the host question service can grant approval.
    // The model cannot pass an approved boolean or fabricate an answer in tool args.
    try{
      const result=await questions.ask({agent:exec.agent,signal:exec.signal,...(exec.callId?{wait:{callId:exec.callId}}:{}),questions:[{
        id:question.id,header:question.header,question:question.question,multiSelect:false,
        options:[{label:question.approveLabel},{label:question.rejectLabel}]
      }]});
      const answer=result?.answers?.find(a=>a.id===question.id);
      if(exec?.signal?.aborted||!answer)return {approved:false};
      if(typeof answer.custom==='string'&&answer.custom.trim())return {approved:false,feedback:answer.custom.trim()};
      return {approved:!answer.custom&&Array.isArray(answer.selected)&&answer.selected.length===1&&answer.selected[0]===question.approveLabel};
    }catch{return {approved:false};}
  };
}
export function createVideoTools(ctx,config,guard,dependencies={}){
  const configSource=dependencies.configSource??(()=>resolveConfig(config));
  const service=createVideoService({
    store:dependencies.store??createStore(),
    configSource,
    clientFactory:dependencies.clientFactory,
    ask:createQuestionAdapter(ctx),
    download:dependencies.download,
    pause:dependencies.pause,
  });
  const tool=(name,description,parameters,handler,timeoutMs=90000)=>({
    name,description,parameters,timeoutMs,
    async execute(args,exec){guard(exec,ctx);return handler(args??{},exec);}
  });
  const owner=sessionOwner;
  return [
    tool('film_video_config','只读查看本插件当前 Seedance 渠道、模型和制作能力。绝不返回密钥或发送请求。',object({},[]),()=>service.config()),
    tool('film_video_plan','只读计算目标时长的合法生成段，尽量减少请求数并优先匹配用户给定的切点；不生成、不计费。',object({durationSeconds:{type:'integer',minimum:4,maximum:300},preferredCutsSeconds:{type:'array',items:{type:'integer'}}},['durationSeconds']),(a)=>planDurations(a.durationSeconds,{...configSource().route,preferredCutsSeconds:a.preferredCutsSeconds??[]})),
    tool('film_video_prepare','保存当前会话的完整制作计划。新创作必须携带 creative（导演简报原始 request 和六项 treatment），规格与简报一致。推荐的规格在方案审核集中确认；此前仅草案。镜头与生成段分开，不生成不扣费。',object({title:str,ratio:{type:'string',enum:['16:9','9:16']},resolution:{type:'string',enum:['480p','720p']},generateAudio:bool,plan,creative:creativeSchema},['title','ratio','resolution','generateAudio','plan','creative']),(a,e)=>{if(!a.creative)throw Error('新方案需要导演简报及创意方案，请先调用 film_director_brief');return service.prepare(a,owner(e));}),
    tool('film_video_review','展示完整保存方案后通过宿主弹窗审核。只有真实用户答复允许后才标记已审核，不接受 approved 参数，不会生成。',object({projectId:str},['projectId']),(a,e)=>service.review(a.projectId,owner(e),e),300000),
    tool('film_video_submit','仅使用已审核项目ID和生成段ID，宿主弹窗取得本段付费授权后提交真实 Seedance 任务。立即返回任务记录，不自动重试。',object(idFields,['projectId','segmentId']),(a,e)=>service.submit(a.projectId,a.segmentId,owner(e),e),360000),
    tool('film_video_status','查询原任务状态；waitSeconds=0单次查询，最大180秒等待。超时保留任务；不会重复提交或新增生成费用。',object({...idFields,waitSeconds:{type:'integer',minimum:0,maximum:180}},['projectId','segmentId']),(a,e)=>service.status(a.projectId,a.segmentId,owner(e),e,{waitSeconds:a.waitSeconds??0}),300000),
    tool('film_video_download','仅下载原任务真实成功的 MP4 到固定项目目录。已取件复用本地文件。多段不会自动合并。',object(idFields,['projectId','segmentId']),(a,e)=>service.downloadResult(a.projectId,a.segmentId,owner(e),e),240000),
    tool('film_video_projects','读取当前会话真实项目（list 或 read），不调用供应商、不计费。',object({action:{type:'string',enum:['list','read']},projectId:str},['action']),(a,e)=>a.action==='list'?service.list(owner(e)):a.action==='read'?service.read(a.projectId,owner(e)):(()=>{throw Error('不支持该动作')})()),
    tool('film_video_reconcile','仅为提交结果不明且无任务ID的生成段关联用户在渠道后台核实的原任务ID。先查询并真实确认，不重新提交。',object({...idFields,taskId:str},['projectId','segmentId','taskId']),(a,e)=>service.bindExisting(a.projectId,a.segmentId,a.taskId,owner(e),e),360000)
  ];
}
