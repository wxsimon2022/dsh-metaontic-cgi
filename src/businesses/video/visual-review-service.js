import {buildEvidenceRevisionPlan,compareCgiReports,validateCgiComparison} from '../director/cgi-review-loop.js';
import {digest} from '../../providers/seedance/config.js';
import {productionDigest} from './spec.js';
import {readMp4Metadata} from './technical-review.js';
import {extractVideoFrames,videoFingerprint,sampleTargets,SAMPLER_VERSION,MAX_REVIEW_FRAMES} from './frame-sampler.js';
import {referenceReviewContext} from '../director/reference-style.js';
import {interpretVisualChecks,requiredVisualDimensions} from '../director/visual-review.js';
const now=()=>new Date().toISOString();
const unavailable=reason=>({status:'unavailable',reason,notice:'原视频始终保留；可由用户查看并反馈，不伪造视觉审查、不发起重拍。'});
const sameRoute=(receipt,route)=>receipt.provider===route.provider&&receipt.model===route.model;
const receiptHash=receipt=>{const {evidenceId,...rest}=receipt;return digest(rest);};
function localShots(project,segment){
  const shots=project.spec.storyboard?.shots??project.spec.plan.shots;
  return shots.filter(s=>s.startMs<segment.endMs&&s.endMs>segment.startMs).map(s=>({...s,startMs:s.startMs-segment.startMs,endMs:s.endMs-segment.startMs}));
}
function localCommercial(project,segment){
  const plan=project.spec.quality?.cgiDirector3?.commercial;
  if(!plan)return null;
  const beats=plan.beats.filter(b=>b.timeMs>=segment.startMs&&b.timeMs<segment.endMs)
    .map(b=>({...b,timeMs:b.timeMs-segment.startMs}));
  const roles=Object.fromEntries(Object.entries(plan.roles).filter(([,id])=>beats.some(b=>b.shotId===id)));
  return {...(roles.climax&&plan.decision?{decision:plan.decision}:{}),version:plan.version,beats,roles,sensory:plan.sensory,motif:plan.motif};
}
function planContext(project,segment,shots){
  const bible=project.spec.storyboard?.visualBible;
  const visual=project.spec.storyboard?.visualDesign;
  const idea=visual?.productIdea,production=visual?.productionDesign,selection=visual?.creativeSelection;
  const shotIds=new Set(shots.map(s=>s.id));
  const referenceStyle=referenceReviewContext(project.spec,shotIds);
  const proof=project.spec.quality?.creativeSelection?.creativeProof;
  return {title:project.spec.title,requestedSubject:project.spec.creative?.request?.subject??null,expectedDurationMs:segment.endMs-segment.startMs,ratio:project.spec.ratio,
    shots,subjects:bible?.subjects?.filter(s=>shots.some(shot=>shot.subjectIds?.includes(s.id)))??[],
    locations:bible?.locations?.filter(l=>shots.some(shot=>shot.locationId===l.id))??[],
    coreMessage:project.spec.creative?.treatment?.coreMessage??null,
    commercial:localCommercial(project,segment),
    reviewPriority:'若有 commercial.decision，creative_execution 观察需写出 anchor 原词及实帧前后变化，未兑现记 issue，看不清记 uncertain。异常分屏、非预期模糊占位或商品严重变形按 major 记录。换成其他商品若仍成立且没有独有表现，记录 creative_execution 问题。先核对用户商品类别与档案外观、果皮/材质自然度和实际画面产品识别，再判断开场是否吸引、主体是否有信息增量、高潮是否与商品直接因果相关、重复停留及结尾构图。无身份参考只能判断大类及可见外观，不鉴定品种或品牌。',
    visualStyle:bible?.style??null,
    requiredReviewDimensions:requiredVisualDimensions(Boolean(idea),referenceStyle),
    ...(referenceStyle?{referenceStyle}:{}),
    ...(proof?{creativeProof:{...proof,stages:proof.stages.filter(x=>shotIds.has(x.shotId)).map(x=>({...x,timeMs:x.timeMs-segment.startMs})),notice:'实际抽样核对主创意及可见变化，不把计划目标或时点当作画面已出现。'}}:{}),
    ...(idea?{commercialVisual:{subjectId:idea.subjectId,feature:idea.feature,
      ...(shotIds.has(idea.proofShotId)?{proofShotId:idea.proofShotId}:{}),
      ...(shotIds.has(visual.climaxShotId)?{climaxShotId:visual.climaxShotId,mechanism:idea.mechanism,climaxType:idea.climaxType,climaxResult:idea.climaxResult}:{}),
      ...(shotIds.has(visual.heroShotId)?{heroShotId:visual.heroShotId,heroResult:idea.heroResult}:{}),
      effects:visual.effects.filter(e=>shotIds.has(e.shotId)),
      ...(selection?{selectedCreative:{route:selection.selectedRoute,concept:selection.candidates.find(c=>c.route===selection.selectedRoute)?.concept,artLock:selection.artLock}}:{}),
      ...(visual.motionDesign?{motionDesign:{art:visual.motionDesign.art,events:visual.motionDesign.events.filter(e=>shotIds.has(e.shotId)).map(e=>({...e,...(e.turnMs!==undefined?{turnMs:e.turnMs-segment.startMs}:{})})),notice:'对照实际多个样本判断事件、尺度、节奏、图形空间和视觉交接；实际速度、完整因果或转场无法从样本核实时标记 uncertain。'}}:{}),
      ...(production?{productionDesign:{art:production.art,
        ...(shotIds.has(project.spec.storyboard.shots[0].id)?{openingImage:production.openingImage}:{}),
        ...(shotIds.has(visual.climaxShotId)?{peak:production.peak}:{}),
        ...(shotIds.has(visual.heroShotId)?{heroComposition:production.heroComposition}:{})}}:{})}}:{})};
}
function candidates(project,segment,context){
  // Only already-bound durable user pictures; never download external URLs
  // or add arbitrary prior attachments to an audit.
  return (project.spec.storyboard?.references??[]).filter(r=>segment.referenceIds.includes(r.id)&&r.attachmentId&&r.source==='user_provided')
    .map(r=>({...r,identityComparable:r.role==='reference_image'&&!['scene','style','product_detail','product_packaging'].includes(r.scope)&&context.subjects.some(s=>s.referenceIds?.includes(r.id))}))
    .sort((a,b)=>Number(b.identityComparable)-Number(a.identityComparable));
}
export function createVisualReviewService({store,host,materials=null,extract=extractVideoFrames,fingerprint=videoFingerprint,metadata=readMp4Metadata}){
  async function target(input,owner){
    const p=await store.read(input.projectId,owner);
    if(!p||productionDigest(p.spec,p.route)!==p.digest)throw Error('当前会话无法核实原项目方案');
    const segment=p.spec.plan.segments.find(s=>s.id===input.segmentId);
    const j=segment&&p.jobs[segment.id];
    if(!j||j.state!=='succeeded'||!j.videoUrl)throw Error('当前生成段尚无确认成功的原任务');
    const file=store.outputPath(p.id,segment.id);
    if(j.localPath!==file||!Number.isSafeInteger(j.bytes)||!await store.hasOutput(file,j.bytes))throw Error('请先下载该真实成片，禁止从任意路径审查');
    return {p,j,segment,file};
  }
  async function save(p){p.updatedAt=now();await store.write(p);}
  async function inspect(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','segmentId','action'].includes(k))||!['sample','read'].includes(input.action))throw Error('视觉审查参数无效');
    return store.lock(input.projectId,async()=>{
      const {p,j,segment,file}=await target(input,owner);
      let videoHash;
      try{videoHash=await fingerprint(file,j.bytes,exec?.signal);}catch{return unavailable('无法核实成片文件完整性或审查已取消');}
      const existing=j.visualEvidence;
      if(j.visualReview&&existing&&existing.evidenceId===j.visualReview.evidenceId&&receiptHash(existing)===existing.evidenceId&&existing.videoHash===videoHash&&existing.projectId===p.id&&existing.segmentId===segment.id&&existing.projectDigest===p.digest){
        const revisionPlan=buildEvidenceRevisionPlan(p,segment,j.visualReview);
        return {...j.visualReview,...(revisionPlan?{revisionPlan}:{}),videoHash,status:'review_available',reviewStatus:j.visualReview.status};
      }
      if(input.action==='read')return {status:'not_reviewed',reason:'当前视频没有可验证的已记录视觉审查'};
      if(!host)return unavailable('当前 DSH 没有视觉审查适配能力');
      const route=await host.capabilities(exec);
      if(!route.available)return unavailable(route.reason);
      if(typeof exec?.callId!=='string'||!exec.callId||typeof exec.agent?.session?.readEvents!=='function')return unavailable('当前宿主无法核对工具实际图片输出凭据');
      const shots=localShots(p,segment),context=planContext(p,segment,shots);
      let frames=[],references=[],targetMs,actualDurationMs,referenceNotice;
      try{
        if(existing&&receiptHash(existing)===existing.evidenceId&&existing.version===SAMPLER_VERSION&&existing.videoHash===videoHash&&existing.projectDigest===p.digest&&sameRoute(existing,route)){
          // A repeated sample uses existing durable attachments, not another decode.
          for(const f of [...existing.frames,...existing.references])await host.verify(f.image,exec);
          ({frames,references,targetMs,actualDurationMs,referenceNotice}=existing);
          if(frames.length+references.length>route.maxImages||[...frames,...references].some(f=>f.image.bytes>route.maxImageBytes)||[...frames,...references].reduce((n,f)=>n+f.image.bytes,0)>route.maxBytes)throw Error('原审查图片已超出当前宿主附件容量');
        }else{
          let actual;
          try{actual=await metadata(file,{expectedBytes:j.bytes});}catch{return unavailable('无法核实 MP4 内的视频轨道，不能安全选择抽样画面');}
          if(actual.videoTrackCount!==1)return unavailable('无法确定唯一视频轨道，不能可靠抽样');
          const duration=actual.durationSeconds;
          actualDurationMs=Number.isFinite(duration)&&duration>0?Math.round(duration*1000):null;
          const planned=segment.endMs-segment.startMs;
          const sampleDuration=actualDurationMs??planned;
          if(sampleDuration<200||sampleDuration>60000)return unavailable('实际成片时长超出0.2–60秒抽样范围');
          const potential=candidates(p,segment,context);
          const refLimit=Math.min(4,Math.max(0,route.maxImages-6),potential.length);
          let referenceBytes=0;
          if(materials&&refLimit){
            for(const r of potential.slice(0,refLimit)){
              try{
                const source=(await materials.resolve([r.attachmentId],exec)).get(r.attachmentId);
                if(!source)continue;
                const {data,...image}=source;
                if(image.bytes>route.maxImageBytes||referenceBytes+image.bytes>Math.min(8*1024*1024,Math.floor(route.maxBytes/2))||!['image/jpeg','image/png','image/webp','image/gif'].includes(image.mediaType))continue;
                // The already verified attachment is sent as its actual ref.
                delete image.name;
                references.push({referenceId:r.id,scope:r.scope??null,identityComparable:r.identityComparable,image:await host.verify(image,exec)});
                referenceBytes+=image.bytes;
              }catch{/* Other references or the video frames can still be inspected. */}
            }
          }
          referenceNotice=references.some(r=>r.identityComparable)?'已提供部分真实身份参考；仅比较图片可见范围，不鉴定产品、产地或人物身份。':'没有可直接比较的已绑定真实身份图片；身份一致性必须标记 uncertain，可检查文本档案与可见外观。';
          const frameLimit=Math.min(MAX_REVIEW_FRAMES,route.maxImages-references.length);
          targetMs=sampleTargets(sampleDuration,shots,frameLimit,{proofShotId:context.commercial?.roles.proof,climaxShotId:context.commercialVisual?.climaxShotId,threePhase:Boolean(context.commercialVisual?.productionDesign?.peak),climaxTurnMs:context.commercialVisual?.motionDesign?.events.find(e=>e.shotId===context.commercialVisual?.climaxShotId)?.turnMs});
          const decoded=await extract(file,targetMs,{signal:exec?.signal});
          if(!Array.isArray(decoded)||decoded.length<2||decoded.length>frameLimit)throw Error('实际解码抽样数量不足或超限');
          let byteCount=references.reduce((n,r)=>n+r.image.bytes,0);
          for(let index=0;index<decoded.length;index++){
            const {timeMs,data}=decoded[index];
            if(!Number.isSafeInteger(timeMs)||timeMs<0||timeMs>=60000||(index&&timeMs<=decoded[index-1].timeMs)||!Buffer.isBuffer(data)||data.length>route.maxImageBytes)throw Error('实际抽样数据、时间或宿主容量不合法');
            const frameId='f'+String(index+1).padStart(2,'0');
            const image=await host.saveFrame(data,frameId+'-'+timeMs+'ms.jpg',exec);
            byteCount+=image.bytes;
            if(byteCount>route.maxBytes||image.bytes>route.maxImageBytes)throw Error('抽样图片总量超过宿主视觉输入容量');
            frames.push({frameId,timeMs,plannedShotId:shots.find(s=>timeMs>=s.startMs&&timeMs<s.endMs)?.id??null,image});
          }
        }
        if(exec?.signal?.aborted||await fingerprint(file,j.bytes,exec?.signal)!==videoHash)throw Error('成片已变化或审查已取消');
        const active=await host.capabilities(exec);
        if(!active.available||!sameRoute(route,active))throw Error('当前视觉模型在抽样期间改变，未提供审查证据');
      }catch(error){
        if(exec?.signal?.aborted)return unavailable('审查已取消');
        return unavailable(error instanceof Error&&/^(宿主未安装 FFmpeg|无法可靠|有效抽样|实际抽样|抽样图片|实际解码|成片已变化|当前视觉模型|原审查图片)/.test(error.message)?error.message:'实际抽样或宿主图片保存失败，请人工查看视频');
      }
      const receipt={version:SAMPLER_VERSION,projectId:p.id,segmentId:segment.id,projectDigest:p.digest,videoHash,provider:route.provider,model:route.model,
        callId:exec.callId,frames,references,targetMs,actualDurationMs,referenceNotice};
      receipt.evidenceId=receiptHash(receipt);
      j.visualEvidence=receipt;delete j.visualReview;await save(p);
      return {status:'evidence_ready',evidenceId:receipt.evidenceId,projectId:p.id,segmentId:segment.id,model:route.model,
        actualDurationMs,frameCount:frames.length,frames,references,referenceNotice,context,
        unobservedShotIds:shots.filter(s=>!frames.some(f=>f.plannedShotId===s.id)).map(s=>s.id),
        notice:'按真实解码 PTS 抽样，非完整动态或音频观看；计划镜头是时间映射，不是已验证剪辑点。当前对话模型接收图像，可能消耗其图像输入 token；不发起视频模型请求。请只根据随后真实图像块报告 context.requiredReviewDimensions 中的全部维度。'};
    });
  }
  async function report(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','segmentId','evidenceId','checks'].includes(k)))throw Error('视觉报告参数无效');
    return store.lock(input.projectId,async()=>{
      const {p,j,segment,file}=await target(input,owner),receipt=j.visualEvidence;
      if(!receipt||receipt.evidenceId!==input.evidenceId||receiptHash(receipt)!==receipt.evidenceId||receipt.projectId!==p.id||receipt.segmentId!==segment.id||receipt.projectDigest!==p.digest||
        receipt.videoHash!==await fingerprint(file,j.bytes,exec?.signal).catch(()=>null))throw Error('审查证据不存在、已过期或视频发生变化，请先抽样原成片');
      const prior=j.visualReview?.evidenceId===receipt.evidenceId?j.visualReview:null;
      if(prior&&(!prior.missingShotIds?.length||prior.issues?.length))return prior;
      const route=await host?.capabilities(exec);
      if(!route?.available||!sameRoute(receipt,route))throw Error('视觉审查需使用看过栅格证据的同一对话模型');
      // Verify the real result carrying the image blocks was committed by DSH
      // before this subsequent tool call (not a fabricated or parallel report).
      if(!await host.delivered(receipt,exec))throw Error('未找到宿主实际投递的图片结果，不能保存视觉观察');
      const interpretation=interpretVisualChecks(receipt,input.checks,{commercial:localCommercial(p,segment),shotIds:localShots(p,segment).map(s=>s.id),productIdea:Boolean(p.spec.storyboard?.visualDesign?.productIdea),referenceStyle:referenceReviewContext(p.spec,localShots(p,segment).map(s=>s.id))});
      if(prior&&!interpretation.issues.length&&prior.coverage.some(old=>old.covered&&!interpretation.coverage.some(next=>next.shotId===old.shotId&&next.covered)))
        throw Error('补充报告须保留已核对镜头的实际证据');
      const revisionPlan=buildEvidenceRevisionPlan(p,segment,interpretation);
      j.visualReview={...(revisionPlan?{revisionPlan}:{}),version:SAMPLER_VERSION,evidenceId:receipt.evidenceId,projectId:p.id,segmentId:segment.id,
        source:'current_agent_sampled_frames',model:receipt.model,frameCount:receipt.frames.length,actualDurationMs:receipt.actualDurationMs,
        referenceNotice:receipt.referenceNotice,unobservedShotIds:localShots(p,segment).filter(s=>!receipt.frames.some(f=>f.plannedShotId===s.id)).map(s=>s.id),
        ...interpretation,checkedAt:now()};
      await save(p);return j.visualReview;
    });
  }
  async function compare(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectA','projectB'].includes(k))||typeof input.projectA!=='string'||typeof input.projectB!=='string')throw Error('请传入两个实际 CGI 项目 ID');
    const a=await store.read(input.projectA,owner),b=await store.read(input.projectB,owner),{sa,sb}=validateCgiComparison(a,b);
    const ra=await inspect({projectId:a.id,segmentId:sa.id,action:'read'},owner,exec);
    const rb=await inspect({projectId:b.id,segmentId:sb.id,action:'read'},owner,exec);
    return compareCgiReports(a,b,ra,rb);
  }
  return {inspect,report,compare};
}
