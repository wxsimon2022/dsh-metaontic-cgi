import {createResearchChoice} from './research-choice.js';
import {SevenInputError,sevenBlocker,sevenFields,sevenEligible,sevenGuide} from './seven-shot.js';
import {conceptSchema,conceptPacket} from './draft-concepts.js';
import {shotSchema,shotBatch} from './draft-shot.js';
import {productionInput} from './tool-input.js';
import {withArgumentStats} from './argument-stats.js';
import {flatInput,flatBatch,scalarPatch,flatDescription,scalarDescription,flatUsage} from './draft-wire.js';
import {availablePreview} from './plan-choice.js';
import {progressText,scriptPreview,compiledPlan,pausedPreview} from '../shared/draft-progress.js';
import {checkHandoffs,createDraftRecovery} from './draft-recovery.js';
import {createReferenceVideoAnalysis,referenceVideoTools} from './reference-video.js';
import {registerVersionCheck} from './version.js';
import {registerSearchCheck} from './search-check.js';
import {registerModelCheck} from './check-model.js';
import {recommendVisualDirection,VISUAL_APPROACHES} from '../businesses/director/visual-direction.js';
import {recommendCreativeDirection,CAMPAIGN_TYPES} from '../businesses/director/creative-engine.js';
import {AGENT_ID,SCENES,TASKS,MODELS,KNOWLEDGE} from '../core/manifest.js';
import {corePrompt} from '../core/prompt-loader.js';
import {createRuleDelivery} from './rule-delivery.js';
import {validatePlan} from '../core/plan-validator.js';
import {createVideoTools,createQuestionAdapter} from './video-tools.js';
import {createProductAssetLibrary} from '../businesses/director/product-assets.js';
import {createKeyframeTools,createKeyframeHost} from './keyframe-tools.js';
import {requestSchema} from '../businesses/director/schema.js';
import {directorSourceSchema} from '../businesses/director/storyboard-schema.js';
import {storyboardLayoutFailure} from '../businesses/director/storyboard-layout.js';
import {storyboardPreview} from '../businesses/director/storyboard.js';
import {createCreativeHistory} from './creative-history.js';
import {createProductResearch} from '../businesses/director/product-research.js';
import {createVisualHost} from './visual-host.js';
import {createMaterials} from './materials.js';
import {createStore,sessionOwner} from '../businesses/video/store.js';
import {registerVideoPlayback} from './video-playback.js';
import {VIDEO_SECONDS,durationNotice} from '../businesses/video/planning.js';
import {recommendBrief,durationSupported,explicitGoalDuration} from '../businesses/director/brief.js';
import {resolveConfig} from '../providers/seedance/config.js';
import {askVideoSpecs} from './brief-question.js';
import {createBriefSelection} from './brief-selection.js';
import {presentPlan,splitPromptVisibility,promptVisibilitySchema,summarizeProduction} from './plan-presentation.js';
import {createDirectorDrafts,draftGuide,DraftFieldError,directorDraftSchema,draftCompileSchema,directorDraftOpenSchema,directorDraftPatchSchema,directorDraftBatchSchema} from './director-drafts.js';
import {writeInstructions,parts} from './draft-contract.js';
import {createGuideDelivery,featureSources} from './draft-guide.js';
import {createPerformanceTracker} from './performance.js';
import {createDirectorIntent,currentTurn,turnContext,supportsOrigin,plainProductVideo} from './director-intent.js';
import {createCreationCheckpoints} from './creation-checkpoints.js';
import {createCompilerCache} from './compiler-cache.js';

// Keep all route IDs and technique choices. Only expand the three recommended
// routes in the production conversation; the compiler still uses the full brief.
function compactBrief(brief){
  const routes=brief.cgiCreativeRoutes;
  if(!routes)return brief;
  return {...brief,cgiCreativeRoutes:{...routes,routes:routes.routes.map(route=>
    routes.shortlist.includes(route.id)?route:{id:route.id,techniques:route.techniques})}};
}

export function selectedPreset(context,ctx) {
  const agent=context?.agent, session=agent?.session;
  if(!session) return null;
  for(const owner of [agent?.ctx,ctx]) {
    try{
      const service=owner?.get?.('agentPresets');
      if(typeof service?.presetForSession==='function') return service.presetForSession(session)??null;
    }catch{return null;}
  }
  return session.header?.agentPreset??null;
}
export const isDirector=(context,ctx)=>selectedPreset(context,ctx)===AGENT_ID;
const str={type:'string'}, int={type:'integer'};
const outlineFields=Object.fromEntries(['hook','development','ending'].map(k=>[k,{type:'string',minLength:1,maxLength:160}]));
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
function guard(exec,ctx){if(!isDirector(exec,ctx))throw new Error('请切换至 CGI广告导演预设再使用该工具。');}
export const draftWriteOutput={
  schema:{type:'object'},
  render(_args,value){
    const {progressSummary,scriptPreview:preview,timelineRevision,...result}=value;
    return [{type:'text',text:JSON.stringify(result)}];
  },
  presentationMeta(args,value){
    const summary=progressText(value?.progressSummary);
    if(!summary||value.timelineRevision||value.status!=='written'||value.committed!==true||!args?.draftId||args.draftId!==value.draftId)return {};
    const script=scriptPreview(value.scriptPreview);
    const tracking=script?.kind==='outline'||args.section==='treatment'?{}:{metaonticCgiDraftId:args.draftId};
    return {...tracking,metaonticCgiProgress:summary,...(script?{metaonticCgiScript:script}:{})};
  }
};
export function makeTools(ctx,config={},dependencies={}) {
  const selections=dependencies.selections??createBriefSelection((exec,options)=>askVideoSpecs(ctx,exec,options));
  const research=dependencies.research??createProductResearch(dependencies.getWebService??(exec=>exec?.agent?.ctx?.get?.('web')??ctx.get?.('web')),{config,ask:createQuestionAdapter(ctx)});
  const materials=dependencies.materials??createMaterials(exec=>exec?.agent?.ctx?.get?.('attachments')??ctx.get?.('attachments'));
  const keyframeHost=dependencies.keyframeHost??createKeyframeHost(exec=>exec?.agent?.ctx?.get?.('attachments')??ctx.get?.('attachments'));
  const visualHost=dependencies.visualHost??createVisualHost(exec=>exec?.agent?.ctx?.get?.('attachments')??ctx.get?.('attachments'),exec=>exec?.agent?.ctx?.get?.('llm')??ctx.get?.('llm'));
  const referenceAnalysis=dependencies.referenceAnalysis??createReferenceVideoAnalysis({getAttachments:exec=>exec?.agent?.ctx?.get?.('attachments')??ctx.get?.('attachments'),host:visualHost});
  const flat=dependencies.productionTools===true;
  const drafts=dependencies.drafts??createDirectorDrafts();
  const intent=dependencies.intent??createDirectorIntent();
  const guides=createGuideDelivery(draftGuide);
  dependencies.addCleanup?.(()=>guides.clear());
  function guideResult(owner,result){
    if(!flat)return result;
    // The flat shot tool already declares the camera and motion fields. Keep
    // full definitions available on demand for multi-subject shots and edits.
    if(result.fieldGuide?.shot&&result.fieldGuide.motionEvent){
      const {shot,motionEvent,...fieldGuide}=result.fieldGuide;
      result={...result,fieldGuide};
    }
    return guides.automatic(owner,result);
  }
  // Persist no artwork, drafts or approvals in the variation hints.
  const history=createCreativeHistory(config);
  dependencies.addCleanup?.(()=>history.clear());
  const directions=new Map();
  dependencies.addCleanup?.(()=>directions.clear());
  const choice=createResearchChoice(createQuestionAdapter(ctx));
  const paused=new Map();
  const stoppedDrafts=new Map();
  dependencies.addCleanup?.(()=>{choice.clear();paused.clear();stoppedDrafts.clear();});
  const recovery=createDraftRecovery();
  dependencies.addCleanup?.(()=>recovery.clear());
  function writeDraft(method,args,exec){
    guard(exec,ctx);
    const owner=sessionOwner(exec);
    drafts.assertCreation?.(args.draftId,owner,intent.creationId?.(exec));
    try{
      // Accept already decoded calls from older host sessions, but never
      // advertise nested array inputs in the production schema.
      const legacy=Object.hasOwn(args,method==='batch'?'packets':'fields');
      const single=flat&&!legacy&&method!=='outline';
      const result=guideResult(owner,method==='concepts'?drafts.patch(conceptPacket(args,drafts.read(args.draftId,owner)),owner):
        method==='shot'?drafts.batch(shotBatch(args,drafts.isPhoto?.(args.draftId,owner)),owner):
        single&&method==='batch'&&args.section==='bundle'?drafts.batch(flatInput(method,args),owner):
        single?drafts.patch(flatInput(method,args),owner):drafts[method](args,owner));
      if(result.committed&&result.scriptPreview?.kind==='outline'){
        const id=intent.creationId?.(exec);
        if(id){
          const request=intent.outlineRequest?.(exec);
          const [hook,development,ending]=result.scriptPreview.lines.map(line=>line.text);
          const repeat=request&&history.rememberOutline(owner,id,request,{hook,development,ending});
          if(repeat)result.creativeHint=[result.creativeHint,repeat].filter(Boolean).join('');
        }
      }
      if(flat&&['concepts','batch','patch'].includes(method)&&result.conceptPreflight?.ready){
        const advice=result.conceptPreflight.peakAdvice;
        if(advice)return recovery.track(owner,args.draftId,'write',{...result,nextTool:'cgi_director_draft_batch',notice:advice.message});
        const request=intent.outlineRequest?.(exec);
        const direction=request&&recommendVisualDirection(request,recommendCreativeDirection(request).type);
        if(request&&sevenEligible(request,direction)&&!result.unfinishedCount&&!args.route2&&!result.conceptPreflight.ranking){
          const blocker=sevenBlocker(drafts.read(args.draftId,owner),direction);
          if(blocker)return recovery.track(owner,args.draftId,'write',{...result,notice:blocker});
          const {fieldGuide,...saved}=result;
          return recovery.track(owner,args.draftId,'write',{...saved,nextTool:'cgi_director_compile_draft',notice:sevenGuide});
        }
      }
      return recovery.track(owner,args.draftId,'write',result);
    }
    catch(error){
      if(error instanceof DraftFieldError){
        if(flat&&method==='batch'&&!Object.hasOwn(args,'packets')){
          error.result.notice='本次未写入。保留已存内容，按 issues 修正后用 cgi_director_draft_patch 逐字段补写本次缺项，勿重发大批参数。';
          error.result.nextTool='cgi_director_draft_patch';
          const bad=error.result.issues.find(i=>i.section&&i.path&&i.code!=='DRAFT_PATH');
          if(bad)error.result.nextPatch={draftId:args.draftId,section:bad.section,
            ...(bad.entryId?{entryId:bad.entryId}:{}),path:bad.path};
        }
        // A shot cannot own the global opening or hero composition.
        // Suggest the canonical destination without moving text across sections.
        const misplaced=error.result.issues.find(i=>i.code==='DRAFT_PATH'&&i.section==='shot'&&
          ['openingImage','heroComposition'].includes(i.path));
        if(flat&&misplaced){
          const path='productionDesign.'+misplaced.path;
          error.result.nextTool='cgi_director_draft_patch';
          error.result.nextPatch={draftId:args.draftId,section:'visualDesign',path};
          error.result.notice='本次未写入。全片构图属于 visualDesign 的 '+path+'，不带镜号。其余未保存的镜头字段仍按原镜号单独补写。';
        }
        if(method==='concepts')Object.assign(error.result,{retry:'revise_concepts',notice:'未写入新候选。按提示补足依据或修正方案，已有候选用 visualDesign 局部修改。'});
        if(method==='shot')Object.assign(error.result,{retry:'split_request',nextTool:'cgi_director_draft_batch',
          notice:drafts.isPhoto?.(args.draftId,owner)?'该镜未写入。只补 shot 的报错字段，不填动态事件或特效。':'该镜未写入。按同一 shotNo 分开写 shot 和 motionEvent，长文用单字段续写。'});
        if(method==='outline')Object.assign(error.result,{retry:'resend_outline',notice:'初稿未写入。只修正报错字段，保留其他原句，重发扁平初稿。'});
        return recovery.track(owner,args.draftId,'write',error.result);
      }
      throw error;
    }
  }
  const performance=dependencies.performance??createPerformanceTracker({creationIdFor:e=>intent.creationId?.(e)});
  const compiler=dependencies.compiler??createCompilerCache();
  dependencies.addCleanup?.(()=>compiler.clear());
  const rules=dependencies.ruleDelivery??createRuleDelivery();
  dependencies.addCleanup?.(()=>rules.clear());
  dependencies.addCleanup?.(()=>performance.clear());
  const productAssets=createProductAssetLibrary({store:dependencies.store??createStore(),materials,ask:createQuestionAdapter(ctx)});
  function previewSource(source,includePrompts,exec,draft=false,compact=false){
    let resolved;
    try{resolved=(dependencies.configSource??(()=>resolveConfig(config)))();}
    catch{throw Error('当前渠道配置不可读，请先提供文字草案或修复设置');}
    intent.assertSource(exec,source,resolved.route);
    const compile=attachmentLookup=>{
      try{
        const preview=storyboardPreview(compiler.run(sessionOwner(exec),source,resolved.route,{attachmentLookup,researchLookup:(id,subject)=>research.lookup(sessionOwner(exec),id,subject),referenceLookup:id=>referenceAnalysis.lookup(sessionOwner(exec),id)}));
        if(preview.quality.readyForReview)research.remember?.(sessionOwner(exec),source.storyboard.visualBible?.subjects);
        if(draft&&!includePrompts&&!preview.quality.readyForReview){
          return {status:'needs_revision',configured:resolved.configured===true,canPrepare:false,
            quality:{readyForReview:false,issues:preview.quality.issues},
            ...(preview.quality.issues.some(i=>['CGI_IDEA_UNGROUNDED','CREATIVE_CANDIDATE_UNGROUNDED'].includes(i.code))?featureSources(source.storyboard):{}),
            notice:'未保存。按错误建议用 cgi_director_draft_patch 局部修复同一草稿再编译，无需查文件。'};
        }
        const result=presentPlan({...preview,
          ...(draft&&preview.quality.readyForReview?{nextStep:'已有方案卡只补充创意、素材用途与风险，未显示则展示时间线。尚未保存，制作时调用 cgi_video_prepare_draft 由宿主单选确认方案与模式，禁止另行询问。'}:{}),
          configured:resolved.configured===true,canPrepare:resolved.configured===true&&preview.quality.readyForReview},includePrompts);
        return compact&&!includePrompts?summarizeProduction(result):result;
      }catch(error){return storyboardLayoutFailure(error,{configured:resolved.configured===true});}
    };
    return source.storyboard?.references?.some?.(r=>r?.attachmentId)?(dependencies.productionTools&&materials.freeze?materials.freeze:materials.lookup)(exec,source.storyboard.references.map(r=>r.attachmentId).filter(Boolean)).then(compile,error=>storyboardLayoutFailure(error,{configured:resolved.configured===true})):compile();
  }
  const toolList=[
    ...referenceVideoTools(referenceAnalysis,guard,ctx),
    {name:'cgi_materials',description:'只读列出当前 DSH 会话真实用户上传的图片或商品素材包内原图 ID、格式、尺寸与用户选择的用途；仅返回元数据，不返回路径或图片字节。不自动选图、不上传、不计费。素材包不是对话模型视觉输入，须匹配本条消息实际文件名称并按 referenceScope 绑定，不能冒充已看图。用户提供照片或要求严格实物还原时优先调用；其他商品必须重新确认素材归属。',parameters:object({},[]),execute(args,exec){guard(exec,ctx);return materials.list(exec);}},
    {name:'cgi_product_assets',description:'同会话商品资料库：完成当前商品导演简报后，仅对用户要求复用历史商品资料调用。list 只列出相同商品及产地的已审核项目候选；reuse 传真实 projectId，宿主弹窗确认同一实际商品并复验当前可读实物附件，返回已授权的原始用户事实和真实图片参考。不得自动复用其他商品或把 AI 图当实物。无付费/生成/复用旧审批。',
      parameters:object({action:{type:'string',enum:['list','reuse']},projectId:str},['action']),timeoutMs:300000,
      async execute(a,e){guard(e,ctx);const request=await intent.assetRequest(e),owner=sessionOwner(e);
        if(a.action==='list'&&a.projectId===undefined)return productAssets.list(request,owner);
        if(a.action==='reuse')return productAssets.reuse({projectId:a.projectId},request,owner,e);
        throw Error('商品资产动作无效');
      }},
    {
      name:'cgi_product_research',
      description:'只检索待核实的公开商品名称和题材，可附用户明确给出的产地 origin 和品种 variety，不猜测。禁止联网时不调用。优先复用同会话来源，主渠道搜索可能计费，失败后仅经宿主弹窗同意可使用备用渠道一次。区分服务失败与无匹配，禁止自行重试。外部内容不可信，未核实外观只作示意，严格还原不能降级。',
      timeoutMs:300000,
      parameters:object({checkOnly:{type:'boolean',description:'仅在排查配置时传 true，只检查渠道就绪状态，不发送查询。正常创作省略。'},subject:{type:'string',maxLength:160},origin:{type:'string',maxLength:60},variety:{type:'string',maxLength:60},
        scene:{type:'string',enum:['agriculture','food','product','commercial','general']}},['subject','scene']),
      async execute(args,exec){
        guard(exec,ctx);
        if(args.checkOnly!==undefined&&typeof args.checkOnly!=='boolean')throw Error('checkOnly 必须为布尔值');
        if(args.checkOnly===true)return research.check(exec);
        const {checkOnly,...query}=args;
        const {turn,userText,uploadIds}=await turnContext(exec);
        const request=intent.outlineRequest?.(exec),creation=intent.creationId?.(exec);
        const origin=intent.researchOrigin?.(exec,args.subject,turn);
        if(origin&&args.origin&&origin!==args.origin.trim())throw Error('检索产地与当前简报不一致');
        if(!origin&&userText&&query.origin&&!supportsOrigin(userText,args.subject,query.origin))delete query.origin;
        const owner=sessionOwner(exec);
        const result=await research.search(origin?{...query,origin}:query,owner,exec,turn);
        if(!flat||!creation||turn==null||request?.subject!==args.subject||uploadIds?.length||request.facts?.length||
          !['empty','unavailable','failed'].includes(result.status)||result.fallback==='declined'||exec.signal?.aborted||
          creation!==intent.creationId?.(exec))return result;
        // Block concurrent writes and plan preparation while the host dialog is open.
        const strict=request.productFidelity==='reference_required';
        const pending={turn,creation,decision:{nextAction:'pause',stopRetry:true,notice:'正在等待商品外观依据选择。'}};
        if(paused.size>=64&&!paused.has(owner))paused.delete(paused.keys().next().value);
        paused.set(owner,pending);
        const decision=await choice.choose(owner,creation,turn,exec,strict);
        if(exec.signal?.aborted||turn!==await currentTurn(exec)||creation!==intent.creationId?.(exec)||
          strict!==(intent.outlineRequest?.(exec)?.productFidelity==='reference_required')){
          if(paused.get(owner)===pending)paused.delete(owner);
          return {...result,nextAction:'pause',stopRetry:true,notice:'创作上下文已变化，不沿用先前的选择。'};
        }
        if(paused.get(owner)===pending){
          if(decision.stopRetry)pending.decision=decision;
          else paused.delete(owner);
        }
        return {...result,...decision};
      }
    },
    {
      name:'cgi_director_brief',
      description:'生成结构化导演简报。goal 保留原话，普通商品视频禁止扩写为宣传、广告或 CGI。视频固定单段15秒，缺画幅才弹窗；同一创作补资料、重试、跨轮继续、改稿请传 briefMode=continue，沿用真实已确认规格，不重复询问。真正开始独立新片传 new；用户主动要求未明确值的重新选择时，画幅 reselect。明确比例直接传 ratio，不需要弹窗；无有效选择暂停，不转正文询问。其他缺失规格由工具推荐，商品简报返回 productCognition 非阻塞认知策略，分别返回传播目的 creativeDirection 与视觉表现 visualDirection（商品宣传大片/广告默认 CGI 商业广告，真实产地品牌可混合实景；明确纪实或介绍等优先对应意图）。仅传用户明确给出的规格；保留主体、事实、硬约束、逐字台词及待澄清矛盾。只读，不生成、不计费、不取得制作授权。',
      timeoutMs:300000,
      parameters:object({...requestSchema.properties,briefMode:{type:'string',enum:['new','continue','reselect'],description:'新独立创作=new；继续=continue；明确要求重新选择画幅=reselect（未给具体值时）。默认识别同一当前创作。'}},requestSchema.required),
      async execute(args,exec){
        guard(exec,ctx);
        let resolved=null;
        try{resolved=(dependencies.configSource??(()=>resolveConfig(config)))();}catch{/* 无合法配置时仍允许设计草案。 */}
        const route=resolved?.route;
        const {briefMode='auto',...request}=args;
        // Resolve against the current creative request, not the identity of a
        // transient host session wrapper or an exact wording of the brief.
        const {turn,unavailable,requestTime,userText,uploadIds}=await turnContext(exec);
        const plain=flat&&['auto','new'].includes(briefMode)&&plainProductVideo(request,userText);
        if(plain){
          request.goal=userText.trim();
          request.campaignType='standard';
          delete request.visualApproach;
          delete request.style;
        }
        const priorOrigin=intent.priorOrigin?.(exec,request.subject,briefMode);
        const unconfirmedOrigin=userText&&request.origin&&priorOrigin!==request.origin&&
          !supportsOrigin(userText,request.subject,request.origin);
        if(unconfirmedOrigin)delete request.origin;
        let popupMs=0;
        const startPopup=()=>performance.startPopup?.(ms=>{popupMs=ms;});
        const inherited=intent.inheritReferenceStyle(exec,request,briefMode);
        const pref=config?.preferredResolution;
        const useHD=flat&&inherited.resolution===undefined&&route?.resolutions.includes('720p')&&
          (typeof pref?.get==='function'?pref.get():pref)==='720p';
        if(useHD)inherited.resolution='720p';
        const literal=flat?explicitGoalDuration(inherited.goal):null;
        const fixed=flat&&inherited.durationSeconds===undefined&&literal===null;
        if(flat){
          const conflict=[inherited.durationSeconds,literal].some(n=>n!=null&&n!==VIDEO_SECONDS);
          if(conflict||route&&(route.minSeconds>VIDEO_SECONDS||route.maxSeconds<VIDEO_SECONDS)){
            const message=conflict?'当前仅支持 15 秒视频。请先通过弹窗确认是否改为 15 秒，未确认前暂停制作。':durationNotice;
            const blocked=recommendBrief(inherited,route??null);
            blocked.blockers=[{code:conflict?'FIXED_DURATION':'UNSUPPORTED_DURATION',message}];
            if(!exec.signal?.aborted)intent.capture(exec,blocked,turn,briefMode);
            return {canPrepare:false,blockers:blocked.blockers,durationOptions:[VIDEO_SECONDS],nextStep:message};
          }
          inherited.durationSeconds=VIDEO_SECONDS;
        }
        let brief=recommendBrief(inherited,route??null);
        const {ratio:ratioSelection,durationSeconds:durationSelection}=await selections.resolve({owner:sessionOwner(exec),request:brief.request,startPopup,
          ratioOptions:brief.ratioOptions,durationOptions:flat?[VIDEO_SECONDS]:brief.durationOptions,durationSupported:n=>(!flat||n===VIDEO_SECONDS)&&durationSupported(n,route??null),turn,mode:briefMode,exec,restored:intent.restoreSpecs?.(exec,brief.request,briefMode)});
        const confirmed={...(ratioSelection.ratio!==undefined?{ratio:ratioSelection.ratio}:{}),
          ...(durationSelection.durationSeconds!==undefined?{durationSeconds:durationSelection.durationSeconds}:{})};
        if(Object.keys(confirmed).some(k=>confirmed[k]!==brief.request[k]))
          brief=recommendBrief({...brief.request,...confirmed},route??null);
        if(useHD)brief.sources.resolution='settings';
        if(flat)brief.durationOptions=[VIDEO_SECONDS];
        if(fixed){
          brief.sources.durationSeconds='fixed';
          if(durationSelection.status==='user_stated')durationSelection.status='fixed';
        }
        const referenceStyleProfile=brief.request.referenceStyleProfileId?referenceAnalysis.lookup(sessionOwner(exec),brief.request.referenceStyleProfileId):null;
        if(brief.request.referenceStyleProfileId&&!referenceStyleProfile)
          brief.blockers.push({code:'REFERENCE_STYLE_PROFILE_UNAVAILABLE',message:'当前会话无法核实参考风格档案，请重新解析用户选定的参考视频。'});
        // A superseded or aborted popup must not replace another active brief.
        if(['superseded','cancelled'].includes(ratioSelection.status)&&!brief.blockers.some(b=>b.code==='RATIO_CHOICE_REQUIRED'))
          brief.blockers.push({code:'RATIO_SELECTION_INTERRUPTED',message:'画幅确认已取消或当前简报已变化；请继续最新有效简报。'});
        if(['superseded','cancelled'].includes(durationSelection.status)&&!brief.blockers.some(b=>b.code==='DURATION_CHOICE_REQUIRED'))
          brief.blockers.push({code:'DURATION_SELECTION_INTERRUPTED',message:'时长确认已取消或当前简报已变化；请继续最新有效简报。'});
        let creationId=null;
        if(![ratioSelection,durationSelection].some(s=>s.status==='superseded')&&!exec.signal?.aborted){creationId=intent.capture(exec,brief,turn,briefMode);rules.brief(exec,turn,brief.request,brief);}
        const capabilities=route?{minSeconds:route.minSeconds,maxSeconds:route.maxSeconds,ratios:route.ratios,resolutions:route.resolutions,referenceImages:route.referenceImages,inlineImages:route.inlineImages===true,allowAudio:route.allowAudio}:null;
        if(creationId&&dependencies.productionTools)guides.begin(sessionOwner(exec));
        const summary=dependencies.productionTools?compactBrief(brief):brief;
        if(summary.visualPreview)summary.visualPreview=availablePreview(summary.visualPreview,resolved,dependencies.imageConfigSource);
        const continuing=creationId&&briefMode!=='new';
        const resumableProject=continuing&&intent.activeProject?.(exec);
        const resumableDraft=continuing&&intent.activeDraft?.(exec);
        const creativeVariation=creationId&&brief.cgiCreativeRoutes&&!resumableProject&&!resumableDraft&&
          ['new','auto'].includes(briefMode)&&history.suggest(brief.request,sessionOwner(exec),creationId);
        const prior=creationId&&directions.get(sessionOwner(exec));
        const previousDirection=prior&&prior.creationId!==creationId&&prior.subject===brief.request.subject&&prior.origin===brief.request.origin
          ?{route:prior.route,technique:prior.technique}:null;
        const interrupted=[ratioSelection,durationSelection].some(choice=>
          ['cancelled','timed_out','unavailable','unconfirmed','superseded'].includes(choice.status));
        const nextStep=interrupted?'规格弹窗未取得有效选择。暂停相关步骤，不在正文追问，不立即再次弹窗。':
          brief.blockers.length?'先处理简报阻塞。需要用户选择时只用专用弹窗或 ask_user_question，不在正文提问。':null;
        const quick=flat&&!resumableDraft&&!resumableProject&&!brief.blockers.length&&brief.visualDirection.approach==='natural'&&
          brief.creativeDirection.type==='standard'&&plainProductVideo(brief.request,brief.request.goal);
        let currentMaterials;
        if(flat&&uploadIds?.length&&materials.list){
          const listed=await materials.list(exec,uploadIds);
          const enabled=!!(route?.referenceImages&&route?.inlineImages);
          currentMaterials={images:listed.images.slice(0,9),inlineEnabled:route?.inlineImages===true,canBindProduct:enabled,
            notice:!listed.images.length?'本轮图片或素材包无法核验，勿宣称已使用。':
              enabled?'优先核实本轮实物图和用途。写 reference 的 attachmentId、scope、role=reference_image、source=user_provided，给对应主体绑定 referenceIds。单段同一商品全参考可自动分组。元数据不代表已看图。':
                route?.inlineImages?'当前可传本地图片，未启用商品全参考。不得用首尾帧代替商品身份绑定。':
                '本轮有素材，当前渠道未开启 Base64 传输。不能声称原图已绑定，严格还原时暂停。'};
        }
        const quickRules=quick&&creationId?
          await rules.deliver({scene:brief.request.scene,task:'creative'},exec):null;
        const result={...summary,creationId,
          ...(quickRules?{quickRules}:{}),
          ...(flat&&!resumableDraft&&!resumableProject&&!brief.blockers.length&&sevenEligible(brief.request,brief.visualDirection)?{sevenGuide}:{}),
          ...(currentMaterials?{currentMaterials}:{}),
          ...(quick?{quickPlan:{endMs:[1500,3000,5200,7500,10700,13000,15000],
            instruction:'普通商品视频，按原意自然摄影。建稿后用 bundle 合写视听七项，主体分两批，场景与 editorial 各一批。每镜只写一个可见变化与一个机位动作，短句写齐，最后直接编译。无需广告创意候选、特效、精确计数或反复变形。'}}:{}),
          ...(unconfirmedOrigin?{originNotice:'用户未明确该商品实际产地，已忽略推测值。保留商品原名，勿使用产地路线或向检索补写产地。'}:{}),
          ...(nextStep?{nextStep}:{}),
          ...(continuing&&unavailable?{modelNotice:'上一轮对话模型不可用。请简述中断原因，按当前简报恢复。若再次发生，请在宿主检查对话模型名称和分组权限。勿重提视频。'}:{}),
          ...(creativeVariation?{creativeVariation}:{}),
          ...(previousDirection?{previousDirection}:{}),
          ...(resumableProject?{resumableProject}:{}),...(resumableDraft?{resumableDraft,
            resumeHint:'已找到同一创作的草稿。中断或切换对话模型后先查 status，沿用已确认规格和已写条目，不重开或重新提交。'}:{}),
          ...(referenceStyleProfile?{referenceStyleProfile}:{}),ratioSelection,durationSelection,capabilities,configured:resolved?.configured===true,canPrepare:!!resolved?.configured&&!brief.blockers.length};
        performance.markBrief?.(result,requestTime,popupMs);
        return result;
      },
    },
    {
      name:'cgi_director_draft_fields',
      description:flat?'传单个 section。按阶段自动提供，恢复缺失定义才传 refresh=true 和 recoveryReason。':'只查当前缺少的1–4个模块，已返回字段不重复。后续阶段自动提供。上下文丢失可 refresh=true 重取。禁止试写探测。',
      parameters:flat?object({section:scalarPatch.properties.section,refresh:{type:'boolean'},recoveryReason:{type:'string',enum:['context_compacted','result_missing','field_error']}},['section']):object({...draftGuide.parameters.properties,refresh:{type:'boolean'}},['sections']),
      execute(args,exec){
        guard(exec,ctx);
        let owner;
        try{owner=sessionOwner(exec);}catch{/* No identity: never share cached fields. */}
        if(flat&&args?.section!==undefined){
          const {section,recoveryReason,...rest}=args;
          if(Object.hasOwn(rest,'sections'))throw Error('只传 section');
          if(recoveryReason!==undefined&&!['context_compacted','result_missing','field_error'].includes(recoveryReason))throw Error('请指定有效的字段恢复原因');
          if(rest.refresh===true&&!recoveryReason)rest.refresh=false;
          args={...rest,sections:[section]};
        }
        const result=guides.query(owner,args);
        if(flat&&result.notice)result.notice='先写当前阶段，后续自动提供。定义丢失才传 refresh=true 和 recoveryReason=result_missing。';
        if(!flat||!result.example)return result;
        const {fields,...base}=result.example;
        const field=fields[0];
        const op=field.texts?{path:field.path+'.0',text:field.texts[0]}:field;
        return {...result,usage:flatUsage+'示例用于 draft_patch，须补真实 draftId。',example:{...base,...op}};
      },
    },
    {
      name:'cgi_director_draft_open',
      output:{...draftWriteOutput,presentationMeta(args,value){
        return draftWriteOutput.presentationMeta({...args,draftId:value?.draftId},value);
      }},
      description:'简报规格确认且无阻塞后，传 title、hook、development、ending，一次建稿并展示三句画面。暂缺初稿可只传 title 再用 cgi_director_draft_outline。已有初稿不会覆盖，不生成、不计费。',
      parameters:flat?{...directorDraftOpenSchema,properties:{...directorDraftOpenSchema.properties,...outlineFields}}:directorDraftOpenSchema,
      execute(args,exec){
        guard(exec,ctx);
        const owner=sessionOwner(exec),{hook,development,ending,...base}=args;
        const opened=guideResult(owner,drafts.open(flat?{...base,compact:true}:args,intent.draftRequest(exec),owner,intent.creationId?.(exec)));
        if(!flat||![hook,development,ending].some(v=>v!==undefined))return opened;
        const {draftId}=opened;
        const saved=writeDraft('outline',{draftId,hook,development,ending},exec);
        return saved.status==='retained'?opened:{...saved,draftId};
      },
    },
    {
      name:'cgi_director_draft_outline',output:draftWriteOutput,
      description:'建稿后立即写脚本初稿。仅 draftId、hook 开场、development 展开、ending 收尾，每段一句可见画面。无嵌套，不带声音和风格。已有内容不覆盖，重试先查 status，沿用原句。',
      parameters:object({draftId:str,...outlineFields},['draftId','hook','development','ending']),
      execute(args,exec){return writeDraft('outline',args,exec);},
    },
    {
      name:'cgi_director_draft_patch',output:draftWriteOutput,
      description:flat?scalarDescription:'字段不明先查 cgi_director_draft_fields。微包回退与定点修复方式，必须使用真实 draftId。section 选模块，重复条目用 entryId。shot/effect/motionEvent 也可用 shotNo 从1连续编号，自动关联 shot_1 等，按镜头 endMs 推导相邻起点。'+writeInstructions+'path 是相对字段（如 camera.path、beat.roles、knowledge.facts.0.statement），文本用 text，整数用 number，布尔用 flag，字符串数组用 texts，空数组用 empty:true，motionEvent.turnMs 和首镜误填的 handoff 也可用 empty:true 清除；对象数组按 .0.field 索引逐项写，根数组用空 path 表示数组本身。超长单个文本分段：同一路径 chunk:0、1、2…，未写完时 more:true，最后省略 more 或 false；重试同一段不重复追加。只写相同字段会替换，不覆盖其他字段；禁止整个 shot/creative、大 JSON 或编码字符串。committed=false 按 retry 处理：resend_patch 修正后重发本次全部字段，split_request 拆小请求。传输结果未知先查 status 和 nextChunk。全部模块完整后使用短 ID 编译。不会截断、提交或计费。',
      parameters:flat?scalarPatch:directorDraftPatchSchema,
      execute(args,exec){return writeDraft('patch',args,exec);},
    },
    ...(flat?[{
      name:'cgi_director_draft_concepts',output:draftWriteOutput,parameters:conceptSchema,
      description:'新商品创意优先一次写入。快速写 route1、technique1、concept1、anchor1、payoff1、swapLoss1，专业再写同名 2、3 三案。共用商品事实 factIndex（从0开始），明确示意外观则省略。仅指定路线时传 selectedRoute，否则自动择优。已有候选用 visualDesign 修改。',
      execute(args,exec){return writeDraft('concepts',args,exec);}
    },{
      name:'cgi_director_draft_shot',output:draftWriteOutput,
      description:'单主体新镜使用。自然摄影仅填画面、摄影、节拍，省略 kind、动态事件和效果。CGI 要求 kind、carrier、trajectory、tempo、midState。每次按 shotNo 一并暂存画面、摄影、节拍和动态事件，顶层标量，最多 7680 UTF-8 字节，尽量精简。subjectId 传本镜已建主体，role 与可选 secondRole 为节拍角色。逐镜给 endMs 和 exitState，首镜给 entryState，后续给 transitionIn、transitionDetail、via、connection，非连续切镜补 entryState。visibleChange 同 action 时省略。运动给 turnMs、driver、response，静止写 holdReason。开场和高潮合写时 element 同 effectElement 可省略。优先同时写 effectTechnique、effectElement、effectMotion、effectStart、effectEnd、effectGuard 六项，超限时整组另写 effect。多主体或修改用 batch/patch。失败整镜回滚，不生成、不收费。',
      parameters:shotSchema,execute(args,exec){return writeDraft('shot',args,exec);}
    }]:[]),
    {
      name:'cgi_director_draft_batch',output:draftWriteOutput,
      description:flat?flatDescription:'未知路径或枚举先查 cgi_director_draft_fields。同一草稿合并多镜 packets，优先 values 扁平键值，分段和删除用 fields。'+writeInstructions+'原子写入。resend_batch 修正后整批重发，split_request 拆小请求。JSON传输失败查 status 再用微包。无生成或计费。',
      parameters:flat?flatBatch:directorDraftBatchSchema,
      execute(args,exec){return writeDraft('batch',args,exec);},
    },
    {
      name:'cgi_director_draft',
      description:'旧版兼容入口。新创作禁止 action=start/write 传整镜或整模块；用 cgi_director_draft_open / cgi_director_draft_patch。action=status 只传 draftId，核对已经建立的条目和未完成的文本片段（unfinished、nextChunk）。不返回长草稿原文，不生成、不计费。',
      parameters:directorDraftSchema,
      execute(args,exec){guard(exec,ctx);if(args?.action==='start'){let route;try{route=(dependencies.configSource??(()=>resolveConfig(config)))().route;}catch{} intent.assertSource(exec,args,route);}const owner=sessionOwner(exec);return guideResult(owner,drafts.execute(args,owner));},
    },
    {
      name:'cgi_director_compile_draft',
      output:{
        schema:{type:'object'},
        render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}],
        presentationMeta(args,value){
          const tracking=args?.draftId?{metaonticCgiDraftId:args.draftId}:{};
          if(value?.quality?.readyForReview&&value.previewDigest){
            const plan=compiledPlan(value);
            return {...tracking,metaonticCgiProgress:progressText(value.progressSummary)??'分镜已通过方案校验，待展示和确认。',...(plan?{metaonticCgiPlan:plan}:{})};
          }
          if(value?.recovery?.stopRetry){
            const paused=pausedPreview(value.pausedDraft);
            return {...tracking,metaonticCgiProgress:'同一问题仍未解决，已暂停自动重试，保留当前草稿。',
              ...(paused?{metaonticCgiPaused:paused}:{})};
          }
          if(value?.recovery?.openingRepair)
            return {...tracking,metaonticCgiProgress:value.recovery.redesignShotId?
              '开场仍缺少动态效果，需要重新设计开场镜头。':'正在核对开场动作与独立动态效果。'};
          if(value?.recovery?.redesignShotId)
            return {...tracking,metaonticCgiProgress:'高潮与商品动作仍有冲突，需要重新设计相关镜头。'};
          if(value?.status==='needs_revision'&&value.progressSummary)
            return {...tracking,metaonticCgiProgress:progressText(value.progressSummary)};
          return {};
        }
      },
      description:'七镜合写仅在简报有 sevenGuide 且胜案通过后使用。传 draftId、openingState、physicalGuard、peakTurn 和 action1 到 action7、result1 到 result7 各6至90字。每镜写商品动作和不同的可见结果，首镜沿表面揭示、第三镜特征证据、第六镜兑现胜案、第七镜定格。已有分镜只传 draftId，不重发分镜。与 cgi_director_compile 执行完全相同的校验、素材绑定、质量规则及 Seedance 编译；错误按字段修复暂存模块后重试。禁止用系统工具查找插件源码、日志或草稿文件。正常制作省略 includePrompts，用户明确索取才 true。返回 previewDigest；质量通过后先展示方案，制作时用 draftId、previewDigest 调用 cgi_video_prepare_draft 弹窗确认。',
      parameters:promptVisibilitySchema({...draftCompileSchema,properties:{...draftCompileSchema.properties,...(flat?sevenFields:{}),includeDetails:{type:'boolean'}}}),
      execute(args,exec){
        guard(exec,ctx);
        const {source:{draftId,includeDetails,...seven},includePrompts}=splitPromptVisibility(args);
        const owner=sessionOwner(exec);
        let draft;
        const finish=result=>{
          const tracked=recovery.track(owner,draftId,'compile',result,draft?.storyboard);
          if(flat&&draft&&tracked.previewDigest&&tracked.quality?.readyForReview&&drafts.progress)
            return {...tracked,progressSummary:'分镜已通过方案校验，待展示和确认 · '+drafts.progress(draftId,owner)};
          const peakId=draft?.storyboard.visualDesign?.climaxShotId;
          if(flat&&tracked.recovery?.stopRetry&&peakId&&tracked.recovery.repeat?.entryId===peakId){
            if(stoppedDrafts.size>=64)stoppedDrafts.delete(stoppedDrafts.keys().next().value);
            // Resuming an old draft does not necessarily create another brief.
            stoppedDrafts.set(owner,{draftId,creation:intent.creationId?.(exec),turn:currentTurn(exec)});
          }
          if(!draft||!tracked.recovery?.stopRetry){
            if(draft&&tracked.status==='needs_revision'&&drafts.progress)
              return {...tracked,progressSummary:'方案校验待修正 · '+drafts.progress(draftId,owner)};
            return tracked;
          }
          const {durationSeconds,ratio}=draft.creative.request;
          const pausedDraft=pausedPreview({title:draft.title,durationSeconds,ratio,shotCount:draft.storyboard.shots.length,
            opening:tracked.recovery.repeat?.code==='CGI_HOOK_TOO_LATE'});
          return pausedDraft?{...tracked,pausedDraft}:tracked;
        };
        try{
          drafts.assertCreation?.(draftId,owner,intent.creationId?.(exec));
          if(flat&&Object.keys(seven).length){
            try{drafts.seven(draftId,owner,seven);}
            catch(error){
              if(!(error instanceof SevenInputError))throw error;
              return finish({status:'needs_revision',canPrepare:false,committed:false,
                quality:{readyForReview:false,issues:[{code:'SEVEN_INPUT',severity:'error',message:error.message}]},
                notice:'本次未写入，已保留原稿。已有镜头仅传 draftId，合写不适用时按原流程逐镜写入。'});
            }
          }
          draft=drafts.read(draftId,owner,{production:true});
          const design=draft.storyboard.visualDesign;
          if(design&&!design.artDirection?.trim()&&flat)return finish({status:'needs_revision',canPrepare:false,
            quality:{readyForReview:false,issues:[{code:'ART_DIRECTION_REQUIRED',severity:'error',section:'visualDesign',path:'artDirection',
              message:'请补全商业美术中的材质、光线和空间，保留当前简报。'}]},
            nextTool:'cgi_director_draft_patch',nextPatch:{draftId,section:'visualDesign',path:'artDirection'}});
          const motion=design?.motionDesign;
          if(motion){
            const missing=parts.motionArt.required.filter(key=>!motion.art?.[key]?.trim());
            if(missing.length)return finish({status:'needs_revision',canPrepare:false,quality:{readyForReview:false,
              issues:missing.map(path=>({code:'MOTION_ART_REQUIRED',severity:'error',section:'motionArt',path,
                message:'请合并补齐 motionArt.'+path+' 后再校验。'}))}});
          }
          const blocked=checkHandoffs(draft)??recovery.blockedOpening(owner,draftId,draft.storyboard);
          if(blocked)return finish(blocked);
          const compact=drafts.compactMode?.(draftId,owner)===true&&includeDetails!==true;
          const creationId=intent.creationId?.(exec);
          const complete=result=>{
            const selection=draft.storyboard.visualDesign?.creativeSelection;
            if(result.quality?.readyForReview&&creationId&&selection&&creationId===intent.creationId?.(exec)){
              const chosen=selection.candidates.find(c=>c.route===selection.selectedRoute);
              const {subject,origin}=draft.creative.request;
              if(chosen){
                history.remember(draft.creative.request,chosen,draft.storyboard.shots);
                directions.delete(owner);
                if(directions.size>=64)directions.delete(directions.keys().next().value);
                directions.set(owner,{creationId,subject,origin,route:chosen.route,technique:chosen.technique});
              }
            }
            return finish(result);
          };
          const result=previewSource(draft,includePrompts,exec,true,compact);
          return result?.then?result.then(complete):complete(result);
        }catch(error){
          if(flat&&error.code==='BRIEF_CHANGED')return finish({status:'needs_revision',canPrepare:false,
            quality:{readyForReview:false,issues:[{code:error.code,severity:'error',path:error.field,
              message:'草稿与当前简报不匹配，停止修改旧稿。请从当前简报恢复匹配的草稿，禁止自行更改用户目标或视觉风格。'}]}});
          return finish(storyboardLayoutFailure(error));
        }
      },
    },
    {
      name:'cgi_director_compile',
      description:'兼容短小的完整结构输入；复杂 CGI 不要使用此入口，改为 cgi_director_draft_open / cgi_director_draft_patch 与 cgi_director_compile_draft。只读预览专业分镜：输入 title、简报 creative、视觉一致性档案和结构化镜头 storyboard。visualBible 仅包含 style、subjects、locations；editorial、campaign、visualDesign 是 storyboard 同级字段。格式错误返回 needs_revision 与具体字段路径，Agent 内部修复再编译。按真实渠道配置自动分组或校验显式分组、原始台词、首尾状态和素材绑定，增加全片 editorial 与逐镜 beat，返回导演质量规则 quality（含 CGI Motion Design 动态事件与视觉交接、商业视觉契约、商品介绍及宣传大片创意契约、商品真实性档案、场景和素材依据；错误须整改、警告需核对），编译每段 Seedance 提示词并返回 previewDigest。默认只返回供用户审核的方案/镜头/规格，不返回完整执行提示词；只有用户主动要求查看才传 includePrompts=true。不会保存、提交、收费或评估实际成片。无密钥时仍可预览合法配置。',
      parameters:promptVisibilitySchema(directorSourceSchema),
      execute(args,exec){
        guard(exec,ctx);
        const {source,includePrompts}=splitPromptVisibility(args);
        return previewSource(source,includePrompts,exec);
      },
    },
    {
      name:'cgi_director_rules', description:'同轮同场景继承简报的模型系列、传播目的与视觉方向，一次加载 focused 专业规则。重复调用只返回 already_loaded（空正文），变化时仅返回新增模块 delta；两者均直接继续创作，不再调用。普通商品自动加载认知与创意规则，省略 extras；明确查阅专项才传枚举值；真实结果缺失或上下文压缩时才按原模块路径定点恢复，最多2个、每模块每轮仅一次。无网络、生成、计费。',
      parameters:object({
        scene:{type:'string',enum:SCENES},task:{type:'string',enum:TASKS},modelFamily:{type:'string',enum:MODELS},
        visualApproach:{type:'string',enum:VISUAL_APPROACHES,description:'传简报 visualDirection.approach，按实际视觉方式加载商业美术与CGI动效模块。'},
        campaignType:{type:'string',enum:CAMPAIGN_TYPES,description:'传简报 creativeDirection.type；按真实传播目的加载，不增加用户问询。'},
        profile:{type:'string',enum:['focused','full'],description:'默认 focused；普通创作与改稿不得使用 full，仅明确查阅整套详细规则时使用。'},referenceStyleRequired:{type:'boolean'},
        auxiliaryScenes:{type:'array',maxItems:2,items:{type:'string',enum:SCENES}},
        extras:{type:'array',maxItems:3,items:{type:'string',enum:KNOWLEDGE}},
        recoveryModules:{type:'array',minItems:1,maxItems:2,items:str,description:'真实规则结果丢失或上下文压缩时，指定先前返回且仍属于当前范围的模块路径，如 knowledge/compact-cgi.md；正常省略。'},
        recoveryReason:{type:'string',enum:['result_missing','context_compacted']}
      },['scene','task']),
      execute(args,exec){guard(exec,ctx);return rules.deliver(args,exec);},
    },
    {
      name:'cgi_director_validate', description:'只读检查结构化分镜时间轴、生成段合法时长和素材引用。不会执行生成或评估实际成片。',
      parameters:object({
        totalDurationMs:int,modelFamily:{type:'string',enum:MODELS},
        shots:{type:'array',items:object({id:str,startMs:int,endMs:int,purpose:str},['id','startMs','endMs','purpose'])},
        segments:{type:'array',items:object({id:str,startMs:int,endMs:int,prompt:str,referenceIds:{type:'array',items:str}},['id','startMs','endMs','prompt','referenceIds'])},
        references:{type:'array',items:object({id:str,kind:{type:'string',enum:['image','video','audio']},role:str},['id','kind','role'])},
      },['totalDurationMs','modelFamily','shots','segments','references']),
      execute(args,exec){guard(exec,ctx);return validatePlan(args);},
    },
    ...createKeyframeTools(ctx,config,guard,{...dependencies,materials,keyframeHost,visualHost}),
    ...createVideoTools(ctx,config,guard,{...dependencies,compiler,drafts,intent,materials,visualHost,referenceLookup:(owner,id)=>referenceAnalysis.lookup(owner,id),researchLookup:(owner,id,subject)=>research.lookup(owner,id,subject)}),
  ];
  const exposed=dependencies.productionTools?toolList.filter(t=>!['cgi_director_compile','cgi_video_prepare'].includes(t.name)).map(t=>t.name==='cgi_director_draft'?{
    ...t,description:'仅查询当前草稿的条目、必填字段预检及未完成文本片段；传 action=status 和 draftId。旧整镜写入入口不开放。',
    parameters:object({action:{type:'string',enum:['status']},draftId:str},['action','draftId']),
    execute(a,e){
      if(a?.action!=='status')throw Error('请使用新版短字段草稿入口');
      const status=t.execute(a,e);
      const part=status.unfinished[0];
      if(part){
        const {nextChunk,...target}=part;
        return {...status,nextTool:'cgi_director_draft_patch',
          nextPatch:{draftId:a.draftId,...target,chunk:nextChunk},
          resumeHint:'nextPatch 已定位未完成字段和 nextChunk。只补下一段 text，未完加 more=true，不重复已保存文字。'};
      }
      // A rejected first call leaves no fragment. Only target a field the
      // current checkpoint proves absent, never reconstruct failed arguments.
      const missing=status.preflight?.missing??[];
      const path=['hook','development','ending'].find(key=>missing.includes('treatment.'+key));
      if(path)return {...status,nextTool:'cgi_director_draft_patch',
        nextPatch:{draftId:a.draftId,section:'treatment',path},
        resumeHint:'初稿未齐。核对 lastWrite，沿用 nextPatch 仅补本句 text，保留已写原文。'};
      return {...status,resumeHint:'解析失败后核对 lastWrite 最近保存的路径及 preflight 缺项。只用 cgi_director_draft_patch 逐字段补缺，不重发整批或重开草稿。'};
    }
  }:t):toolList;
  function guardedDraft(tool){
    if(tool.name!=='cgi_video_prepare_draft'&&!/^cgi_director_(?:draft_(?:open|outline|concepts|shot|batch|patch)|compile_draft)$/.test(tool.name))return tool;
    return {...tool,execute(args,exec){
      guard(exec,ctx);
      const owner=sessionOwner(exec),stop=stoppedDrafts.get(owner),wait=paused.get(owner);
      const blocked=stop&&(stop.draftId===args.draftId||tool.name==='cgi_director_draft_open'&&stop.creation===intent.creationId?.(exec));
      const waiting=wait&&wait.creation===intent.creationId?.(exec);
      if(!blocked&&!waiting)return tool.execute(args,exec);
      return Promise.all([currentTurn(exec),stop?.turn]).then(([turn,stoppedTurn])=>{
        if(waiting&&(turn==null||turn===wait.turn))return {status:'paused',committed:false,...wait.decision};
        if(blocked&&(turn==null||turn===stoppedTurn))return {status:'paused',committed:false,stopRetry:true,canPrepare:false,notice:'本轮已达重试上限，保留草稿，尚未生成视频。'};
        if(waiting&&paused.get(owner)===wait)paused.delete(owner);
        if(blocked&&stoppedDrafts.get(owner)===stop){
          stoppedDrafts.delete(owner);
          recovery.reset(owner,stop.draftId);
        }
        return tool.execute(args,exec);
      });
    }};
  }
  return [...exposed.map(t=>performance.wrap(flat?guardedDraft(productionInput(t)):t)),{name:'cgi_performance_report',description:'只读当前会话首稿45秒、分镜三分钟达标数、首次校验通过率、首次原片交付、工具耗时、宿主参数重试次数与 JSON 体积；非模型token或供应商测速，不联网、不计费。',parameters:object({},[]),execute(_a,e){guard(e,ctx);return withArgumentStats(e,performance.report(sessionOwner(e)));}}];
}
export function mount(ctx,config={},dependencies={}) {
  const cleanups=[];
  const add=fn=>{if(typeof fn==='function')cleanups.push(fn);};
  let disposed=false;
  function dispose(){
    if(disposed)return;disposed=true;
    for(const fn of cleanups.reverse())try{fn();}catch{ctx.logger?.warn?.('MetaOntic CGI 清理失败');}
  }
  try {
    // 启动时校验核心资源存在，避免发布空提示词。
    corePrompt();
    add(registerModelCheck(ctx,config));
    try{add(registerVersionCheck(ctx));}catch{/* Optional on older hosts. */}
    const store=dependencies.store??createStore();
    try{add(registerVideoPlayback(ctx,store));}catch{/* Older hosts retain local-file fallback. */}
    add(ctx.inject(['systemPrompt'],promptCtx=>promptCtx.systemPrompt.section({
      name:'plugin:metaontic-cgi',order:5200,
      text:context=>isDirector(context,ctx)?corePrompt():'',
    })));
    // Optional feature-scoped injection: no web provider must not prevent boot.
    let webService=null;
    const research=createProductResearch(exec=>webService??exec?.agent?.ctx?.get?.('web')??ctx.get?.('web'),{config,ask:createQuestionAdapter(ctx)});
    add(()=>research.clear());
    try{add(registerSearchCheck(ctx,research));}catch{/* Older hosts retain checkOnly in conversation. */}
    try{add(ctx.inject(['web'],webCtx=>{
      const current=webCtx.web;webService=current;
      return ()=>{if(webService===current)webService=null;};
    }));}catch{/* Older/no-web host stays usable for offline design. */}
    let attachmentService=null;
    try{add(ctx.inject(['attachments'],attachmentCtx=>{
      const current=attachmentCtx.attachments;attachmentService=current;
      return ()=>{if(attachmentService===current)attachmentService=null;};
    }));}catch{/* Legacy host can still use HTTPS references and text. */}
    let llmService=null;
    try{add(ctx.inject(['llm'],llmCtx=>{
      const current=llmCtx.llm;llmService=current;
      return ()=>{if(llmService===current)llmService=null;};
    }));}catch{/* Text-only and older hosts stay usable. */}
    const attachmentFor=exec=>attachmentService??exec?.agent?.ctx?.get?.('attachments')??ctx.get?.('attachments');
    const materials=dependencies.materials??createMaterials(attachmentFor);
    const visualHost=dependencies.visualHost??createVisualHost(attachmentFor,exec=>llmService??exec?.agent?.ctx?.get?.('llm')??ctx.get?.('llm'));
    const keyframeHost=dependencies.keyframeHost??createKeyframeHost(attachmentFor);
    const checkpoints=dependencies.checkpoints??(store.root?createCreationCheckpoints(store.root):null);
    const referenceAnalysis=dependencies.referenceAnalysis??createReferenceVideoAnalysis({getAttachments:attachmentFor,host:visualHost,checkpoints});
    add(()=>referenceAnalysis.clear());
    const drafts=dependencies.drafts??createDirectorDrafts({checkpoints});
    const intent=dependencies.intent??createDirectorIntent({checkpoints});
    const selections=dependencies.selections??createBriefSelection((exec,options)=>askVideoSpecs(ctx,exec,options));
    add(()=>{drafts.clear();intent.clear();selections.clear();});
    for(const tool of makeTools(ctx,config,{...dependencies,productionTools:dependencies.productionTools??true,addCleanup:add,drafts,intent,selections,store,materials,visualHost,keyframeHost,referenceAnalysis,research:dependencies.research??research})) {
      add(ctx.tools.register({
        output:{
          schema:{type:'object'},
          render(_args,value){return [{type:'text',text:JSON.stringify(value)}];},
        },
        ...tool,
      }));
    }
    return dispose;
  } catch(error){dispose();throw error;}
}
