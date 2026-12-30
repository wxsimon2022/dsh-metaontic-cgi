// Product-led creative contract. This is a structural, explainable gate, not
// image recognition, semantic ad scoring or an assertion that Seedance obeys.
export const IDEA_FEATURE_ASPECTS=Object.freeze(['exterior','material','interior','usage']);
export const IDEA_BASES=Object.freeze(['known_feature','illustrative']);
export const IDEA_CLIMAX_TYPES=Object.freeze(['product_motion','feature_reveal','interior_reveal','use_reveal','sensory_reveal','context_metaphor']);
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
const role=(shot,r)=>shot?.beat?.roles?.includes(r)===true;
const generic=/^(?:高级感|科技感|食欲感|真实感|视觉高潮|视觉冲击|震撼|大片感|好看|商品展示|展示产品|产品卖点|突出卖点|产品特征|质感|高端|保持一致|体现品质|光效|动态效果|美术效果|产品轮廓|商业感)$/iu;
const externalOnly=new Set(['geometric_motion','particles','graphic_motion','light_reveal']);
const abstractRequest=request=>{
  const stated=[request.goal,request.style].filter(Boolean).join('；');
  const motif=/光环|光轨|光圈|几何|抽象|图形动效|粒子艺术|abstract|graphic[s]?\b/iu;
  return motif.test(stated)&&![stated,...(request.constraints??[])].some(v=>/(?:不要|禁止|避免|不用|不使用|拒绝|无需|without|no)\s*[^，。；、！？,;!?]{0,8}(?:光环|光轨|光圈|几何|抽象|图形动效|粒子艺术|abstract|graphic)/iu.test(v));
};
export function matchesProductName(name,request){
  const origin=compact(request.origin);
  const canonical=value=>{const v=compact(value);return origin&&v.startsWith(origin)?v.slice(origin.length):v;};
  return canonical(name)===canonical(request.subject);
}
export function revealSupported(type,feature,known){
  if(!['interior_reveal','use_reveal','sensory_reveal'].includes(type))return true;
  return feature.basis==='known_feature'&&known&&
    (type==='sensory_reveal'||feature.aspect===(type==='use_reveal'?'usage':'interior'));
}
export function assessProductIdea(story,brief,direction,add){
  const d=story.visualDesign,idea=d?.productIdea,focus=new Set(story.editorial?.focusSubjectIds??[]);
  const visible=new Set(story.shots.flatMap(s=>s.subjectIds));
  const products=story.visualBible.subjects.filter(s=>s.kind==='product'&&visible.has(s.id));
  // Product-led CGI applies to the actual advertised product, not incidental
  // props in natural storytelling, regional environment films without goods,
  // or requested non-commercial introductions.
  const required=direction.commercialDesignRequired&&products.length>0;
  if(!d)return null; // existing VISUAL_DESIGN_MISSING explains the root error
  if(!idea){
    if(required)add('CGI_PRODUCT_IDEA_MISSING','error','缺少以商品特点为起点的创意方案，摄影和特效不能代替产品卖点。','填写 visualDesign.productIdea：核心商品、已核实可见特征（或明确示意）、证据镜头、特效机制、高潮类型及实际可见结果、结尾商品记忆图像。');
    return required?{required:true,designed:false}:null;
  }
  const byShot=new Map(story.shots.map(s=>[s.id,s]));
  const subject=products.find(p=>p.id===idea.subjectId);
  const proof=byShot.get(idea.proofShotId),climax=byShot.get(d.climaxShotId),hero=byShot.get(d.heroShotId);
  const effect=d.effects.find(e=>e.shotId===d.climaxShotId);
  const ids=[...new Set([idea.proofShotId,d.climaxShotId,d.heroShotId])];
  const onScreen=shot=>shot?.subjectIds.includes(idea.subjectId);
  if(!subject||!focus.has(idea.subjectId)){
    add('CGI_IDEA_SUBJECT','error','创意所选商品不是真正可见且核心传播的主体。','绑定 editorial.focusSubjectIds 中实际存在的商品；不能以光环、包装装饰或其他物体代替。',ids);
  }
  if(required&&subject&&!matchesProductName(subject.name,brief.request))
    add('CGI_IDEA_IDENTITY_MISMATCH','error','核心商品「'+subject.name+'」与用户明确商品「'+brief.request.subject+'」不一致。','核心档案使用用户原商品名称（可省略用户明确单列的产地），通用类名、别名或替代商品需先明确为同一对象；重建当前商品外观、参考和创意。',ids);
  if(!role(proof,'evidence')||!onScreen(proof)||!onScreen(climax)||!onScreen(hero)||proof.startMs>climax.startMs)
    add('CGI_IDEA_PROOF_CHAIN','error','商品的可见证据、高潮和最终主视觉没有连成同一商品链，或证据晚于高潮。','证据镜头明确呈现该商品并承担 evidence；高潮和末镜均出现同一商品。证据可与高潮共镜，不必额外增加切镜。',ids);
  if(story.campaign&&!story.campaign.evidence.some(e=>e.shotId===idea.proofShotId&&e.kind!=='origin_context'))
    add('CGI_IDEA_CAMPAIGN_LINK','error','商品创意证据未关联传播方案中的可见证据。','让 campaign.evidence 指向相同证据镜头，不能仅用产地或背景说明产品。',[idea.proofShotId]);
  const feature=idea.feature;
  const facts=subject?.knowledge?.facts??[];
  const known=facts.some(f=>f.aspect===feature.aspect&&f.statement===feature.statement);
  if(feature.basis==='known_feature'&&!known)
    add('CGI_IDEA_UNGROUNDED','error','创意锚点不对应当前商品认知档案里的同一可见事实。','从此商品 knowledge.facts 原样选择 statement 与 aspect；不能把甜度、功效、内部结构等猜测冒充事实。',ids);
  if(feature.basis==='illustrative'){
    if(subject?.knowledge?.status!=='illustrative'||!['exterior','material'].includes(feature.aspect)||feature.statement!==subject?.appearance)
      add('CGI_IDEA_ILLUSTRATION_SCOPE','error','创意示意超出了已声明的商品外观范围。','示意仅限标记 illustrative 的商品及其 appearance 原文、外观/材质；具体商品生成前通过实际宿主弹窗确认示意风险。不凭示意切开或演示功效。',ids);
  }
  if([feature.statement,idea.mechanism,idea.climaxResult,idea.heroResult].some(v=>compact(v).length<4||generic.test(compact(v)))||
      compact(idea.climaxResult)===compact(idea.heroResult))
    add('CGI_IDEA_GENERIC','error','创意只写通用形容词或高潮与结尾无信息差。','具体说明可见产品特征如何产生动态事件、高潮出现什么新画面、末镜观众记住什么；不得只写光效、质感或高级感。',ids);
  const unsupported=!revealSupported(idea.climaxType,feature,known);
  if(unsupported&&idea.climaxType!=='sensory_reveal')
    add('CGI_IDEA_REVEAL_UNSUPPORTED','error','高潮涉及内部/使用结果，却没有相应内部或使用事实。','先取得真实切面/内部或用法依据；否则用已知外观、独特材质、可信产品运动，不编造结构或功效。',[d.climaxShotId]);
  if(idea.climaxType==='sensory_reveal'&&unsupported)
    add('CGI_IDEA_REVEAL_UNSUPPORTED','error','感官高潮缺少实际产品特征依据。','以已知食品状态、真实表面/果肉/液体等可见特征设计；未知内部或液体不生成。',[d.climaxShotId]);
  const abstractAllowed=d.approach!=='cgi_tvc'||abstractRequest(brief.request);
  if(idea.climaxType==='context_metaphor'&&!abstractAllowed)
    add('CGI_IDEA_DECORATIVE_CLIMAX','error','纯商品 CGI 默认不能只把光环、粒子或背景几何聚合作为高潮。','将峰值变成商品自身的空间运动、可见结构/材质揭示、真实感官或使用证据；明确要求抽象视觉时才采用有商品关联的环境隐喻。',[d.climaxShotId]);
  // An external graphic may support a physical product event, but cannot pass
  // as one if the plan declares environment-only motion and no product event.
  if(effectOnly(idea.climaxType,effect?.technique,climax.beat?.subjectMotion,d.approach,brief.request))
    add('CGI_IDEA_EFFECT_ONLY','error','高潮主要变化仍发生在装饰/背景，未落实商品动作或揭示。','将商品状态或特征的可见变化写入 climax 镜头 action、beat、入/出镜和主效果；若只有环境抽象动效，不冒充产品动作。',[d.climaxShotId]);
  const duration=story.shots.at(-1).endMs;
  if(d.approach==='cgi_tvc'&&duration>=4000&&duration<=15000){
    const passiveMs=story.shots.filter(s=>s.id!==d.heroShotId&&(s.beat?.subjectMotion==='still'||['macro','extreme_close'].includes(s.camera.size)&&
      !d.effects.some(e=>e.shotId===s.id&&!['material_reveal','light_reveal','sensory_action'].includes(e.technique)))).reduce((n,s)=>n+s.endMs-s.startMs,0);
    const deliberate=brief.request.constraints.some(x=>/长(?:时间|镜头)?(?:静止|定格|停留)|慢节奏|极简|一镜到底|长镜头|slow.paced|minimal|single.take/iu.test(x))||/慢节奏|极简|一镜到底|长镜头|slow.paced|minimal|single.take/iu.test(brief.request.style??'');
    const heroMs=hero.endMs-hero.startMs;
    const openingClimaxBudget=story.shots.filter(s=>s.id!==d.heroShotId&&s.startMs<climax.startMs&&s.beat?.subjectMotion==='still').reduce((n,s)=>n+s.endMs-s.startMs,0);
    if(!deliberate&&duration>=8000&&heroMs>duration*.32&&d.heroHoldMs>duration*.25)
      add('CGI_HERO_HOLD_EXCESS','error','短广告结尾静态留停预算过长，挤压高潮和商品信息。','8–15秒快速商品广告结束通常只需1–2秒稳定停留；缩短明确 heroHoldMs 或末镜，用腾出的时间表现产品动作与可见特征。用户明确偏好长停留时可保留。',[hero.id]);
    if(!deliberate&&duration>=8000&&openingClimaxBudget>duration*.25)
      add('CGI_PRE_PEAK_STATIC','error','高潮前大段时间静止，缺少实际商品视觉推进。','不要长时间等商品悬浮或摆拍；让主体进入、接触、真实特征揭示或明确改变空间状态，高潮前形成可读因果。');
    if(passiveMs>duration*.4)add('CGI_IDEA_PASSIVE_BUDGET','warning','静物及普通微距占比超过40%，可能挤压产品动作与高潮。','减少重复纹理和摆拍；保留真实证据时间，把更多时间交给可读的商品事件。');
    if(climax.startMs>duration*.7||climax.endMs-climax.startMs<1000)
      add('CGI_IDEA_CLIMAX_BUDGET','warning','高潮开始过晚或计划不足1秒，商品视觉事件可能不易理解。','提前建立事件、给明确开始/结束状态和收束时间，不为了满足节奏自动增加付费生成。',[d.climaxShotId]);
  }
  return {required,designed:true,subjectId:idea.subjectId,feature,proofShotId:idea.proofShotId,climaxShotId:d.climaxShotId,climaxType:idea.climaxType,heroShotId:d.heroShotId,
    notice:'校验创意锚点、证据关联、峰值事件类型与时序；不能证明卖点真实性、自然语言因果、实际成片或创意水平。'};
}

export function effectOnly(type,technique,motion,approach,request){
  return Boolean(technique&&type!=='context_metaphor'&&(
    externalOnly.has(technique)&&(approach==='cgi_tvc'&&!abstractRequest(request)||motion!=='subject')||
    type==='product_motion'&&motion!=='subject'));
}
