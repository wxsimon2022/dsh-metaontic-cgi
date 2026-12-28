// Map supplied observations onto planned shot windows. Does not read or inspect
// video bytes, prove timing/model behavior, mutate the project, or request a rerun.
export const FEEDBACK_GUIDANCE=Object.freeze({
  hook:'核对开场注意力与主体出现时点；大片缺少地域/品牌叙事时重做创意概念与镜头证据，而非只换运镜。',
  pacing:'核对每镜信息量与时长，压缩重复镜头或重新编排全片节奏。',
  subject_motion:'对照主体运动、实际可见变化及入镜/出镜状态，设计明确动作阶段。',
  transition:'核对相邻镜头的连接依据和状态因果，必要时重编受影响镜头。',
  realism:'核对商品形态、表面、材质、切面和场景依据及动作因果；若实物档案或参考有误，应完整重新设计，而不是只改运镜。',
  creative_execution:'对照已冻结商品创意和高潮事件，区分方案本身薄弱与模型执行差异；缺少产品机制时完整重编，不能只改运镜。',
  effect_relevance:'核对特效如何转译真实商品特征；删掉无意义光环、粒子或装饰构图，重做产品事件与英雄镜头。',
  product_appeal:'核对商品真实性档案、实物参考、材质/成品状态与主视觉；减少塑料光泽、夸张水滴及虚构卖点。',
  identity:'核对真实素材及角色/产品外观档案，不能凭文字承诺生成一致性。',
  cinematography:'核对景别、机位、主运镜、构图、焦点与可见目标是否协调。',
  art_direction:'核对全片统一美术、背景空间、主补光、色彩和真实材质；局部构图问题优先检查对应关键帧，全片风格问题重新选择创意。',
  reference_style:'核对已实际分析的参考技法与原创新设计，明确缺失的视觉规律；不能照搬参考片主体或品牌。',
  pronunciation:'按用户实际听到的错字、商品名/地名和原始台词核对发音；冻结正确读音词条并重新编排，不能假称已听审或自动进行付费重拍。',
  sound:'仅基于用户报告核对原始台词、声画时序、环境声；没有实闻证据不判断音质。',
  other:'核对用户目标与相应镜头的具体可见结果，再决定局部或完整改稿。',
});
// Candidate revision paths from user reports, not automatic diagnoses or edits.
function revisionCandidate(project,observation){
  const category=observation.category,binding=project.spec.keyframeBinding;
  const shotIds=observation.plannedShots.map(s=>s.shotId);
  const targetFrames=(binding?.frames??[]).filter(f=>shotIds.includes(f.shotId)).map(f=>({shotId:f.shotId,boardId:f.boardId,frameId:f.frameId,assetId:f.assetId,version:f.version}));
  let strategy='review_targeted_shots';
  if(['identity','realism'].includes(category))strategy='verify_product_and_replan_source';
  else if(['creative_execution','effect_relevance','reference_style'].includes(category))strategy='review_creative_and_replan';
  else if(['pacing','transition','subject_motion','hook'].includes(category))strategy='review_timeline_and_adjacent_shots';
  else if(['sound','pronunciation'].includes(category))strategy='review_sound_plan';
  else if(targetFrames.length&&['product_appeal','cinematography','art_direction'].includes(category))strategy='review_bound_keyframes';
  return {strategy,sourceProjectId:binding?.sourceProjectId??project.id,shotIds,targetFrames,
    ...(binding?.designMaster?{designMaster:binding.designMaster}:{}),requiresNewApproval:true,automaticSubmit:false,
    notice:'候选整改方向，先用真实成片证据或用户确认区分局部与全片问题。保持未修改的原规格；换母版须重新选图并审核，不能将静态改图当作重新剪辑视频。'};
}
const fields=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
export function mapResultFeedback(project,input){
  if(!fields(input,['projectId','segmentId','observations'])||input.projectId!==project.id)throw Error('成片反馈参数无效');
  const segment=project.spec.plan.segments.find(s=>s.id===input.segmentId);
  if(!segment)throw Error('生成段不存在');
  const job=project.jobs[input.segmentId];
  if(job?.state!=='succeeded'||!job.videoUrl)throw Error('该段尚无确认成功的结果，不能关联成片反馈');
  if(!Array.isArray(input.observations)||!input.observations.length||input.observations.length>20)throw Error('反馈需提供1–20条用户实际描述');
  const durationMs=segment.endMs-segment.startMs;
  const source=project.spec.storyboard?.shots??project.spec.plan.shots;
  const shots=source.filter(s=>s.startMs<segment.endMs&&s.endMs>segment.startMs);
  const observations=input.observations.map(o=>{
    if(!fields(o,['startMs','endMs','category','description'])||!Number.isSafeInteger(o.startMs)||!Number.isSafeInteger(o.endMs)||o.startMs<0||o.endMs<=o.startMs||o.endMs>durationMs||
      typeof o.category!=='string'||!Object.hasOwn(FEEDBACK_GUIDANCE,o.category)||typeof o.description!=='string'||!o.description.trim()||o.description.length>500||
      /https?:\/\/|Bearer\s+[A-Za-z0-9_-]+/i.test(o.description))throw Error('反馈必须使用本段0秒起的合法时间区间、问题类型与描述，不传 URL 或密钥');
    const start=segment.startMs+o.startMs,end=segment.startMs+o.endMs;
    const matches=shots.filter(s=>s.startMs<end&&s.endMs>start).map(s=>({
      shotId:s.id,plannedStartMs:s.startMs-segment.startMs,plannedEndMs:s.endMs-segment.startMs,purpose:s.purpose,
      ...(s.action?{plannedAction:s.action}:{}),...(s.beat?{plannedBeat:s.beat}:{}),
    }));
    const mapped={...o,plannedShots:matches,reviewFocus:FEEDBACK_GUIDANCE[o.category]};
    return {...mapped,revisionCandidate:revisionCandidate(project,mapped)};
  });
  return {projectId:project.id,segmentId:segment.id,durationMs,source:'user_report',observations,
    affectedShotIds:[...new Set(observations.flatMap(o=>o.plannedShots.map(s=>s.shotId)))],
    notice:'仅按用户提供的反馈时间与计划时间轴匹配；实际模型剪辑时点可能偏移。本工具未读取或理解视频、未保存改稿、未调用渠道。单镜设计可预览局部修改；时序或主题变化应完整重新规划，一切重拍须另行审核与付费确认。'};
}
