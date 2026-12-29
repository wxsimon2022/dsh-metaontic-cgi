// Production design is a contract for the existing single director, not a 3D
// renderer or a classifier of natural-language creativity. References are
// derived from the already-validated storyboard, never invented by this module.
export const PEAK_TARGETS=Object.freeze(['product_body','product_feature','product_medium','product_use','environment']);
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
const labels={product_body:'商品本体',product_feature:'商品可见特征',product_medium:'已知商品材质/内容物',product_use:'已知使用过程',environment:'创意环境'};
const generic=/^(?:高级感|大片感|真实质感|产品质感|真实材质|高级布光|电影感|简洁背景|高级构图|视觉高潮|高级光影|商品展示|产品展示|视觉冲击|自然|漂亮|悬浮|旋转|光效|特效)$/u;
const concrete=v=>compact(v).length>=6&&!generic.test(compact(v));
const targets={
 product_motion:['product_body'],feature_reveal:['product_body','product_feature'],
 interior_reveal:['product_feature','product_medium'],use_reveal:['product_use'],
 sensory_reveal:['product_feature','product_medium'],context_metaphor:['environment'],
};
export const allowedPeakTargets=type=>Object.hasOwn(targets,type)?[...targets[type]]:[];
export const peakTargetLabel=target=>labels[target];
export function productReferenceCoverage(story,subject,idea){
  const byRef=new Map(story.references.map(r=>[r.id,r]));
  const refs=subject.referenceIds.map(id=>byRef.get(id)).filter(r=>r?.role==='reference_image'&&
    ['user_provided','user_confirmed'].includes(r.source)&&['product_exterior','product_interior','product_full'].includes(r.scope));
  const exterior=refs.filter(r=>['product_exterior','product_full'].includes(r.scope)).map(r=>r.id);
  const interior=refs.filter(r=>['product_interior','product_full'].includes(r.scope)).map(r=>r.id);
  const featureIds=idea.feature.aspect==='interior'?interior:idea.feature.aspect==='exterior'?exterior:idea.feature.aspect==='material'?refs.map(r=>r.id):[];
  return {mode:refs.length?'reference_bound':subject.knowledge?.status==='illustrative'?'illustrative':'documented_text',
    exterior,interior,featureIds,attachmentReferenceIds:refs.filter(r=>r.attachmentId).map(r=>r.id),
    declaredUrlIds:refs.filter(r=>r.url).map(r=>r.id)};
}
export function assessCgiProductionDesign(story,brief,add){
  const d=story.visualDesign,idea=d?.productIdea,p=d?.productionDesign;
  if(!idea||d.approach!=='cgi_tvc'||!brief.visualDirection.commercialDesignRequired)return null;
  const subject=story.visualBible.subjects.find(s=>s.id===idea.subjectId&&s.kind==='product');
  if(!subject)return null; // existing productIdea error
  const references=productReferenceCoverage(story,subject,idea);
  const climax=story.shots.find(s=>s.id===d.climaxShotId),hero=story.shots.find(s=>s.id===d.heroShotId),first=story.shots[0];
  const proof=story.shots.find(s=>s.id===idea.proofShotId);
  const shotIds=[...new Set([first.id,proof.id,climax.id,hero.id])];
  if(!references.exterior.length)
    add('CGI_EXTERIOR_ANCHOR_MISSING','warning','没有绑定该商品的整品外观图，不能保证特定实物造型。','优先让用户提供实物整品照片；已授权示意或有可靠文字事实时可继续，明确 AI 示意及风险，不自动搜图作身份参考。',shotIds);
  if(idea.feature.aspect==='interior'&&!references.interior.length)
    add('CGI_INTERIOR_ANCHOR_MISSING','warning','内部高潮只有文字依据，没有实际切面/结构图片。','推荐补对应真实切面/内部图；无图仍只可按已验证文字事实示意，不能承诺实物还原。',[climax.id]);
  if(!p){
    add('CGI_PRODUCTION_DESIGN_MISSING','error','缺少可执行的 CGI 美术和高潮状态设计。','补齐 visualDesign.productionDesign：材质响应、具体布光、空间和道具约束、开场构图、高潮载体与三阶段商品状态、结尾构图。',shotIds);
    return {designed:false,references};
  }
  if(!Object.values(p.art).every(concrete)||![p.openingImage,p.heroComposition,p.peak.start,p.peak.turn,p.peak.end].every(concrete))
    add('CGI_PRODUCTION_GENERIC','error','美术、开场、高潮三阶段或结尾仍是通用形容词。','描述能直接画出来的光线位置、真实材质反射、主体与空间关系、三阶段可见状态和末镜位置。',shotIds);
  if(!allowedPeakTargets(idea.climaxType).includes(p.peak.target))
    add('CGI_PEAK_TARGET_MISMATCH','error','高潮的实际变化载体与商品创意类别不一致。','商品本体、特征、已知内容物或使用过程应承担主变化；只有明确抽象创意允许环境承担。',[climax.id]);
  const states=[p.peak.start,p.peak.turn,p.peak.end].map(compact);
  if(new Set(states).size!==3)
    add('CGI_PEAK_NO_PROGRESS','error','高潮的三个商品画面状态没有形成新的可见变化。','起始、关键转折、最终揭示分别写真实可见状态。避免只写同一商品悬浮/回落及背景亮度变化。',[climax.id]);
  if(compact(p.peak.start)!==compact(climax.entryState)||compact(p.peak.end)!==compact(climax.exitState))
    add('CGI_PEAK_STATE_CONFLICT','error','高潮三阶段的起止状态与该镜头入/出镜状态不一致。','peak.start 与 climax 镜头 entryState 原样一致，peak.end 与 exitState 原样一致；在 peak.turn 描述中间真正发生的商品变化。',[climax.id]);
  const effect=d.effects.find(e=>e.shotId===climax.id);
  const prior=d.effects.filter(e=>e.shotId!==climax.id&&story.shots.find(s=>s.id===e.shotId).startMs<climax.startMs);
  if(idea.climaxType!=='context_metaphor'&&effect?.technique==='suspension'&&prior.some(e=>e.technique==='suspension'))
    add('CGI_PEAK_REPEATED_SUSPENSION','error','开场已经使用悬浮，高潮又以悬浮/落位作为唯一商品事件，缺少独立的产品信息增量。','保留一次悬浮即可。高潮改为已知材质、轮廓尺度、结构或真实使用的动态揭示；不引入未经证实的内部、液体或功能。',[climax.id]);
  if(idea.climaxType!=='context_metaphor'&&climax.endMs-climax.startMs<1500)
    add('CGI_PEAK_EXECUTION_SHORT','error','高潮不足1.5秒，不适合安排清楚可读的三阶段动态。','减少前置摆拍或简化动作，重新分配已有时长，不自动增加生成请求。',[climax.id]);
  if(compact(p.openingImage)===compact(p.heroComposition))
    add('CGI_HERO_REPEATED_OPENING','error','开场和结尾构图描述完全相同，缺少广告记忆变化。','让结尾保留高潮带来的新信息或更清楚的商品角度，不只是返回开场。',[first.id,hero.id]);
  return {designed:true,references,climaxShotId:climax.id,peakTarget:p.peak.target,peakStates:p.peak,
    notice:'参考范围由现有身份绑定推导，不是图片鉴定；三阶段与美术门禁检查规划，不能保证 Seedance 执行。'};
}
