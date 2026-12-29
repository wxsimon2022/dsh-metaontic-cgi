// Real evidence already passed the existing visual review receipt gate.
// Derive actionable candidates; never rewrite a plan, submit a model task,
// calculate a quality score or imply an observed time is a real cut point.
import {productionDigest} from '../video/spec.js';
import {digest} from '../../providers/seedance/config.js';
const priorities={
  identity:[0,'verify_product_and_replan_source'],appearance:[0,'verify_product_and_replan_source'],
  artifacts:[1,'simplify_observed_event'],creative_execution:[2,'review_creative_and_replan'],effect_relevance:[2,'review_creative_and_replan'],
  reference_art:[2,'review_reference_style_and_replan'],reference_motion:[2,'review_reference_style_and_replan'],reference_hero:[2,'review_reference_style_and_replan'],
  action:[3,'review_motion_and_adjacent_shots'],continuity:[3,'review_motion_and_adjacent_shots'],
  product_appeal:[4,'review_visual_assets'],cinematography:[4,'review_visual_assets'],story:[2,'review_creative_and_replan']
};
export function buildEvidenceRevisionPlan(project,segment,report){
  const design=project.spec.storyboard?.visualDesign;
  if(!design?.productIdea)return undefined;
  const binding=project.spec.keyframeBinding,shots=(project.spec.storyboard?.shots??[]).filter(s=>s.startMs<segment.endMs&&s.endMs>segment.startMs);
  const byId=new Map(shots.map((s,i)=>[s.id,i]));
  const tasks=report.issues.map(issue=>{
    const [rank,strategy]=priorities[issue.dimension]??[5,'review_observed_issue'];
    const focus=[...new Set(issue.plannedShotIds.filter(id=>byId.has(id)))];
    const related=new Set(focus);
    if(strategy==='review_motion_and_adjacent_shots'||strategy==='simplify_observed_event')for(const id of focus){
      const i=byId.get(id);if(i>0)related.add(shots[i-1].id);if(i+1<shots.length)related.add(shots[i+1].id);
    }
    const shotIds=shots.filter(s=>related.has(s.id)).map(s=>s.id);
    const frames=(binding?.frames??[]).filter(f=>shotIds.includes(f.shotId)).map(({boardId,frameId,assetId,version,shotId,role})=>({boardId,frameId,assetId,version,shotId,role}));
    return {priority:rank,dimension:issue.dimension,severity:issue.severity,strategy,focusShotIds:focus,reviewShotIds:shotIds,observations:issue.observation,
      sampledFrames:issue.frames,referenceIds:issue.referenceIds,actualBoundKeyframes:frames,
      requiresSourceReplan:strategy==='verify_product_and_replan_source'&&issue.severity==='major',
      guidance:issue.reviewFocus,requiresNewApproval:true,automaticSubmit:false};
  }).sort((a,b)=>(a.severity==='major'?0:1)-(b.severity==='major'?0:1)||a.priority-b.priority);
  const blockers=tasks.filter(t=>t.requiresSourceReplan);
  return {source:'verified_sample_report',sourceProjectId:binding?.sourceProjectId??project.id,
    ...(binding?.designMaster?{designMaster:binding.designMaster}:{}),
    disposition:blockers.length?'identity_rework_before_delivery':tasks.length?'review_observed_changes':'manual_review_required',
    tasks,unverifiedDimensions:report.uncertainDimensions??[],requiresNewApproval:true,automaticSubmit:false,
    notice:'仅由当前真实抽样报告派生；采样到计划镜头的对应可能偏移，未观察不等于通过。先核对真实商品及明确反馈，必要时重新设计或重绘已绑定候选帧；不自动裁剪、不自动写稿、不转移旧授权、不补拍。'};
}
const original=p=>{const {keyframeBinding,...spec}=p.spec;return productionDigest(spec,p.route);};
// Only the actual execution prompt and compiler-generated diagnostics may
// differ. Do not compare different references, narration, time or source.
export function compilerComparisonSignature(spec,route){
  const {quality,compilerVersion,...rest}=spec;
  const {segments,...plan}=rest.plan;
  return digest({spec:{...rest,plan:{...plan,segments:segments.map(({prompt,...segment})=>segment)}},route});
}
export function compilerPair(a,b){
  return Boolean(a&&b&&!a.spec.keyframeBinding&&!b.spec.keyframeBinding&&
    new Set([a.spec.compilerVersion,b.spec.compilerVersion]).size===2&&
    [a.spec.compilerVersion,b.spec.compilerVersion].every(v=>['seedance-storyboard-v16','seedance-storyboard-v17','seedance-storyboard-v18','seedance-storyboard-v19','seedance-storyboard-v20'].includes(v))&&
    a.binding===b.binding&&compilerComparisonSignature(a.spec,a.route)===compilerComparisonSignature(b.spec,b.route)&&
    a.spec.plan.segments[0]?.prompt!==b.spec.plan.segments[0]?.prompt);
}
export function validateCgiComparison(a,b){
  if(!a||!b||a.id===b.id||a.owner!==b.owner||!a.spec?.storyboard?.visualDesign?.productIdea||!b.spec?.storyboard?.visualDesign?.productIdea||
    !a.spec.quality?.readyForReview||!b.spec.quality?.readyForReview||a.digest!==productionDigest(a.spec,a.route)||b.digest!==productionDigest(b.spec,b.route)||
    a.spec.plan.segments.length!==1||b.spec.plan.segments.length!==1||(!compilerPair(a,b)&&original(a)!==original(b)))
    throw Error('CGI 对照仅接受本会话不同项目、同一已冻结原分镜与渠道规格的单段方案；不把不同商品、脚本、模型或规格当作 A/B');
  const sa=a.spec.plan.segments[0],sb=b.spec.plan.segments[0],ja=a.jobs[sa.id],jb=b.jobs[sb.id];
  if(ja?.state!=='succeeded'||jb?.state!=='succeeded'||!ja.videoUrl||!jb.videoUrl||!ja.taskId||!jb.taskId||ja.taskId===jb.taskId)
    throw Error('需要两个独立、确认成功的真实视频任务');
  return {sa,sb,ja,jb,comparisonKind:compilerPair(a,b)?'compiler_ab':'same_source'};
}
export function compareCgiReports(a,b,ra,rb){
  const {sa,sb,ja,jb,comparisonKind}=validateCgiComparison(a,b);
  if(ra?.status!=='review_available'||rb?.status!=='review_available'||!ra.evidenceId||!rb.evidenceId||ra.evidenceId===rb.evidenceId||
    ra.projectId!==a.id||rb.projectId!==b.id||ra.segmentId!==sa.id||rb.segmentId!==sb.id||!/^([a-f0-9]{64})$/.test(ra.videoHash??'')||!/^([a-f0-9]{64})$/.test(rb.videoHash??'')||!Array.isArray(ra.checks)||!Array.isArray(rb.checks))
    throw Error('两个项目均需先完成真实成片下载与有效的抽样视觉报告');
  const left=new Map(ra.checks.map(c=>[c.dimension,c])),right=new Map(rb.checks.map(c=>[c.dimension,c]));
  const dimensions=[...new Set([...left.keys(),...right.keys()])].map(dimension=>{
    const summarize=c=>c?{status:c.status,observation:c.observation,frames:c.frames,referenceIds:c.referenceIds??[],...(c.severity?{severity:c.severity}:{})}:{status:'unassessed'};
    return {dimension,a:summarize(left.get(dimension)),b:summarize(right.get(dimension))};
  });
  const describe=(p,j,r)=>({projectId:p.id,taskId:j.taskId,mode:p.spec.keyframeBinding?(p.spec.keyframeBinding.designMaster?'visual_master':'keyframe_reference'):'text_storyboard',
    compilerVersion:p.spec.compilerVersion,promptCharacters:p.spec.plan.segments[0].prompt.length,evidenceId:r.evidenceId,frameCount:r.frameCount,reviewModel:r.model,actualDurationMs:r.actualDurationMs,unobservedShotIds:r.unobservedShotIds??[]});
  const paired=dimensions.filter(d=>!['unassessed','uncertain'].includes(d.a.status)&&!['unassessed','uncertain'].includes(d.b.status));
  return {status:'samples_compared',comparisonKind,coverage:{dimensions:dimensions.length,bothObserved:paired.length,unpairedOrUncertain:dimensions.length-paired.length,notice:'只计实际报告证据覆盖，不评审美分数或模型胜率。'},subject:a.spec.creative.request.subject,model:a.route.model,ratio:a.spec.ratio,resolution:a.spec.resolution,
    plannedDurationMs:a.spec.plan.totalDurationMs,generateAudio:a.spec.generateAudio,identicalVideoBytes:ra.videoHash===rb.videoHash,a:describe(a,ja,ra),b:describe(b,jb,rb),dimensions,
    notice:'对照的是两次真实抽样观察，不代表完整运动、音质、真实身份或稳定胜率。模型/样本覆盖不同及随机性可能影响结论；不计算虚构分数、不自动选胜者、不生成或估算费用。'};
}
