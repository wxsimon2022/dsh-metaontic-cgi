// Observations are model interpretations of real sampled frames, not an
// objective image classifier or proof of compliance between samples.
export const VISUAL_DIMENSIONS=Object.freeze({
  appearance:'主体/商品外观、材质和可见结构',
  identity:'与实际绑定身份参考的可见特征对比',
  cinematography:'景别、机位、构图、光色和焦点',
  action:'连续样本中的动作、状态与物理因果',
  continuity:'相邻样本的主体、场景和状态连续性',
  artifacts:'可见形体变异、重影、异常文字及其他画面瑕疵',
  story:'开场、核心表达、画面证据与收束',
});
const guidance={
  appearance:'核对商品档案：形状、表面、材质、内部及当前可见范围；真实身份不清先补对应实物参考，重新编排，不只增加光效。',
  identity:'优先检查已确认资料、选图、作用域和每段身份绑定；必要时完整重新编译，不把通用图当具体实物。',
  cinematography:'对照对应计划镜头，调整景别、机位、主运镜、构图、焦点或光线；同步相邻状态。',
  action:'明确主动作、前后状态和合理物理过程，减少同一镜头的复杂同时动作。',
  continuity:'核对相邻主体、位置、光色及入镜/出镜状态；联合修改相关镜头或重排。',
  artifacts:'降低不必要的复杂动作和视觉特效；核对参考与物理限制，不能凭一次偶发失真认定模型必然失败。',
  story:'对照用户原始传播意图重新判断核心表达、商品出现时点、可见证据及最后主视觉；商品介绍不能只呈现切开/轮转动作或无关风景；存在结构问题则完整重新规划。',
};
const statuses=['issue','uncertain','no_issue_seen'];
const allowed=(value,fields)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>fields.includes(k));
const safeText=text=>typeof text==='string'&&text.trim()&&text.length<=500&&!/https?:\/\/|Bearer\s+[A-Za-z0-9_-]+|base64,/i.test(text);
export const visualChecksSchema={
  type:'array',minItems:7,maxItems:7,items:{type:'object',additionalProperties:false,required:['dimension','status','frameIds','observation'],properties:{
    dimension:{type:'string',enum:Object.keys(VISUAL_DIMENSIONS)},status:{type:'string',enum:statuses},
    severity:{type:'string',enum:['major','minor']},
    frameIds:{type:'array',maxItems:12,items:{type:'string'}},
    referenceIds:{type:'array',maxItems:4,items:{type:'string'}},
    observation:{type:'string',maxLength:500},
  }},
};
export function interpretVisualChecks(receipt,checks){
  if(!Array.isArray(checks)||checks.length!==Object.keys(VISUAL_DIMENSIONS).length)throw Error('须逐项检查七个视觉维度；证据不足标记 uncertain');
  const seen=new Set();
  const frames=new Map(receipt.frames.map(f=>[f.frameId,f]));
  const references=new Map(receipt.references.map(r=>[r.referenceId,r]));
  const reviews=checks.map(check=>{
    if(!allowed(check,['dimension','status','severity','frameIds','referenceIds','observation'])||!Object.hasOwn(VISUAL_DIMENSIONS,check.dimension)||
      seen.has(check.dimension)||!statuses.includes(check.status)||!safeText(check.observation)||!Array.isArray(check.frameIds)||
      check.frameIds.length>12||new Set(check.frameIds).size!==check.frameIds.length||check.frameIds.some(id=>!frames.has(id))||
      (check.status!=='uncertain'&&!check.frameIds.length)||
      (check.status==='issue'?!['major','minor'].includes(check.severity):check.severity!==undefined))throw Error('视觉观察维度、状态、实际帧编号或描述无效');
    seen.add(check.dimension);
    const selected=check.frameIds.map(id=>frames.get(id)).sort((a,b)=>a.timeMs-b.timeMs);
    const referenceIds=check.referenceIds??[];
    if(!Array.isArray(referenceIds)||referenceIds.length>4||new Set(referenceIds).size!==referenceIds.length||referenceIds.some(id=>!references.has(id)))throw Error('观察引用了未实际提供的图片参考');
    if(['action','continuity'].includes(check.dimension)&&check.status!=='uncertain'&&selected.length<2)throw Error('动作或连续性判断至少需要两个不同真实采样帧，证据不足标记 uncertain');
    if(check.dimension==='identity'&&check.status!=='uncertain'&&(!referenceIds.length||!referenceIds.some(id=>references.get(id).identityComparable===true)))throw Error('没有实际身份参考不能判断实物或人物身份一致；只能标记 uncertain 或检查可见外观');
    return {dimension:check.dimension,label:VISUAL_DIMENSIONS[check.dimension],status:check.status,
      ...(check.status==='issue'?{severity:check.severity,reviewFocus:guidance[check.dimension]}:{}),
      observation:check.observation,frames:selected.map(({frameId,timeMs,plannedShotId})=>({frameId,timeMs,plannedShotId})),
      referenceIds,plannedShotIds:[...new Set(selected.map(f=>f.plannedShotId).filter(Boolean))]};
  });
  const issues=reviews.filter(r=>r.status==='issue'),uncertain=reviews.filter(r=>r.status==='uncertain');
  const fullReplan=issues.some(r=>['identity','appearance','story'].includes(r.dimension)&&r.severity==='major');
  return {status:issues.length?'issues_observed':uncertain.length===reviews.length?'inconclusive':'no_issue_seen_in_samples',checks:reviews,issues,uncertainDimensions:uncertain.map(r=>r.dimension),
    affectedShotIds:[...new Set(issues.flatMap(r=>r.plannedShotIds))],
    nextStep:issues.length?(fullReplan?'review_identity_or_story_then_replan':'review_targeted_shots'):'manual_review_before_delivery',
    notice:'由当前同一 Agent 对实际抽样帧进行视觉判断；不是逐帧视频理解、实物鉴定、声音审核或质量保证。采样时点是真实画面时间，关联镜头为计划区间，未证明模型实际剪辑切点。仅记录建议，不自动修改、重拍、提交或支付。'};
}
