import {assertVideoDuration} from './planning.js';
import {probeDelivery} from './frame-sampler.js';
import {findCompiler} from '../director/compiler-versions.js';
import {setTimeout as sleep} from 'node:timers/promises';
import {hash,assertConfig,publicConfig,digest} from '../../providers/seedance/config.js';
import {createSeedanceClient} from '../../providers/seedance/client.js';
import {buildBody,normalizeSpec,productionDigest,publicReferenceLocator} from './spec.js';
import {readBoundKeyframeImages,effectiveKeyframePrompt} from '../keyframe/binding.js';
import {downloadVideo} from './download.js';
import {reviewQuestion,costQuestion,reconcileQuestion,hasProductionReview,requiresIllustrationApproval} from './confirmation.js';
import {compileDirectorSource,publicStoryboard,storyboardPreview,reviseShotsSource} from '../director/storyboard.js';
import {createKeyframePreview} from '../director/keyframe-preview.js';
import {mapResultFeedback} from '../director/result-feedback.js';
import {compilerPair} from '../director/cgi-review-loop.js';
import {deliveryMetadata} from '../../shared/video-delivery.js';
import {pendingQuery,retryableQuery,deliveryState} from './task-state.js';
import {inspectTechnicalResult} from './technical-review.js';
const active=new Set(['queued','running']);
const terminal=new Set(['succeeded','failed','cancelled','expired']);
const now=()=>new Date().toISOString();
function safeError(e){return {code:typeof e?.code==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(e.code)?e.code:'OPERATION_FAILED',...(Number.isInteger(e?.status)?{httpStatus:e.status}:{})};}
function projectStatus(p){
  const values=Object.values(p.jobs);
  if(values.every(j=>j.state==='succeeded'&&j.videoUrl))return 'segments_succeeded';
  if(values.some(j=>j.state==='submitting'||j.state==='submission_unknown'))return 'submission_unknown';
  if(values.some(j=>active.has(j.state)))return 'generating';
  if(values.some(j=>j.state==='succeeded'&&!j.videoUrl))return 'awaiting_artifact';
  if(values.some(j=>terminal.has(j.state)))return 'partial';
  return hasProductionReview(p)?'reviewed':'draft';
}
export function viewProject(p,{includePlan=false}={}){
  return {projectId:p.id,...(p.productionMode?{productionMode:p.productionMode}:{}),...(p.creationId?{creationId:p.creationId}:{}),title:p.spec.title,subject:p.spec.creative?.request?.subject??null,status:projectStatus(p),model:p.route.model,modelFamily:p.route.family,
    totalDurationMs:p.spec.plan.totalDurationMs,ratio:p.spec.ratio,resolution:p.spec.resolution,generateAudio:p.spec.generateAudio,
    reviewDigest:hasProductionReview(p)?p.review.digest:null,...(p.spec.keyframeBinding?{keyframeBinding:p.spec.keyframeBinding}:{}),updatedAt:p.updatedAt,...(p.take?{take:p.take}:{}),
    segments:p.spec.plan.segments.map(s=>{
      const j=p.jobs[s.id];
      return {segmentId:s.id,startMs:s.startMs,endMs:s.endMs,state:j.state==='submitting'?'submission_unknown':j.state,
        taskId:j.taskId??null,deliveryState:deliveryState(j),resultAvailable:!!j.videoUrl,localPath:j.localPath??null,bytes:j.bytes??null,
        error:j.error??null,queryError:j.queryError??null,...(j.technicalReview?{technicalReview:j.technicalReview}:{}),...(j.visualReview?{visualReviewRecorded:{status:j.visualReview.status,frameCount:j.visualReview.frameCount,issueCount:j.visualReview.issues?.length??0,evidenceId:j.visualReview.evidenceId,notice:'已记录抽样视觉审查；使用 cgi_video_visual_evidence action=read 验证当前文件并查看'}}:{}),...(includePlan?{prompt:effectiveKeyframePrompt(p.spec,s,p.route),referenceIds:s.referenceIds}:{})};
    }),
    ...(includePlan?{shots:p.spec.plan.shots,references:p.spec.plan.references.map(r=>({id:r.id,kind:r.kind,role:r.role,...publicReferenceLocator(r)})),digest:p.digest,...(p.spec.creative?{creative:p.spec.creative}:{}),...(p.spec.storyboard?{storyboard:publicStoryboard(p.spec.storyboard),compilerVersion:p.spec.compilerVersion}:{}),...(p.spec.quality?{quality:p.spec.quality}:{})}:{}),
    costEstimate:null,costNotice:'暂不能可靠估价，按真实渠道实际用量计费；每段单独取得制作授权。',
    // Succeeded segments are not equivalent to a merged long video.
    deliveryNotice:p.spec.plan.segments.length>1?'独立片段生成；尚未自动合成或续拍。':'单段成功后可下载本地 MP4。'};
}
export function createVideoService({store,configSource,clientFactory=createSeedanceClient,ask=async()=>({approved:false}),download=downloadVideo,pause=sleep,researchLookup=()=>null,referenceLookup=()=>null,materials=null,compiler=null,freezeMaterials=false,enforceDuration=false}){
  function checkDuration(spec,route){
    if(enforceDuration)assertVideoDuration(spec.plan.totalDurationMs/1000,route,spec.plan.segments.length);
  }
  async function get(id,owner){const p=await store.read(id,owner);if(!p)throw Error('当前会话找不到该项目，请核对项目 ID');return p;}
  async function save(p){p.updatedAt=now();await store.write(p);}
  async function assertUniqueTask(p,segmentId,taskId){
    if(store.taskConflict?await store.taskConflict(p.owner,p.id,segmentId,taskId):(await store.list(p.owner)).some(other=>Object.entries(other.jobs).some(([id,j])=>j.taskId===taskId&&(other.id!==p.id||id!==segmentId))))
      throw Object.assign(Error('渠道任务ID已绑定当前会话其他项目或生成段，拒绝串片关联'),{code:'TASK_ID_ALREADY_BOUND'});
  }
  function requireSegment(p,id){const job=p.jobs[id];if(!Object.hasOwn(p.jobs,id)||!job)throw Error('生成段不存在');return job;}
  const getConfig=()=>configSource();
  function verifyProject(p){
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能继续旧项目');
    const config=getConfig();assertConfig(config,p);return config;
  }
  const lookupFor=(owner,frozen=[],attachmentLookup=()=>null,frozenProfile=null)=>({attachmentLookup,referenceLookup:id=>frozenProfile?.profileId===id?frozenProfile:referenceLookup(owner,id),researchLookup:(id,subject)=>frozen.find(r=>r.receiptId===id&&r.subject===subject)??researchLookup(owner,id,subject)});
  const materialLookup=async(references,exec)=>Array.isArray(references)&&references.some(r=>r?.attachmentId)?await (freezeMaterials&&materials?.freeze?materials.freeze:materials?.lookup)?.(exec,references.map(r=>r?.attachmentId).filter(Boolean)):undefined;
  async function prepare(input,owner,frozen=[],exec,frozenProfile=null,creationId=null,confirmPlan=null){
    const cfg=getConfig();assertConfig(cfg);
    let spec,fingerprint;
    if(input&&Object.hasOwn(input,'storyboard')){
      // Recompile from exactly the source previewed by the director. The
      // caller cannot inject a segment prompt, approval or changed parameters.
      if(typeof input.previewDigest!=='string'||!/^[a-f0-9]{64}$/.test(input.previewDigest))throw Error('需先预览编译专业分镜并传入 previewDigest');
      const {previewDigest,...source}=input;
      const options=lookupFor(owner,frozen,await materialLookup(source.storyboard.references,exec),frozenProfile);
      const compiled=compiler?compiler.run(owner,source,cfg.route,options):compileDirectorSource(source,cfg.route,options);
      if(compiled.digest!==previewDigest)throw Error('分镜、规格、参考或渠道已变化，请重新编译预览后审核');
      if(!compiled.spec.quality.readyForReview)throw Error('导演创意质量规则未通过，请按预览 quality.issues 整改并重新编译：'+compiled.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code).join('、'));
      spec=compiled.spec;fingerprint=compiled.digest;
    }else{
      // Internal compatibility for P0–P2 spec fixtures and saved projects.
      // The public DSH prepare tool only accepts the new storyboard contract.
      spec=normalizeSpec(input,cfg.route,{attachmentLookup:await materialLookup(input.plan?.references,exec)});fingerprint=productionDigest(spec,cfg.route);
    }
    checkDuration(spec,cfg.route);
    // Same exact plan in same session always maps to one project. No silent duplicate takes.
    const id=hash(owner+':'+fingerprint);
    return store.lock(id,async()=>{
      const existing=await store.read(id,owner);
      if(existing){
        assertConfig(cfg,existing);
        if(!confirmPlan||existing.productionMode||hasProductionReview(existing))return viewProject(existing,{includePlan:true});
      }
      const choice=confirmPlan?await confirmPlan(spec,cfg):null;
      if(confirmPlan&&!choice?.productionMode)return choice;
      if(confirmPlan){
        if(exec?.signal?.aborted)throw Error('确认已取消，未保存');
        assertConfig(getConfig(),{route:cfg.route,binding:cfg.binding});
      }
      if(existing){
        existing.productionMode=choice.productionMode;
        await save(existing);
        return viewProject(existing,{includePlan:true});
      }
      const p={schemaVersion:1,id,owner,...(choice?{productionMode:choice.productionMode}:{}),...(creationId?{creationId}:{}),binding:cfg.binding,route:cfg.route,digest:fingerprint,spec,review:null,
        jobs:Object.fromEntries(spec.plan.segments.map(s=>[s.id,{state:'draft',taskId:null}])),createdAt:now(),updatedAt:now()};
      await save(p);return viewProject(p,{includePlan:true});
    });
  }
  // Explicit, free A/B draft creation; the alternate compiler is never used
  // silently for normal production and cannot inherit either approval.
  async function compilerVariant(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','action','previewDigest'].includes(k))||!['preview','prepare'].includes(input.action))throw Error('编译器对照参数无效');
    const p=await get(input.projectId,owner),cfg=verifyProject(p);checkDuration(p.spec,p.route);
    if(!p.spec.quality?.readyForReview||!p.spec.storyboard?.visualDesign?.creativeSelection||p.spec.keyframeBinding||!findCompiler(p.spec.compilerVersion)?.priorMode||p.spec.plan.segments.length!==1)
      throw Error('仅新版未绑定 AI 关键帧、质量通过的单段 CGI 方案可建立旧编译器对照');
    const source={title:p.spec.title,creative:{request:p.spec.creative.request,treatment:p.spec.creative.treatment},storyboard:p.spec.storyboard};
    const compiled=compileDirectorSource(source,cfg.route,{...lookupFor(owner,p.spec.researchEvidence??[],await materialLookup(source.storyboard.references,exec),p.spec.referenceProfile),compilerMode:findCompiler(p.spec.compilerVersion).priorMode});
    const candidate={spec:compiled.spec,route:cfg.route,binding:cfg.binding};
    if(!compiled.spec.quality.readyForReview||!compilerPair(p,candidate))throw Error('原料、规格或分镜已变化，不能建立只改变编译器的对照');
    const info={comparisonKind:'compiler_ab',sourceProjectId:p.id,sourceCompiler:p.spec.compilerVersion,variantCompiler:compiled.spec.compilerVersion,
      sourceCharacters:p.spec.plan.segments[0].prompt.length,variantCharacters:compiled.spec.plan.segments[0].prompt.length,previewDigest:compiled.digest,
      notice:'只比较执行提示词，不改变原分镜、真实素材、时长、画幅、模型或音频。没有新生成任务；新方案仍需独立审核和费用确认。'};
    if(input.action==='preview')return {...storyboardPreview(compiled),...info};
    if(input.previewDigest!==compiled.digest)throw Error('请先预览编译器对照并传入真实 previewDigest');
    const id=hash(owner+':'+compiled.digest);
    return store.lock(id,async()=>{
      let next=await store.read(id,owner);
      if(next){verifyProject(next);return {...viewProject(next,{includePlan:true}),...info};}
      next={schemaVersion:1,id,owner,binding:cfg.binding,route:cfg.route,digest:compiled.digest,spec:compiled.spec,review:null,
        jobs:Object.fromEntries(compiled.spec.plan.segments.map(s=>[s.id,{state:'draft',taskId:null}])),createdAt:now(),updatedAt:now()};
      await save(next);return {...viewProject(next,{includePlan:true}),...info};
    });
  }
  async function reviseShot(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['action','projectId','shotId','changes','previewDigest'].includes(k)))throw Error('局部改稿参数无效');
    return reviseShots({action:input.action,projectId:input.projectId,edits:[{shotId:input.shotId,changes:input.changes}],previewDigest:input.previewDigest},owner,exec);
  }
  async function reviseShots(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['action','projectId','edits','previewDigest'].includes(k)))throw Error('联合改稿参数无效');
    if(!['preview','prepare'].includes(input.action))throw Error('局部改稿动作无效');
    const p=await get(input.projectId,owner);const cfg=verifyProject(p);checkDuration(p.spec,p.route);
    if(p.spec.keyframeBinding)throw Error('已绑定关键帧的方案不可直接改稿；请修改原分镜，再重新规划和审核关键帧，原版本保留');
    const source=reviseShotsSource(p.spec,input.edits);
    if(!source.creative.request.ratio)throw Error('原方案未记录用户选择的画幅；请先确认原画幅 '+p.spec.ratio+' 或选择新画幅，再重新编译完整方案并审核');
    const compiled=compileDirectorSource(source,cfg.route,lookupFor(owner,p.spec.researchEvidence??[],await materialLookup(source.storyboard.references,exec),p.spec.referenceProfile));
    // A changed global default must not silently alter every segment in a local edit.
    if(compiled.spec.resolution!==p.spec.resolution)throw Error('当前默认清晰度已变化，局部改稿不能同时修改全片规格；请明确保留原清晰度或选择新清晰度，再重新编译完整方案并审核');
    if(input.action==='preview'){
      const ids=input.edits.map(e=>e.shotId),affected=p.spec.storyboard.groups.filter(g=>g.shotIds.some(id=>ids.includes(id))).map(g=>g.id);
      return {...storyboardPreview(compiled),originalProjectId:p.id,modifiedShotIds:ids,affectedSegmentIds:affected,
        revisionNotice:'一次联合修改指定镜头并重新校验全片；原项目与视频保留，尚未迁移其他已生成片段或自动重拍。'};
    }
    if(input.previewDigest!==compiled.digest)throw Error('局部改稿已变化，必须先预览后保存');
    return prepare({...source,previewDigest:compiled.digest},owner,p.spec.researchEvidence??[],exec,p.spec.referenceProfile);
  }
  async function retake(input,owner){
    if(!input||Object.keys(input).some(k=>k!=='projectId'))throw Error('重拍只接受原项目 ID，不接受审批、提示词或规格覆盖');
    const id=input.projectId;
    return store.lock(id,async()=>{
      const p=await get(id,owner);const cfg=verifyProject(p);checkDuration(p.spec,p.route);
      if(p.spec.plan.segments.length!==1)throw Error('当前仅支持单段方案的独立同方案重拍；多段请先重新规划明确受影响片段');
      if(!p.spec.storyboard||!p.spec.creative?.request?.ratio||!p.spec.quality?.readyForReview)throw Error('原方案缺少已确认画幅或创意质量合同；请先完整重新设计并审核');
      const segment=p.spec.plan.segments[0],job=requireSegment(p,segment.id);
      if(!job.taskId||!terminal.has(job.state)||(job.state==='succeeded'&&!job.videoUrl))throw Error('原任务尚无明确终态结果，不能创建重拍，先查询或核实原任务');
      const nextId=hash(owner+':exact-retake:'+id+':'+p.digest);
      return store.lock(nextId,async()=>{
        const existing=await store.read(nextId,owner);
        if(existing){assertConfig(cfg,existing);return {...viewProject(existing,{includePlan:true}),retakeNotice:'本原项目已有对应下一版，复用该版本，不创建重复重拍。'};}
        const take={kind:'exact_retake',number:(p.take?.number??1)+1,rootProjectId:p.take?.rootProjectId??p.id,previousProjectId:p.id};
        const next={schemaVersion:1,id:nextId,owner,binding:cfg.binding,route:cfg.route,digest:p.digest,
          spec:structuredClone(p.spec),take,review:null,jobs:{[segment.id]:{state:'draft',taskId:null}},createdAt:now(),updatedAt:now()};
        await save(next);
        return {...viewProject(next,{includePlan:true}),retakeNotice:'已创建独立同方案重拍草案，保留原任务；不继承审核、费用授权或结果。必须重新审核并单独确认费用。'};
      });
    });
  }
  async function resultFeedback(input,owner){
    const p=await get(input?.projectId,owner);
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，无法对应原镜头');
    return mapResultFeedback(p,input);
  }
  async function review(id,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);verifyProject(p);checkDuration(p.spec,p.route);
      if(hasProductionReview(p))return viewProject(p,{includePlan:true});
      const result=await ask(exec,reviewQuestion(p));
      if(result?.timedOut)return {...viewProject(p),pendingConfirmation:'review',stopRetry:true,reason:'方案审核超时，草案已保留。本轮停止，不再弹窗，等用户主动继续。'};
      if(!result?.approved||exec?.signal?.aborted)return {...viewProject(p),feedback:result?.feedback??null,stopRetry:true,reason:'未获得方案审核通过，本轮停止，不再弹窗'};
      verifyProject(p);p.review={digest:p.digest,at:now(),...(requiresIllustrationApproval(p)?{illustrationAccepted:true}:{})};await save(p);
      return viewProject(p,{includePlan:true});
    });
  }
  async function submit(id,segmentId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const cfg=verifyProject(p);checkDuration(p.spec,p.route);
      const j=requireSegment(p,segmentId);
      if(j.state!=='draft')return {...viewProject(p),reason:'该段已有提交记录或状态不确定，禁止再次提交'};
      if(!hasProductionReview(p))throw Error('必须先通过当前方案的真实用户审核');
      const index=p.spec.plan.segments.findIndex(s=>s.id===segmentId);
      if(index>0){const preceding=p.jobs[p.spec.plan.segments[index-1].id];if(preceding.state!=='succeeded'||!preceding.videoUrl)throw Error('请先生成并检查上一段的真实结果；本阶段只生成独立片段');}
      const summaryBody=buildBody(p.spec,segmentId,p.route,{validateOnly:true});
      const attachmentIds=p.spec.plan.segments[index].referenceIds.map(r=>p.spec.plan.references.find(x=>x.id===r)?.attachmentId).filter(Boolean);
      const approval=await ask(exec,costQuestion(p,summaryBody,index,new Set(attachmentIds).size));
      if(approval?.timedOut)return {...viewProject(p),pendingConfirmation:'cost',stopRetry:true,reason:'费用确认超时，未提交。本轮停止，不再弹窗，等用户主动继续。'};
      if(!approval?.approved||exec?.signal?.aborted)return {...viewProject(p),stopRetry:true,reason:'未获得本段费用授权，未发送请求，本轮停止'};
      // Do not use a stale config snapshot after the user has reviewed.
      verifyProject(p);
      if(exec?.signal?.aborted)return {...viewProject(p),reason:'已取消，未发送请求'};
      const images=attachmentIds.length?await materials?.resolve(attachmentIds,exec):new Map();
      const generatedImages=await readBoundKeyframeImages(p.spec,p.route,store.root);
      const body=buildBody(p.spec,segmentId,p.route,{images:images??new Map(),generatedImages});
      verifyProject(p);
      if(exec?.signal?.aborted)return {...viewProject(p),reason:'已取消，未发送请求'};
      j.state='submitting';j.intentAt=now();j.requestDigest=digest(body);
      // Persist intent before POST. Any crash/timeout after this point is uncertain.
      await save(p);
      try{
        const result=await clientFactory(cfg).submit(body,exec?.signal);
        if(!result?.taskId)throw Error('任务 ID 缺失');
        await store.lock(hash('cgi-task-binding:'+p.owner),async()=>{
          await assertUniqueTask(p,segmentId,result.taskId);
          j.taskId=result.taskId;j.state='queued';j.submittedAt=now();j.error=null;await save(p);
        });
      }catch(error){
        j.state='submission_unknown';j.error=safeError(error);
        // If save fails, the durable submitting intent still prevents duplicate charge.
        await save(p);
      }
      return viewProject(p);
    });
  }
  async function queryOnce(id,segmentId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const j=requireSegment(p,segmentId);
      if(!j.taskId)return viewProject(p);
      // Local record remains available even if key is unset, but remote lookup is blocked.
      const cfg=verifyProject(p);
      const stateDigest=()=>digest({state:j.state,videoUrl:j.videoUrl,error:j.error,queryError:j.queryError});
      const previous=stateDigest(),checkpoint=Date.parse(j.queriedAt??'');
      try{
        const result=await clientFactory(cfg).query(j.taskId,exec?.signal);
        if(result.id!==j.taskId)throw Error('状态查询返回错误的任务 ID');
        await assertUniqueTask(p,segmentId,j.taskId);
        // A late queued/running response must not downgrade a terminal result.
        if(!terminal.has(j.state)||j.state===result.state){
          j.state=result.state;
          if(result.state==='succeeded'&&result.videoUrl)j.videoUrl=result.videoUrl;
          if(result.errorCode)j.error={code:result.errorCode};
        }
        j.queryError=null;j.queriedAt=now();
      }catch(error){j.queryError=safeError(error);}
      // State changes and errors are durable immediately, identical polling
      // responses need only a 30s checkpoint. Never skip submit persistence.
      if(previous!==stateDigest()||!Number.isFinite(checkpoint)||Date.now()-checkpoint>=30000)await save(p);
      return viewProject(p);
    });
  }
  async function status(id,segmentId,owner,exec,{waitSeconds=0}={}){
    if(!Number.isInteger(waitSeconds)||waitSeconds<0||waitSeconds>180)throw Error('waitSeconds 支持0–180秒');
    const deadline=Date.now()+waitSeconds*1000;
    let v=await queryOnce(id,segmentId,owner,exec),attempt=0;
    while(waitSeconds>0&&Date.now()<deadline){
      const s=v.segments.find(x=>x.segmentId===segmentId);
      if(!s||!pendingQuery(s)||s.queryError&&!retryableQuery(s.queryError)||exec?.signal?.aborted)break;
      try{await pause(Math.min(Math.min(15000,5000*(1+attempt++)),Math.max(0,deadline-Date.now())),undefined,{signal:exec?.signal});}catch{break;}
      if(Date.now()>=deadline)break;
      // Never hand off a POST when polling expires.
      v=await queryOnce(id,segmentId,owner,exec);
    }
    return v;
  }
  async function inspectLocal(p,segmentId,signal){
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能对照成片规格');
    const j=requireSegment(p,segmentId),segment=p.spec.plan.segments.find(s=>s.id===segmentId);
    const file=store.outputPath(p.id,segmentId);
    if(j.state!=='succeeded'||!j.videoUrl||j.localPath!==file||!Number.isSafeInteger(j.bytes)||!await store.hasOutput(file,j.bytes))throw Error('当前生成段尚无已取件的 MP4 文件，请先下载原任务结果');
    const expected={durationSeconds:(segment.endMs-segment.startMs)/1000,ratio:p.spec.ratio,resolution:p.spec.resolution,generateAudio:p.spec.generateAudio};
    const technical=await inspectTechnicalResult(file,expected,{expectedBytes:j.bytes,route:p.route});
    const product=p.spec.storyboard?.visualBible?.subjects?.some(s=>s.kind==='product');
    const samples=await probeDelivery(file,p.spec.quality?.cgiDirector3?.commercial,{signal,product});
    return {...technical,...samples,checkedAt:now(),projectId:p.id,segmentId};
  }
  async function inspectResult(id,segmentId,owner){
    return store.lock(id,async()=>inspectLocal(await get(id,owner),segmentId));
  }
  function mismatchSummary(review){
    const labels={RESOLUTION:'编码短边',DURATION:'时长（秒）',ASPECT_RATIO:'画幅比',AUDIO_TRACK:'音轨'};
    const details=review.checks.filter(c=>c.status==='mismatch').map(c=>{
      const format=value=>typeof value==='boolean'?(value?'有':'无'):String(value);
      return labels[c.code]+'实测'+format(c.actual)+'，预期'+format(c.expected);
    });
    return '取件成功但规格不符，'+details.join('；')+'。原文件供检查，未通过技术验收';
  }
  function downloadedView(p,segmentId){
    const view=viewProject(p),index=p.spec.plan.segments.findIndex(s=>s.id===segmentId),segment=p.spec.plan.segments[index],job=p.jobs[segmentId];
    const delivery=deliveryMetadata({version:1,owner:p.owner,projectId:p.id,segmentId,localPath:job.localPath,bytes:job.bytes,
      title:p.spec.title,subject:p.spec.creative?.request?.subject,
      durationMs:segment.endMs-segment.startMs,
      actualDurationMs:Number.isFinite(job.technicalReview?.metadata?.durationSeconds)?Math.round(job.technicalReview.metadata.durationSeconds*1000):null,
      technicalStatus:job.technicalReview?.status??'inconclusive',
      segmentCount:p.spec.plan.segments.length,segmentIndex:index+1,
      ratio:p.spec.ratio,resolution:p.spec.resolution});
    if(!delivery)return view;
    const review=job.technicalReview;
    const notes=[review?.status==='match'?'规格元数据匹配，原视频供观看，商品、创意和语音需实际验收（cgi_video_acceptance）。':
      review?.status==='mismatch'?mismatchSummary(review):'取件成功，实际规格尚未核实，原文件供检查。'];
    if(review?.alignmentNotice)notes.push(review.alignmentNotice);
    if(review?.layout?.status==='check_panel')notes.push('尾镜疑似异常分屏，需复核原片。',review.layout.suggestion);
    if(review?.layout?.status==='unavailable')notes.push('未能检测尾镜占位，请人工核对完整构图。');
    const samples=review?.productSamples;
    if(samples?.status==='sampled'){
      if(samples.similarEnds)notes.push('首尾抽帧构图相似，请复核结尾是否重复。');
      if(samples.lowChangeTailMs>=2000)notes.push('末尾约 '+samples.lowChangeTailMs/1000+' 秒画面变化较小。');
      if(samples.largeChanges<2&&p.spec.storyboard.shots.length>=5)notes.push('抽帧中显著变化较少，请复核镜头差异。');
    }else if(samples)notes.push('本地抽帧未完成，画面未核实。');
    return {...view,delivery,deliveryAssessment:notes.join(' ')};
  }
  async function downloadResult(id,segmentId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const j=requireSegment(p,segmentId);
      if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能下载旧项目');
      if(j.state!=='succeeded'||!j.videoUrl||!j.taskId)throw Error('原任务还没有可验证的视频结果，请先查询任务');
      await assertUniqueTask(p,segmentId,j.taskId);
      const file=store.outputPath(id,segmentId);
      if(j.localPath===file&&j.bytes>0&&await store.hasOutput(file,j.bytes)){j.technicalReview=await inspectLocal(p,segmentId,exec?.signal);await save(p);return downloadedView(p,segmentId);}
      j.localPath=null;j.bytes=null;delete j.technicalReview;delete j.visualEvidence;delete j.visualReview;delete j.acceptance;
      try{const result=await download(j.videoUrl,file,{signal:exec?.signal});if(result.localPath!==file||!Number.isSafeInteger(result.bytes)||result.bytes<12||!await store.hasOutput(file,result.bytes))throw Error('本地文件取件校验失败');j.localPath=file;j.bytes=result.bytes;j.deliveryError=null;}
      catch(error){j.deliveryError={...safeError(error),message:error?.code==='MEDIA_NON_PUBLIC'?'取件域名解析到非公网地址，检查 DNS 或代理设置后再取原片，不重新生成。':'下载失败；请刷新原任务链接后再次下载，不重新生成'};await save(p);return {...viewProject(p),deliveryError:j.deliveryError};}
      // Technical findings never discard the original file or trigger a new task.
      j.technicalReview=await inspectLocal(p,segmentId,exec?.signal);
      await save(p);return downloadedView(p,segmentId);
    });
  }
  async function bindExisting(id,segmentId,taskId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const j=requireSegment(p,segmentId);const cfg=verifyProject(p);
      if(!['submitting','submission_unknown'].includes(j.state)||j.taskId)throw Error('只允许为提交结果不明且尚无任务ID的段关联原任务');
      await assertUniqueTask(p,segmentId,taskId);
      const result=await clientFactory(cfg).query(taskId,exec?.signal);
      if(result.id!==taskId||result.model!==p.route.model)throw Error('原任务 ID 或模型与保存方案不匹配，不能关联');
      const confirmation=await ask(exec,reconcileQuestion(taskId));
      if(confirmation?.timedOut)return {...viewProject(p),pendingConfirmation:'reconcile',reason:'关联确认超时，未关联任务。'};
      if(!confirmation?.approved||exec?.signal?.aborted)return {...viewProject(p),reason:'未关联'};
      verifyProject(p);
      await store.lock(hash('cgi-task-binding:'+p.owner),async()=>{
        await assertUniqueTask(p,segmentId,taskId);
        j.taskId=taskId;j.state=result.state;j.videoUrl=result.videoUrl;j.error=result.errorCode?{code:result.errorCode}:null;await save(p);
      });
      return viewProject(p);
    });
  }
  async function markMonitoring(id,segmentId,owner){
    return store.lock(id,async()=>{
      const p=await get(id,owner);verifyProject(p);
      const j=requireSegment(p,segmentId);
      if(!j.taskId||!(['queued','running'].includes(j.state)||j.state==='succeeded'&&!j.localPath))return false;
      j.monitorRequestedAt=now();await save(p);return true;
    });
  }
  async function recoverMonitors(limit=4){
    if(!store.pendingMonitors)return [];
    const candidates=await store.pendingMonitors(limit),ready=[];
    for(const c of candidates){
      try{const p=await get(c.projectId,c.owner);verifyProject(p);
        const j=requireSegment(p,c.segmentId);
        if(j.taskId!==c.taskId||!j.monitorRequestedAt)continue;
        ready.push({...c,view:viewProject(p)});
      }catch{/* Changed account, missing config or corrupt project: never query. */}
    }
    return ready;
  }
  async function keyframePreview(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','selections','mode'].includes(k)))throw Error('预演参数不合法');
    const p=await get(input.projectId,owner);
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('原项目内容发生变化，不能预演');
    const mode=input.mode??'reference';
    return createKeyframePreview({project:p,mode,selections:input.selections,materials,exec,file:store.previewPath(p.id,digest({mode,selections:input.selections??[]}))});
  }
  return {markMonitoring,recoverMonitors,keyframePreview,config:()=>publicConfig(getConfig()),prepare,compilerVariant,reviseShot,reviseShots,resultFeedback,retake,review,submit,status,downloadResult,inspectResult,bindExisting,
    read:async(id,owner,{includePlan=true}={})=>viewProject(await get(id,owner),{includePlan}),
    list:async owner=>(await store.list(owner)).map(x=>viewProject(x))};
}
