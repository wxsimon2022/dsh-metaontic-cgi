import {setTimeout as sleep} from 'node:timers/promises';
import {hash,assertConfig,publicConfig,digest} from '../../providers/seedance/config.js';
import {createSeedanceClient} from '../../providers/seedance/client.js';
import {buildBody,normalizeSpec,productionDigest,publicReferenceLocator} from './spec.js';
import {downloadVideo} from './download.js';
import {creativeReviewSummary} from '../director/brief.js';
import {compileDirectorSource,publicStoryboard,storyboardPreview,reviseShotsSource} from '../director/storyboard.js';
import {createKeyframePreview} from '../director/keyframe-preview.js';
import {mapResultFeedback} from '../director/result-feedback.js';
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
  if(values.some(j=>terminal.has(j.state)))return 'partial';
  return p.review?.digest===p.digest?'reviewed':'draft';
}
export function viewProject(p,{includePlan=false}={}){
  return {projectId:p.id,title:p.spec.title,status:projectStatus(p),model:p.route.model,modelFamily:p.route.family,
    totalDurationMs:p.spec.plan.totalDurationMs,ratio:p.spec.ratio,resolution:p.spec.resolution,generateAudio:p.spec.generateAudio,
    reviewDigest:p.review?.digest??null,updatedAt:p.updatedAt,...(p.take?{take:p.take}:{}),
    segments:p.spec.plan.segments.map(s=>{
      const j=p.jobs[s.id];
      return {segmentId:s.id,startMs:s.startMs,endMs:s.endMs,state:j.state==='submitting'?'submission_unknown':j.state,
        taskId:j.taskId??null,resultAvailable:!!j.videoUrl,localPath:j.localPath??null,bytes:j.bytes??null,
        error:j.error??null,queryError:j.queryError??null,...(j.technicalReview?{technicalReview:j.technicalReview}:{}),...(j.visualReview?{visualReviewRecorded:{status:j.visualReview.status,frameCount:j.visualReview.frameCount,issueCount:j.visualReview.issues?.length??0,evidenceId:j.visualReview.evidenceId,notice:'已记录抽样视觉审查；使用 film_video_visual_evidence action=read 验证当前文件并查看'}}:{}),...(includePlan?{prompt:s.prompt,referenceIds:s.referenceIds}:{})};
    }),
    ...(includePlan?{shots:p.spec.plan.shots,references:p.spec.plan.references.map(r=>({id:r.id,kind:r.kind,role:r.role,...publicReferenceLocator(r)})),digest:p.digest,...(p.spec.creative?{creative:p.spec.creative}:{}),...(p.spec.storyboard?{storyboard:publicStoryboard(p.spec.storyboard),compilerVersion:p.spec.compilerVersion}:{}),...(p.spec.quality?{quality:p.spec.quality}:{})}:{}),
    costEstimate:null,costNotice:'暂不能可靠估价，按真实渠道实际用量计费；每段单独取得制作授权。',
    // Succeeded segments are not equivalent to a merged long video.
    deliveryNotice:p.spec.plan.segments.length>1?'独立片段生成；尚未自动合成或续拍。':'单段成功后可下载本地 MP4。'};
}
export function createVideoService({store,configSource,clientFactory=createSeedanceClient,ask=async()=>({approved:false}),download=downloadVideo,pause=sleep,researchLookup=()=>null,materials=null}){
  async function get(id,owner){const p=await store.read(id,owner);if(!p)throw Error('当前会话找不到该项目，请核对项目 ID');return p;}
  async function save(p){p.updatedAt=now();await store.write(p);}
  function requireSegment(p,id){const job=p.jobs[id];if(!Object.hasOwn(p.jobs,id)||!job)throw Error('生成段不存在');return job;}
  const getConfig=()=>configSource();
  function verifyProject(p){
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能继续旧项目');
    const config=getConfig();assertConfig(config,p);return config;
  }
  const lookupFor=(owner,frozen=[],attachmentLookup=()=>null)=>({attachmentLookup,researchLookup:(id,subject)=>frozen.find(r=>r.receiptId===id&&r.subject===subject)??researchLookup(owner,id,subject)});
  const materialLookup=async(references,exec)=>Array.isArray(references)&&references.some(r=>r?.attachmentId)?await materials?.lookup(exec):undefined;
  async function prepare(input,owner,frozen=[],exec){
    const cfg=getConfig();assertConfig(cfg);
    let spec,fingerprint;
    if(input&&Object.hasOwn(input,'storyboard')){
      // Recompile from exactly the source previewed by the director. The
      // caller cannot inject a segment prompt, approval or changed parameters.
      if(typeof input.previewDigest!=='string'||!/^[a-f0-9]{64}$/.test(input.previewDigest))throw Error('需先预览编译专业分镜并传入 previewDigest');
      const {previewDigest,...source}=input;
      const compiled=compileDirectorSource(source,cfg.route,lookupFor(owner,frozen,await materialLookup(source.storyboard.references,exec)));
      if(compiled.digest!==previewDigest)throw Error('分镜、规格、参考或渠道已变化，请重新编译预览后审核');
      if(!compiled.spec.quality.readyForReview)throw Error('导演创意质量规则未通过，请按预览 quality.issues 整改并重新编译：'+compiled.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code).join('、'));
      spec=compiled.spec;fingerprint=compiled.digest;
    }else{
      // Internal compatibility for P0–P2 spec fixtures and saved projects.
      // The public DSH prepare tool only accepts the new storyboard contract.
      spec=normalizeSpec(input,cfg.route,{attachmentLookup:await materialLookup(input.plan?.references,exec)});fingerprint=productionDigest(spec,cfg.route);
    }
    // Same exact plan in same session always maps to one project. No silent duplicate takes.
    const id=hash(owner+':'+fingerprint);
    return store.lock(id,async()=>{
      const existing=await store.read(id,owner);
      if(existing){assertConfig(cfg,existing);return viewProject(existing,{includePlan:true});}
      const p={schemaVersion:1,id,owner,binding:cfg.binding,route:cfg.route,digest:fingerprint,spec,review:null,
        jobs:Object.fromEntries(spec.plan.segments.map(s=>[s.id,{state:'draft',taskId:null}])),createdAt:now(),updatedAt:now()};
      await save(p);return viewProject(p,{includePlan:true});
    });
  }
  async function reviseShot(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['action','projectId','shotId','changes','previewDigest'].includes(k)))throw Error('局部改稿参数无效');
    return reviseShots({action:input.action,projectId:input.projectId,edits:[{shotId:input.shotId,changes:input.changes}],previewDigest:input.previewDigest},owner,exec);
  }
  async function reviseShots(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['action','projectId','edits','previewDigest'].includes(k)))throw Error('联合改稿参数无效');
    if(!['preview','prepare'].includes(input.action))throw Error('局部改稿动作无效');
    const p=await get(input.projectId,owner);const cfg=verifyProject(p);
    const source=reviseShotsSource(p.spec,input.edits);
    if(!source.creative.request.ratio)throw Error('原方案未记录用户选择的画幅；请先确认原画幅 '+p.spec.ratio+' 或选择新画幅，再重新编译完整方案并审核');
    const compiled=compileDirectorSource(source,cfg.route,lookupFor(owner,p.spec.researchEvidence??[],await materialLookup(source.storyboard.references,exec)));
    // A changed global default must not silently alter every segment in a local edit.
    if(compiled.spec.resolution!==p.spec.resolution)throw Error('当前默认清晰度已变化，局部改稿不能同时修改全片规格；请明确保留原清晰度或选择新清晰度，再重新编译完整方案并审核');
    if(input.action==='preview'){
      const ids=input.edits.map(e=>e.shotId),affected=p.spec.storyboard.groups.filter(g=>g.shotIds.some(id=>ids.includes(id))).map(g=>g.id);
      return {...storyboardPreview(compiled),originalProjectId:p.id,modifiedShotIds:ids,affectedSegmentIds:affected,
        revisionNotice:'一次联合修改指定镜头并重新校验全片；原项目与视频保留，尚未迁移其他已生成片段或自动重拍。'};
    }
    if(input.previewDigest!==compiled.digest)throw Error('局部改稿已变化，必须先预览后保存');
    return prepare({...source,previewDigest:compiled.digest},owner,p.spec.researchEvidence??[],exec);
  }
  async function retake(input,owner){
    if(!input||Object.keys(input).some(k=>k!=='projectId'))throw Error('重拍只接受原项目 ID，不接受审批、提示词或规格覆盖');
    const id=input.projectId;
    return store.lock(id,async()=>{
      const p=await get(id,owner);const cfg=verifyProject(p);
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
      const p=await get(id,owner);verifyProject(p);
      if(p.review?.digest===p.digest)return viewProject(p,{includePlan:true});
      const summary=p.spec.plan.segments.map(s=>s.id+' '+(s.startMs/1000)+'–'+(s.endMs/1000)+'秒').join('；');
      const question='审核本次保存的视频方案：'+p.spec.title+(p.take?'（独立重拍第 '+p.take.number+' 版，沿用原方案，原任务保留）':'')+'；'+p.spec.plan.totalDurationMs/1000+'秒，'+p.spec.ratio+'，'+p.spec.resolution+'，'+p.route.model+'；'+summary+creativeReviewSummary(p.spec.creative)+(p.spec.storyboard?'；'+p.spec.storyboard.shots.length+' 个专业镜头，'+p.spec.plan.segments.length+' 个生成段；请核对已展示的画面风格、镜头设计与衔接':'')+(p.spec.quality?'；创意设计规则通过，'+p.spec.quality.issues.length+' 项编辑建议（非实际成片审核）':'')+(p.spec.storyboard?.campaign?'；宣传创意：'+p.spec.storyboard.campaign.concept:'')+(p.spec.quality?.productKnowledge?'；商品认知：'+p.spec.quality.productKnowledge.products.map(k=>k.name+'（'+({grounded:'有声明依据',illustrative:'创意示意',unresolved:'待确认'}[k.status])+'）').join('、')+'；来源与未知项请核对已展示方案':'')+(p.spec.quality?.productFidelity?'；商品及场景真实性：'+p.spec.quality.productFidelity.notice:'')+'。请核对刚展示的创作方案、原始台词（如有）与参考素材用途。本次审核不提交任务、不扣费；制作费用另确认。';
      const result=await ask(exec,{id:'film_review',header:'视频方案审核',question,approveLabel:'方案通过',rejectLabel:'需要修改'});
      if(!result?.approved||exec?.signal?.aborted)return {...viewProject(p),feedback:result?.feedback??null,reason:'未获得方案审核通过'};
      verifyProject(p);p.review={digest:p.digest,at:now()};await save(p);
      return viewProject(p,{includePlan:true});
    });
  }
  async function submit(id,segmentId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const cfg=verifyProject(p);
      const j=requireSegment(p,segmentId);
      if(j.state!=='draft')return {...viewProject(p),reason:'该段已有提交记录或状态不确定，禁止再次提交'};
      if(p.review?.digest!==p.digest)throw Error('必须先通过当前方案的真实用户审核');
      const index=p.spec.plan.segments.findIndex(s=>s.id===segmentId);
      if(index>0){const preceding=p.jobs[p.spec.plan.segments[index-1].id];if(preceding.state!=='succeeded'||!preceding.videoUrl)throw Error('请先生成并检查上一段的真实结果；本阶段只生成独立片段');}
      const summaryBody=buildBody(p.spec,segmentId,p.route,{validateOnly:true});
      const attachmentIds=p.spec.plan.segments[index].referenceIds.map(r=>p.spec.plan.references.find(x=>x.id===r)?.attachmentId).filter(Boolean);
      const question='制作「'+p.spec.title+'」'+(p.take?'（独立重拍第 '+p.take.number+' 版，可能新增费用）':'')+'第'+(index+1)+'段：'+summaryBody.duration+'秒，'+summaryBody.ratio+'，'+summaryBody.resolution+'；模型 '+summaryBody.model+'，原生音频 '+(summaryBody.generate_audio?'开启':'关闭')+'。'+(attachmentIds.length?'本段将把 '+new Set(attachmentIds).size+' 张已绑定用户附件图片发送至当前视频渠道。':'')+'当前没有可靠报价，按渠道实际用量收费。本次仅提交这一段；提交结果不明不会自动重试。是否同意付费生成？';
      const approval=await ask(exec,{id:'film_cost',header:'视频制作费用确认',question,approveLabel:'同意付费生成本段',rejectLabel:'暂不生成'});
      if(!approval?.approved||exec?.signal?.aborted)return {...viewProject(p),reason:'未获得本段费用授权，未发送请求'};
      // Do not use a stale config snapshot after the user has reviewed.
      verifyProject(p);
      if(exec?.signal?.aborted)return {...viewProject(p),reason:'已取消，未发送请求'};
      const images=attachmentIds.length?await materials?.resolve(attachmentIds,exec):new Map();
      const body=buildBody(p.spec,segmentId,p.route,{images:images??new Map()});
      verifyProject(p);
      if(exec?.signal?.aborted)return {...viewProject(p),reason:'已取消，未发送请求'};
      j.state='submitting';j.intentAt=now();j.requestDigest=digest(body);
      // Persist intent before POST. Any crash/timeout after this point is uncertain.
      await save(p);
      try{
        const result=await clientFactory(cfg).submit(body,exec?.signal);
        if(!result?.taskId)throw Error('任务 ID 缺失');
        j.taskId=result.taskId;j.state='queued';j.submittedAt=now();j.error=null;await save(p);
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
      try{
        const result=await clientFactory(cfg).query(j.taskId,exec?.signal);
        if(result.id!==j.taskId)throw Error('状态查询返回错误的任务 ID');
        // A late queued/running response must not downgrade a terminal result.
        if(!terminal.has(j.state)||j.state===result.state){
          j.state=result.state;
          if(result.state==='succeeded'&&result.videoUrl)j.videoUrl=result.videoUrl;
          if(result.errorCode)j.error={code:result.errorCode};
        }
        j.queryError=null;j.queriedAt=now();
      }catch(error){j.queryError=safeError(error);}
      await save(p);
      return viewProject(p);
    });
  }
  async function status(id,segmentId,owner,exec,{waitSeconds=0}={}){
    if(!Number.isInteger(waitSeconds)||waitSeconds<0||waitSeconds>180)throw Error('waitSeconds 支持0–180秒');
    const deadline=Date.now()+waitSeconds*1000;
    let v=await queryOnce(id,segmentId,owner,exec);
    while(waitSeconds>0&&Date.now()<deadline){
      const s=v.segments.find(x=>x.segmentId===segmentId);
      if(!s||!s.taskId||!active.has(s.state)||s.queryError||exec?.signal?.aborted)break;
      try{await pause(Math.min(5000,Math.max(0,deadline-Date.now())),undefined,{signal:exec?.signal});}catch{break;}
      if(Date.now()>=deadline)break;
      // Never hand off a POST when polling expires.
      v=await queryOnce(id,segmentId,owner,exec);
    }
    return v;
  }
  async function inspectLocal(p,segmentId){
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能对照成片规格');
    const j=requireSegment(p,segmentId),segment=p.spec.plan.segments.find(s=>s.id===segmentId);
    const file=store.outputPath(p.id,segmentId);
    if(j.state!=='succeeded'||!j.videoUrl||j.localPath!==file||!Number.isSafeInteger(j.bytes)||!await store.hasOutput(file,j.bytes))throw Error('当前生成段尚无已取件的 MP4 文件，请先下载原任务结果');
    const expected={durationSeconds:(segment.endMs-segment.startMs)/1000,ratio:p.spec.ratio,resolution:p.spec.resolution,generateAudio:p.spec.generateAudio};
    return {...await inspectTechnicalResult(file,expected,{expectedBytes:j.bytes}),checkedAt:now(),projectId:p.id,segmentId};
  }
  async function inspectResult(id,segmentId,owner){
    return store.lock(id,async()=>inspectLocal(await get(id,owner),segmentId));
  }
  async function downloadResult(id,segmentId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const j=requireSegment(p,segmentId);
      if(productionDigest(p.spec,p.route)!==p.digest)throw Error('方案内容已发生变化，不能下载旧项目');
      if(j.state!=='succeeded'||!j.videoUrl)throw Error('原任务还没有可验证的视频结果，请先查询任务');
      const file=store.outputPath(id,segmentId);
      if(j.localPath===file&&j.bytes>0&&await store.hasOutput(file,j.bytes)){j.technicalReview=await inspectLocal(p,segmentId);await save(p);return viewProject(p);}
      j.localPath=null;j.bytes=null;delete j.technicalReview;delete j.visualEvidence;delete j.visualReview;
      try{const result=await download(j.videoUrl,file,{signal:exec?.signal});if(result.localPath!==file||!Number.isSafeInteger(result.bytes)||result.bytes<12||!await store.hasOutput(file,result.bytes))throw Error('本地文件取件校验失败');j.localPath=file;j.bytes=result.bytes;j.deliveryError=null;}
      catch(error){j.deliveryError={...safeError(error),message:'下载失败；请刷新原任务链接后再次下载，不重新生成'};await save(p);return {...viewProject(p),deliveryError:j.deliveryError};}
      // Technical findings never discard the original file or trigger a new task.
      j.technicalReview=await inspectLocal(p,segmentId);
      await save(p);return viewProject(p);
    });
  }
  async function bindExisting(id,segmentId,taskId,owner,exec){
    return store.lock(id,async()=>{
      const p=await get(id,owner);const j=requireSegment(p,segmentId);const cfg=verifyProject(p);
      if(!['submitting','submission_unknown'].includes(j.state)||j.taskId)throw Error('只允许为提交结果不明且尚无任务ID的段关联原任务');
      if(Object.values(p.jobs).some(x=>x.taskId===taskId))throw Error('该任务已绑定同一项目中的其他段');
      const result=await clientFactory(cfg).query(taskId,exec?.signal);
      if(result.id!==taskId||result.model!==p.route.model)throw Error('原任务 ID 或模型与保存方案不匹配，不能关联');
      const confirmation=await ask(exec,{id:'film_reconcile',header:'关联渠道原任务',question:'原提交状态未知。请在渠道后台确认此任务 ID 确实来自该次提交：'+taskId+'。仅关联并查询，不提交或新增费用。',approveLabel:'已核实，关联原任务',rejectLabel:'不关联'});
      if(!confirmation?.approved||exec?.signal?.aborted)return {...viewProject(p),reason:'未关联'};
      verifyProject(p);
      j.taskId=taskId;j.state=result.state;j.videoUrl=result.videoUrl;j.error=result.errorCode?{code:result.errorCode}:null;await save(p);
      return viewProject(p);
    });
  }
  async function keyframePreview(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','selections'].includes(k)))throw Error('预演参数不合法');
    const p=await get(input.projectId,owner);
    if(productionDigest(p.spec,p.route)!==p.digest)throw Error('原项目内容发生变化，不能预演');
    if(!materials)throw Error('当前宿主不支持附件读取');
    return createKeyframePreview({project:p,selections:input.selections,materials,exec,file:store.previewPath(p.id,digest(input.selections??[]))});
  }
  return {keyframePreview,config:()=>publicConfig(getConfig()),prepare,reviseShot,reviseShots,resultFeedback,retake,review,submit,status,downloadResult,inspectResult,bindExisting,
    read:async(id,owner)=>viewProject(await get(id,owner),{includePlan:true}),
    list:async owner=>(await store.list(owner)).map(x=>viewProject(x))};
}
