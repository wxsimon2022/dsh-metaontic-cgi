import {commercialReview} from './commercial-review.js';
import {assessCommercialSamples} from './commercial-direction.js';
// Observations are model interpretations of real sampled frames, not an
// objective image classifier or proof of compliance between samples.
import {STYLE_LABELS} from './reference-style.js';
export const VISUAL_DIMENSIONS=Object.freeze({
  appearance:'主体/商品外观、材质和可见结构',
  identity:'与实际绑定身份参考的可见特征对比',
  cinematography:'景别、机位、构图、光色和焦点',
  action:'连续样本中的动作、状态与物理因果',
  continuity:'相邻样本的主体、场景和状态连续性',
  artifacts:'可见形体变异、重影、异常文字及其他画面瑕疵',
  story:'开场、核心表达、画面证据与收束',
});
export const CGI_VISUAL_DIMENSIONS=Object.freeze({
  creative_execution:'已规划 CGI 创意、动态高潮和最终视觉结果的样本证据',
  product_appeal:'商品真实材质、外形辨识及可见感官/使用吸引力',
  effect_relevance:'特效是否服务核心商品可见特征而非背景装饰',
});
export const requiredVisualDimensions=(productIdea=false,referenceStyle=null)=>({...VISUAL_DIMENSIONS,...(productIdea?CGI_VISUAL_DIMENSIONS:{}),...(referenceStyle?.dimensions??{})});
const guidance={
  reference_art:'核对冻结参考原则与原创美术锁定，重做光色、空间、材质或图形关系，不更改真实商品身份。',
  reference_motion:'核对参考节奏、可见事件、尺度/转场与实际不同时间样本；优先重排视觉阶段、简化主动作或调整景别，不自动补拍。',
  reference_hero:'核对实际收尾的商品主视觉、构图焦点和画面结果，必要时调整原创高潮及最终构图。',
  appearance:'核对商品档案：形状、表面、材质、内部及当前可见范围；真实身份不清先补对应实物参考，重新编排，不只增加光效。',
  identity:'优先检查已确认资料、选图、作用域和每段身份绑定；必要时完整重新编译，不把通用图当具体实物。',
  cinematography:'对照对应计划镜头，调整景别、机位、主运镜、构图、焦点或光线；同步相邻状态。',
  action:'明确主动作、前后状态和合理物理过程，减少同一镜头的复杂同时动作。',
  continuity:'核对相邻主体、位置、光色及入镜/出镜状态；联合修改相关镜头或重排。',
  artifacts:'降低不必要的复杂动作和视觉特效；核对参考与物理限制，不能凭一次偶发失真认定模型必然失败。',
  creative_execution:'比较已冻结 productIdea、productionDesign 的高潮三阶段、motionDesign 动态事件、转场/尺度和主视觉目标与多个真实抽样时点；若实际偏离，区分创意规划和执行差异，先提出完整重编或受控重拍建议。',
  product_appeal:'优先修订美术材质光学响应、具体布光、真实产品特征和证据镜头；食品关注实际可见新鲜、果肉、表面或液体状态（不声称口味），数码/汽车/美妆关注可见功能结构与材质，不编造内部、功效或实际体验。',
  effect_relevance:'检查效果是否揭示同一商品卖点、形成实际视觉事件；若只见光环、粒子、背景装饰及普通微距，重做产品创意机制而非增加更多特效。',
  story:'对照用户原始传播意图重新判断核心表达、商品出现时点、可见证据及最后主视觉；商品介绍不能只呈现切开/轮转动作或无关风景；存在结构问题则完整重新规划。',
};
// Priority weights are editorial priorities, not measured quality percentages.
const cgiPriorities=Object.freeze([
  ['商品真实性与一致性',25,['appearance','identity','artifacts']],
  ['商业创意与商品关联',20,['creative_execution','effect_relevance']],
  ['CGI 动态设计',15,['action']],
  ['材质、光影与美术',15,['cinematography','product_appeal']],
  ['镜头连续性',10,['continuity']],
  ['视觉叙事与主视觉',10,['story']],
  ['声音与声画配合',5,[]]
]);
function cgiAudit(reviews){
  const priorities=cgiPriorities.map(([label,weight,dimensions])=>{
    const relevant=reviews.filter(r=>dimensions.includes(r.dimension));
    const status=!relevant.length?'unassessed':relevant.some(r=>r.status==='issue')?'issue':relevant.some(r=>r.status==='uncertain')?'uncertain':'no_issue_seen_in_samples';
    return {label,weight,dimensions,status};
  });
  const identityBlocker=reviews.some(r=>['appearance','identity'].includes(r.dimension)&&r.status==='issue'&&r.severity==='major');
  return {priorities,identityBlocker,disposition:identityBlocker?'identity_rework_required':reviews.some(r=>r.status==='issue')?'review_observed_issues':'manual_review_required',
    notice:'权重仅用于整改优先级，未计算质量总分；静帧不能检查声音、完整事件或证明商品真实，无实际身份参考时不能验收实物一致性。'};
}
const statuses=['issue','uncertain','no_issue_seen'];
const allowed=(value,fields)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>fields.includes(k));
const safeText=text=>typeof text==='string'&&text.trim()&&text.length<=500&&!/https?:\/\/|Bearer\s+[A-Za-z0-9_-]+|base64,/i.test(text);
export const visualChecksSchema={
  type:'array',minItems:7,maxItems:13,items:{type:'object',additionalProperties:false,required:['dimension','status','frameIds','observation'],properties:{
    dimension:{type:'string',enum:[...Object.keys(requiredVisualDimensions(true)),...Object.keys(STYLE_LABELS)]},status:{type:'string',enum:statuses},
    severity:{type:'string',enum:['major','minor']},
    frameIds:{type:'array',maxItems:12,items:{type:'string'}},
    referenceIds:{type:'array',maxItems:4,items:{type:'string'}},
    observation:{type:'string',maxLength:500},
  }},
};
export function interpretVisualChecks(receipt,checks,{productIdea=false,referenceStyle=null,shotIds=null,commercial=null}={}){
  const dimensions=requiredVisualDimensions(productIdea,referenceStyle);
  if(!Array.isArray(checks)||checks.length!==Object.keys(dimensions).length)throw Error('须逐项检查 '+Object.keys(dimensions).length+' 个视觉维度；证据不足标记 uncertain');
  const seen=new Set();
  const frames=new Map(receipt.frames.map(f=>[f.frameId,f]));
  const references=new Map(receipt.references.map(r=>[r.referenceId,r]));
  const reviews=checks.map(check=>{
    if(!allowed(check,['dimension','status','severity','frameIds','referenceIds','observation'])||!Object.hasOwn(dimensions,check.dimension)||
      seen.has(check.dimension)||!statuses.includes(check.status)||!safeText(check.observation)||!Array.isArray(check.frameIds)||
      check.frameIds.length>12||new Set(check.frameIds).size!==check.frameIds.length||check.frameIds.some(id=>!frames.has(id))||
      (check.status!=='uncertain'&&!check.frameIds.length)||
      (check.status==='issue'?!['major','minor'].includes(check.severity):check.severity!==undefined))throw Error('视觉观察维度、状态、实际帧编号或描述无效');
    seen.add(check.dimension);
    const selected=check.frameIds.map(id=>frames.get(id)).sort((a,b)=>a.timeMs-b.timeMs);
    const referenceIds=check.referenceIds??[];
    if(!Array.isArray(referenceIds)||referenceIds.length>4||new Set(referenceIds).size!==referenceIds.length||referenceIds.some(id=>!references.has(id)))throw Error('观察引用了未实际提供的图片参考');
    if(['action','continuity','creative_execution','effect_relevance'].includes(check.dimension)&&check.status!=='uncertain'&&selected.length<2)throw Error('动作、连续性或 CGI 创意/特效判断至少需要两个不同真实采样帧，证据不足标记 uncertain');
    if(Object.hasOwn(STYLE_LABELS,check.dimension)&&check.status!=='uncertain'){
      const targetIds=new Set(referenceStyle?.groups[check.dimension]?.flatMap(x=>x.shotIds)??[]);
      const relevant=selected.filter(f=>targetIds.has(f.plannedShotId));
      if(relevant.length<(check.dimension==='reference_motion'?2:1))
        throw Error('参考风格判断需引用对应计划镜头的真实样本，动态至少两帧；证据不足标记 uncertain');
      if(check.status==='no_issue_seen'&&referenceStyle.groups[check.dimension].some(a=>!relevant.some(f=>a.shotIds.includes(f.plannedShotId))))
        throw Error('参考风格未覆盖本段所有对应手法的实际样本；证据不足标记 uncertain');
    }
    if(check.dimension==='identity'&&check.status!=='uncertain'&&(!referenceIds.length||!referenceIds.some(id=>references.get(id).identityComparable===true)))throw Error('没有实际身份参考不能判断实物或人物身份一致；只能标记 uncertain 或检查可见外观');
    return {dimension:check.dimension,label:dimensions[check.dimension],status:check.status,
      ...(check.status==='issue'?{severity:check.severity,reviewFocus:guidance[check.dimension]}:{}),
      observation:check.observation,frames:selected.map(({frameId,timeMs,plannedShotId})=>({frameId,timeMs,plannedShotId})),
      referenceIds,plannedShotIds:[...new Set(selected.map(f=>f.plannedShotId).filter(Boolean))]};
  });
  const planned=shotIds??[...new Set(receipt.frames.map(f=>f.plannedShotId).filter(Boolean))];
  const coverage=productIdea?planned.map(shotId=>{
    const cited=reviews.filter(r=>r.status!=='uncertain'&&r.plannedShotIds.includes(shotId));
    const sampled=receipt.frames.some(f=>f.plannedShotId===shotId);
    const covered=cited.some(r=>['story','creative_execution','product_appeal','effect_relevance'].includes(r.dimension));
    return {shotId,sampled,covered,dimensions:cited.map(r=>r.dimension),
      ...(!covered?{nextStep:sampled?'补查本镜实际画面并引用对应帧':'补采本镜或人工查看原视频'}:{})};
  }):[];
  const commercialChecks=commercial?assessCommercialSamples(commercial,planned,reviews):[];
  const missingShotIds=[...new Set([...coverage.filter(x=>!x.covered),...commercialChecks.filter(x=>x.status==='insufficient')].map(x=>x.shotId))];
  const issues=reviews.filter(r=>r.status==='issue'),uncertain=reviews.filter(r=>r.status==='uncertain');
  const fullReplan=issues.some(r=>['identity','appearance','story','creative_execution','product_appeal','effect_relevance','reference_art','reference_motion','reference_hero'].includes(r.dimension)&&r.severity==='major');
  const styleChecks=reviews.filter(r=>Object.hasOwn(STYLE_LABELS,r.dimension));
  const styleAudit=referenceStyle?{profileId:referenceStyle.profileId,checks:styleChecks.map(r=>r.dimension),
    status:styleChecks.some(r=>r.status==='issue')?'style_deviation_observed':styleChecks.some(r=>r.status==='uncertain')||referenceStyle.uncertainTechniques.length?'inconclusive':'no_style_issue_seen_in_samples',
    uncertainTechniques:referenceStyle.uncertainTechniques,
    notice:'仅对照冻结的抽样风格原则与当前成片样本，非原片逐帧相似度、完整运动或音频验收。'}:null;
  const editorial=productIdea&&commercial?.version===9?commercialReview(reviews,missingShotIds,commercial.decision):null;
  return {...(editorial?{commercialReview:editorial}:{}),...(styleAudit?{referenceStyleAudit:styleAudit}:{}),...(productIdea?{cgiAudit:cgiAudit(reviews),coverage,missingShotIds,...(commercial?{commercialChecks}:{})}:{}),status:issues.length?'issues_observed':editorial?.status==='insufficient'||missingShotIds.length||uncertain.length===reviews.length?'inconclusive':'no_issue_seen_in_samples',checks:reviews,issues,uncertainDimensions:uncertain.map(r=>r.dimension),
    affectedShotIds:[...new Set(issues.flatMap(r=>r.plannedShotIds))],
    nextStep:issues.length?(fullReplan?'review_identity_or_story_then_replan':'review_targeted_shots'):missingShotIds.length?'review_missing_shots':'manual_review_before_delivery',
    notice:'由当前同一 Agent 对实际抽样帧进行视觉判断；不是逐帧视频理解、实物鉴定、声音审核或质量保证。采样时点是真实画面时间，关联镜头为计划区间，未证明模型实际剪辑切点。仅记录建议，不自动修改、重拍、提交或支付。'};
}
