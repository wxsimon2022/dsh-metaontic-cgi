import {isDeepStrictEqual} from 'node:util';
import {choosePlan,createConfirmationGuard} from './plan-choice.js';
import {createAcceptanceService} from '../businesses/video/acceptance.js';
import {waitForAnswer} from './question-wait.js';
import {resolveConfig} from '../providers/seedance/config.js';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {createVisualReviewService} from '../businesses/video/visual-review-service.js';
import {visualChecksSchema} from '../businesses/director/visual-review.js';
import {createVideoMonitor} from './video-monitor.js';
import {videoDeliveryOutput} from './video-playback.js';
import {visualEvidenceOutput} from './visual-host.js';
import {createVideoService} from '../businesses/video/service.js';
import {planDurations,assertVideoDuration,VIDEO_SECONDS} from '../businesses/video/planning.js';
import {directorPrepareSchema,shotRevisionSchema,shotsRevisionSchema} from '../businesses/director/storyboard-schema.js';
import {draftPrepareSchema} from './director-drafts.js';
import {storyboardLayoutFailure} from '../businesses/director/storyboard-layout.js';
import {FEEDBACK_GUIDANCE} from '../businesses/director/result-feedback.js';
import {presentPlan,splitPromptVisibility,promptVisibilitySchema,summarizeProduction,summarizeReview} from './plan-presentation.js';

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
      const result=await waitForAnswer(questions,{agent:exec.agent,signal:exec.signal,...(exec.callId?{wait:{callId:exec.callId}}:{}),questions:[{
        id:question.id,header:question.header,question:question.question,multiSelect:false,
        options:[...(question.choices??[{label:question.approveLabel}]).map(({label,description})=>({label,...(description?{description}:{})})),{label:question.rejectLabel}]
      }]});
      if(result?.timedOut)return {approved:false,timedOut:true};
      const answer=result?.answers?.find(a=>a.id===question.id);
      if(question.choices&&result?.answers?.length!==1)return {approved:false};
      if(exec?.signal?.aborted||!answer)return {approved:false};
      if(typeof answer.custom==='string'&&answer.custom.trim())return {approved:false,feedback:answer.custom.trim()};
      if(answer.custom||!Array.isArray(answer.selected)||answer.selected.length!==1)return {approved:false};
      if(question.choices){
        const match=question.choices.find(o=>o.label===answer.selected[0]);
        return match?{choice:match.id}:{approved:false};
      }
      return {approved:answer.selected[0]===question.approveLabel};
    }catch{return {approved:false};}
  };
}
export function createVideoTools(ctx,config,guard,dependencies={}){
  const configSource=dependencies.configSource??(()=>resolveConfig(config));
  const store=dependencies.store??createStore();
  const visual=createVisualReviewService({store,host:dependencies.visualHost,materials:dependencies.materials,...dependencies.visualSampler});
  const acceptance=createAcceptanceService({store,ask:createQuestionAdapter(ctx),...dependencies.acceptanceSampler});
  const ask=createConfirmationGuard(createQuestionAdapter(ctx));
  const service=createVideoService({
    store,
    enforceDuration:dependencies.productionTools===true,
    configSource,
    clientFactory:dependencies.clientFactory,
    ask,
    download:dependencies.download,
    pause:dependencies.pause,
    referenceLookup:dependencies.referenceLookup,researchLookup:dependencies.researchLookup,materials:dependencies.materials,compiler:dependencies.compiler,freezeMaterials:dependencies.productionTools===true,
  });
  const monitor=createVideoMonitor(service,dependencies.videoMonitor);
  dependencies.addCleanup?.(()=>monitor.close());
  if(dependencies.productionTools===true&&dependencies.addCleanup)void monitor.restore();
  const explicitlyInspectable=new Set(['cgi_video_revise_shot','cgi_video_revise_shots','cgi_video_projects','cgi_video_compiler_variant','cgi_video_prepare_draft']);
  const tool=(name,description,parameters,handler,timeoutMs=90000)=>({
    name,description,parameters:explicitlyInspectable.has(name)?promptVisibilitySchema(parameters):parameters,timeoutMs,
    async execute(args,exec){
      guard(exec,ctx);
      const {source,includePrompts}=explicitlyInspectable.has(name)?splitPromptVisibility(args):{source:args??{},includePrompts:false};
      try{return presentPlan(await handler(includePrompts&&['cgi_video_prepare_draft','cgi_video_projects'].includes(name)?{...source,includeDetails:true}:source,exec),includePrompts);}
      catch(error){return storyboardLayoutFailure(error);}
    }
  });
  const owner=sessionOwner;
  const checked=async(a,e,fn)=>{if(dependencies.intent)await dependencies.intent.assertProject(e,await service.read(a.projectId,owner(e)));return fn();};
  return [
    tool('cgi_video_config','只读查看本插件当前 Seedance 渠道、模型和制作能力。绝不返回密钥或发送请求。',object({},[]),()=>service.config()),
    tool('cgi_video_plan','只读检查单段 15 秒视频计划，不生成、不计费。',object({durationSeconds:{type:'integer',enum:[VIDEO_SECONDS]},preferredCutsSeconds:{type:'array',items:{type:'integer'}}},[]),a=>{
      const {route}=configSource(),seconds=a.durationSeconds??VIDEO_SECONDS;
      assertVideoDuration(seconds,route);
      return planDurations(seconds,{...route,preferredCutsSeconds:a.preferredCutsSeconds??[]});
    }),
    ...(dependencies.drafts?[tool('cgi_video_prepare_draft','先展示编译通过的方案，制作时由本工具单选确认方案与模式，禁止提前另问。仅用户明确只保存时传 saveOnly=true。只传当前会话 draftId 和 cgi_director_compile_draft 返回的 previewDigest；本地复核暂存分镜、素材和质量摘要；相同输入复用编译结果，不重发大 JSON。不审核、不提交、不扣费。',{...draftPrepareSchema,properties:{...draftPrepareSchema.properties,includeDetails:bool,saveOnly:bool}},async(a,e)=>{
      const id=owner(e);dependencies.drafts.assertCreation?.(a.draftId,id,dependencies.intent?.creationId?.(e));const source=dependencies.drafts.read(a.draftId,id,{production:true});
      dependencies.intent?.assertSource(e,source,configSource().route);
      const creationId=dependencies.intent?.creationId?.(e)??null;
      if(dependencies.productionTools&&a.saveOnly===true&&await ask.paused(e))
        return {status:'paused',pendingConfirmation:'plan',stopRetry:true,reason:'本轮确认未完成，保留草稿，不另行保存。'};
      const confirm=dependencies.productionTools&&a.saveOnly!==true?async(spec,cfg)=>{
        const decision=await choosePlan(ask,e,spec,cfg,dependencies.imageConfigSource);
        if(!decision.productionMode)return decision;
        dependencies.drafts.assertCreation?.(a.draftId,id,dependencies.intent?.creationId?.(e));
        if(!isDeepStrictEqual(source,dependencies.drafts.read(a.draftId,id,{production:true})))
          throw Error('确认期间草稿已变化，请重新编译预览');
        return decision;
      }:null;
      const result=await service.prepare({...source,previewDigest:a.previewDigest},id,[],e,null,creationId,confirm);
      if(result.pendingConfirmation)return result;
      dependencies.intent?.attachProject?.(e,result);
      return dependencies.drafts.compactMode?.(a.draftId,id)===true&&a.includeDetails!==true?summarizeProduction(result):result;
    },300000)]:[]),
    tool('cgi_video_prepare','仅兼容短小完整分镜；长方案用 cgi_video_prepare_draft。用户已确认方案或明确要求保存后才保存专业分镜制作计划，必须先 cgi_director_compile，然后使用同一 title、creative、storyboard 和 previewDigest。服务端重新编译并强制通过导演质量规则，拒绝自行传入提示词、质量结果或规格覆盖；未审核不提交、不扣费。',directorPrepareSchema,(a,e)=>{
      if(!a.creative||!a.storyboard)throw Error('新方案需要导演简报及专业分镜，请先调用 cgi_director_compile');
      dependencies.intent?.assertSource(e,a,configSource().route);
      return service.prepare(a,owner(e),[],e);
    }),
    tool('cgi_video_revise_shot','仅局部修改当前会话既有专业分镜中的一个镜头，不改时长、人物身份、真实素材或原始台词。先 action=preview 返回编译预览与受影响生成段，再 action=prepare 加相同 previewDigest 保存新草案。旧任务不变，不自动复用片段、不重拍、不提交或收费。默认省略完整执行提示词，仅用户主动要求查看时传 includePrompts=true。',shotRevisionSchema,(a,e)=>service.reviseShot(a,owner(e),e)),
    tool('cgi_video_revise_shots','一次联合修改当前会话已有方案的1–12个指定镜头，可用 changes.links 同步当前运动事件、效果及关联高潮/主视觉构图，并调整相邻状态转场。不得改商品特征、创意路线或原话；缺关联修改则拒绝。使用 edits（shotId、changes），先 preview 返回新质量报告与受影响段，再以相同 edits 和 previewDigest prepare 新草案。不改变时长、身份、素材、原话，不创建中间草案，不提交或收费。默认省略完整执行提示词，仅用户主动要求查看时传 includePrompts=true。',shotsRevisionSchema,(a,e)=>service.reviseShots(a,owner(e),e)),
    tool('cgi_video_result_feedback','只读将用户明确描述的已成功生成段反馈按本段时间映射到计划镜头。仅传用户确实提供的观察；没有时间则使用整段区间，不能虚构观察。本工具不读取视频或音频、不自动审片、不保存、不提交。',object({...idFields,
      observations:{type:'array',minItems:1,maxItems:20,items:object({startMs:int,endMs:int,category:{type:'string',enum:Object.keys(FEEDBACK_GUIDANCE)},description:str},['startMs','endMs','category','description'])}},['projectId','segmentId','observations']),(a,e)=>service.resultFeedback(a,owner(e))),
    tool('cgi_video_retake','仅在用户明确要求保持原方案再拍一次时，为当前会话已确认终态的单段项目创建或取回独立下一版草案。原镜头、规格、提示词全部保留；不复制旧审批、结果或费用授权，不提交、不计费。修改内容应使用改稿或重新编译，而不是同方案重拍。',object({projectId:str},['projectId']),(a,e)=>service.retake(a,owner(e))),
    tool('cgi_keyframe_preview','仅在用户选择视觉预演或明确要求参考构图时使用。基于已保存专业分镜，将真实上传且绑定的照片以及用户明确选择的镜头参考图片生成离线 HTML 构图板。selections 可选（shotId、attachmentId），未绑定图仅用于预演，不影响制作。mode=reference 需要真实上传图；mode=design 即使没有图片也返回明确标注的文字构图、时间线和高潮三阶段设计板，有图时附参考；不伪造画面。返回真实本地文件路径；不是AI生成关键帧、模型输出预测或实际成片，不联网、不计费、不审核。',object({projectId:str,mode:{type:'string',enum:['reference','design']},selections:{type:'array',maxItems:9,items:object({shotId:str,attachmentId:str},['shotId','attachmentId'])}},['projectId']),(a,e)=>service.keyframePreview(a,owner(e),e)),
    tool('cgi_video_review','展示完整面向用户的保存方案（规格、镜头、台词、素材用途）后通过宿主弹窗审核，无需重复展示完整执行提示词。只有真实用户答复允许后才标记已审核，不接受 approved 参数，不会生成。',object({projectId:str},['projectId']),(a,e)=>checked(a,e,async()=>{const result=await service.review(a.projectId,owner(e),e);return dependencies.productionTools===true?summarizeReview(result):result;}),300000),
    {...tool('cgi_video_submit','审核后独立弹窗确认本段费用。只提交一次，自动查询并取回原片。仅用户要求后台时传 background=true。返回 delivery 即可交付，不重复下载。',object({...idFields,background:bool},['projectId','segmentId']),(a,e)=>checked(a,e,async()=>{
      if(a.background!==undefined&&typeof a.background!=='boolean')throw Error('后台模式无效');
      const id=owner(e);
      const view=await service.submit(a.projectId,a.segmentId,id,e);
      const task=view.segments.find(s=>s.segmentId===a.segmentId);
      if(!dependencies.productionTools||view.reason||!task?.taskId||task.state!=='queued')return view;
      try{
        const background=await monitor.start(a.projectId,a.segmentId,id,view,{waitMs:a.background?0:180000,waitSignal:e.signal});
        if(background.result)return background.result;
        return {...view,background,notice:'已提交，尚未获得成片。继续用原任务查询取件，不重复提交。'};
      }catch{
        return {...view,notice:'已提交，自动取件未能启动。请用原任务查询取件，禁止重新提交。'};
      }
    }),600000),output:videoDeliveryOutput},
    {...tool('cgi_video_status','查询原任务状态；waitSeconds=0单次查询，最大180秒。background=true 启动有上限的本地后台查询并取件（立即返回已存任务状态，不保证主动聊天推送）；与等待互斥。autoDownload=true 在本次查询确认成功后直接取件并返回真实播放器元数据。失败保留原任务、不重提、不新增生成费用。',object({...idFields,waitSeconds:{type:'integer',minimum:0,maximum:180},background:bool,autoDownload:bool},['projectId','segmentId']),(a,e)=>checked(a,e,async()=>{
      const id=owner(e);
      if(a.background!==undefined&&typeof a.background!=='boolean'||a.autoDownload!==undefined&&typeof a.autoDownload!=='boolean')throw Error('查询模式无效');
      if(a.background){
        if(a.waitSeconds||a.autoDownload)throw Error('后台查询与本轮等待/取件不可同时指定');
        if(e.signal?.aborted)throw Error('查询已取消');
        const view=await service.read(a.projectId,id),task=view.segments.find(s=>s.segmentId===a.segmentId);
        if(!task)throw Error('生成段不存在');
        const background=await monitor.start(a.projectId,a.segmentId,id,view);
        return {projectId:a.projectId,segmentId:a.segmentId,taskId:task.taskId,state:task.state,deliveryState:task.deliveryState,background,notice:'后台查询仅处理已提交原任务；之后回查同一任务并取件，不会重复生成。'};
      }
      if(a.autoDownload&&Number.isInteger(a.waitSeconds)&&a.waitSeconds>0&&a.waitSeconds<=180&&
        monitor.state(id,a.projectId,a.segmentId)==='monitoring'){
        const result=await monitor.wait(id,a.projectId,a.segmentId,a.waitSeconds*1000,e.signal);
        if(result)return result;
        return {...await service.read(a.projectId,id,{includePlan:false}),background:monitor.state(id,a.projectId,a.segmentId)};
      }
      if(a.autoDownload){
        const saved=await service.read(a.projectId,id),existing=saved.segments.find(s=>s.segmentId===a.segmentId);
        if(existing?.state==='succeeded'&&existing.resultAvailable&&existing.localPath&&!e.signal?.aborted){
          monitor.stop(id,a.projectId,a.segmentId);
          return service.downloadResult(a.projectId,a.segmentId,id,e);
        }
      }
      if(a.waitSeconds>0||a.autoDownload)monitor.stop(id,a.projectId,a.segmentId);
      const view=await service.status(a.projectId,a.segmentId,id,e,{waitSeconds:a.waitSeconds??0});
      const task=view.segments.find(s=>s.segmentId===a.segmentId);
      if(a.autoDownload&&task?.state==='succeeded'&&task.resultAvailable&&!e.signal?.aborted)return service.downloadResult(a.projectId,a.segmentId,id,e);
      return view;
    }),300000),output:videoDeliveryOutput},
    {...tool('cgi_video_download','仅下载原任务真实成功的 MP4 到固定项目目录，通过宿主独立聊天视频卡片交付；自动读取本地容器元数据核对时长、画幅、分辨率、音轨；无法读取或不符时保留原文件并标记，不评估实际画面、不自动重拍。已取件复用本地文件。多段不会自动合并。',object(idFields,['projectId','segmentId']),(a,e)=>checked(a,e,()=>service.downloadResult(a.projectId,a.segmentId,owner(e),e)),240000),output:videoDeliveryOutput},
    tool('cgi_video_inspect','只读重新核对已取件的当前会话 MP4 元数据与冻结规格，不访问网络、不解码或审美评价、不修改或生成文件。返回 match/mismatch/inconclusive 及具体项目。',object(idFields,['projectId','segmentId']),(a,e)=>service.inspectResult(a.projectId,a.segmentId,owner(e))),
    {...tool('cgi_video_visual_evidence','针对当前会话已下载的真实成片，action=sample 使用本地 FFmpeg 解码抽样并通过 DSH 持久附件输出真实图片块，附真实时间、原分镜与可用身份参考；同一个 Agent 查看图片，可能消耗对话模型图像 token，不调用视频渠道、不重拍、不听音频。先交付原视频，用户禁止审查/图像分析则跳过；模型无视觉能力或宿主解码不可用时返回 unavailable。action=read 仅验证并读取已记录审查，不重复解码或发送图像；已有审查返回记录。',object({...idFields,action:{type:'string',enum:['sample','read']}},['projectId','segmentId','action']),(a,e)=>visual.inspect(a,owner(e),e),120000),output:visualEvidenceOutput},
    tool('cgi_video_visual_report','仅在上一独立工具结果实际提供 evidence_ready 及真实图片块之后调用。提交同一个 Agent 根据这些图片实际观察的 context.requiredReviewDimensions 要求的全部 checks（旧方案七维；商品 CGI 共十维；冻结参考片方案另按本段提供 reference_art/reference_motion/reference_hero 中适用维度，最多十三维，逐项简洁观察）；每项 issue/uncertain/no_issue_seen，问题附 major/minor，引用真实 frameIds；身份结论需真实可比 referenceIds，动作/连续性/CGI 创意执行与特效关联至少两个真实帧；参考风格比较只用 context.referenceStyle 冻结的抽象原则和原创新镜头，动态至少两个对应实际样本，不宣称逐帧匹配。证据不足用 uncertain，不能虚构帧或把抽样当完整观看。工具核验本地视频摘要、真实宿主图片结果和模型路由，记录有证据的整改建议，不改稿、不重拍、不收费。',object({...idFields,evidenceId:str,checks:visualChecksSchema},['projectId','segmentId','evidenceId','checks']),(a,e)=>visual.report(a,owner(e),e)),
    tool('cgi_video_acceptance','针对已下载原成片，action=read 只读核对本地真实文件、技术规格、已验证视觉抽样及实际冻结台词；返回待听审时间段、原文/读音及可用的本地低电平提示或质量阻塞。仅在用户明确要求验收且已展示原片/台词后 action=review 通过真实宿主弹窗记录用户看完及听审结果；技术不匹配或视觉重大问题禁止通过，缺实物证据仍声明示意或身份未核实。不是自动语音识别/商品鉴定，不重拍不收费。',object({...idFields,action:{type:'string',enum:['read','review']}},['projectId','segmentId','action']),(a,e)=>acceptance(a,owner(e),e),300000),
    tool('cgi_video_compiler_variant','仅用户明确要求新旧编译器 A/B 对照时使用。对同一已冻结新版未绑定AI关键帧的单段方案 action=preview，展示当前与上一版编译的实际长度（字符数不等于质量）；用户确认后 action=prepare 传 previewDigest 创建独立免费草案。商品、素材、分镜、模型、时长、画幅及音频不变；两次真实生成均需独立审核和费用确认。不得自动调用。',object({projectId:str,action:{type:'string',enum:['preview','prepare']},previewDigest:str},['projectId','action']),(a,e)=>checked(a,e,()=>service.compilerVariant(a,owner(e),e))),
    tool('cgi_video_quality_compare','只读对照两个当前会话同原分镜、同渠道/规格、独立成功 CGI 项目的真实抽样报告（快速与母版方案、独立同方案重拍或仅改变编译器的严格 A/B）。必须先下载并完成有效真实视觉审查；只并列实际观察，不能保证完整运动、实物身份、画面胜率或声音。不自动生成、费用或选择胜者。',object({projectA:str,projectB:str},['projectA','projectB']),(a,e)=>visual.compare(a,owner(e),e)),
    tool('cgi_video_projects','读取当前会话真实项目。list 返回 projects 数组，read 必须传列表中的 projectId。默认紧凑，完整结构传 includeDetails=true，实际词传 includePrompts=true。仅查看，不调用供应商、不计费。',object({action:{type:'string',enum:['list','read']},projectId:str,includeDetails:bool},['action']),async(a,e)=>{
      if(a.action==='list')return {projects:await service.list(owner(e))};
      if(a.action!=='read')throw Error('不支持该动作');
      if(!a.projectId)return {status:'project_id_required',projects:await service.list(owner(e)),notice:'请从当前会话的列表选择对应 projectId 后再 read，未自动选取项目。'};
      const result=await service.read(a.projectId,owner(e));
      return dependencies.productionTools===true&&a.includeDetails!==true?summarizeProduction(result):result;
    }),
    tool('cgi_video_reconcile','仅为提交结果不明且无任务ID的生成段关联用户在渠道后台核实的原任务ID。先查询并真实确认，不重新提交。',object({...idFields,taskId:str},['projectId','segmentId','taskId']),(a,e)=>service.bindExisting(a.projectId,a.segmentId,a.taskId,owner(e),e),360000)
  ];
}
