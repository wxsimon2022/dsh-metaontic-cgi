import {resolveConfig} from '../providers/seedance/config.js';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {createVideoService} from '../businesses/video/service.js';
import {planDurations} from '../businesses/video/planning.js';
import {directorPrepareSchema,shotRevisionSchema} from '../businesses/director/storyboard-schema.js';
import {FEEDBACK_GUIDANCE} from '../businesses/director/result-feedback.js';

const str={type:'string'},int={type:'integer'},bool={type:'boolean'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const idFields={projectId:str,segmentId:str};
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
    tool('film_video_prepare','保存专业分镜制作计划：必须先 film_director_compile，然后使用同一 title、creative、storyboard 和 previewDigest。服务端重新编译并强制通过导演质量规则，拒绝自行传入提示词、质量结果或规格覆盖；未审核不提交、不扣费。',directorPrepareSchema,(a,e)=>{
      if(!a.creative||!a.storyboard)throw Error('新方案需要导演简报及专业分镜，请先调用 film_director_compile');
      return service.prepare(a,owner(e));
    }),
    tool('film_video_revise_shot','仅局部修改当前会话既有专业分镜中的一个镜头，不改时长、人物身份、真实素材或原始台词。先 action=preview 返回编译预览与受影响生成段，再 action=prepare 加相同 previewDigest 保存新草案。旧任务不变，不自动复用片段、不重拍、不提交或收费。',shotRevisionSchema,(a,e)=>service.reviseShot(a,owner(e))),
    tool('film_video_result_feedback','只读将用户明确描述的已成功生成段反馈按本段时间映射到计划镜头。仅传用户确实提供的观察；没有时间则使用整段区间，不能虚构观察。本工具不读取视频或音频、不自动审片、不保存、不提交。',object({...idFields,
      observations:{type:'array',minItems:1,maxItems:20,items:object({startMs:int,endMs:int,category:{type:'string',enum:Object.keys(FEEDBACK_GUIDANCE)},description:str},['startMs','endMs','category','description'])}},['projectId','segmentId','observations']),(a,e)=>service.resultFeedback(a,owner(e))),
    tool('film_video_review','展示完整保存方案后通过宿主弹窗审核。只有真实用户答复允许后才标记已审核，不接受 approved 参数，不会生成。',object({projectId:str},['projectId']),(a,e)=>service.review(a.projectId,owner(e),e),300000),
    tool('film_video_submit','仅使用已审核项目ID和生成段ID，宿主弹窗取得本段付费授权后提交真实 Seedance 任务。立即返回任务记录，不自动重试。',object(idFields,['projectId','segmentId']),(a,e)=>service.submit(a.projectId,a.segmentId,owner(e),e),360000),
    tool('film_video_status','查询原任务状态；waitSeconds=0单次查询，最大180秒等待。超时保留任务；不会重复提交或新增生成费用。',object({...idFields,waitSeconds:{type:'integer',minimum:0,maximum:180}},['projectId','segmentId']),(a,e)=>service.status(a.projectId,a.segmentId,owner(e),e,{waitSeconds:a.waitSeconds??0}),300000),
    tool('film_video_download','仅下载原任务真实成功的 MP4 到固定项目目录。已取件复用本地文件。多段不会自动合并。',object(idFields,['projectId','segmentId']),(a,e)=>service.downloadResult(a.projectId,a.segmentId,owner(e),e),240000),
    tool('film_video_projects','读取当前会话真实项目（list 或 read），不调用供应商、不计费。',object({action:{type:'string',enum:['list','read']},projectId:str},['action']),(a,e)=>a.action==='list'?service.list(owner(e)):a.action==='read'?service.read(a.projectId,owner(e)):(()=>{throw Error('不支持该动作')})()),
    tool('film_video_reconcile','仅为提交结果不明且无任务ID的生成段关联用户在渠道后台核实的原任务ID。先查询并真实确认，不重新提交。',object({...idFields,taskId:str},['projectId','segmentId','taskId']),(a,e)=>service.bindExisting(a.projectId,a.segmentId,a.taskId,owner(e),e),360000)
  ];
}
