// Visual expression is independent of dissemination intent. This recommendation
// and the contract below describe a prompted look, not a real 3D renderer.
export const VISUAL_APPROACHES=Object.freeze(['cgi_tvc','hybrid_tvc','motion_graphics','surreal','premium_live_action','food_sensory','natural']);
export const VISUAL_EFFECTS=Object.freeze(['suspension','material_reveal','controlled_disassembly','fluid','particles','geometric_motion','scale_transition','graphic_motion','light_reveal','sensory_action','gravity_motion','ordered_assembly','surface_travel']);
export const VISUAL_LABELS=Object.freeze({cgi_tvc:'CGI 商业广告',hybrid_tvc:'实景与 CGI 混合广告',motion_graphics:'动态视觉广告',surreal:'超现实商业创意',premium_live_action:'高端商业摄影',food_sensory:'食品感官广告',natural:'自然叙事'});
const designed=new Set(['cgi_tvc','hybrid_tvc','motion_graphics','surreal','food_sensory']);
const ads=new Set(['brand_film','regional_brand','product_ad','sales_video']);
const productScenes=new Set(['commercial','product','food','agriculture']);
function explicitApproach(request){
  // Only narrow phrases; nuanced constraints remain the Agent's responsibility.
  const goal=request.goal??'',style=request.style??'';
  const combined=[goal,style,...(request.constraints??[])].join('；');
  if(/不要\s*(?:CGI|三维特效|特效)|(?:不使用|无需|禁止)\s*(?:CGI|三维特效|特效)|纯实拍|真实纪录片|纪实风格|无特效/iu.test(combined))return 'natural';
  const positive=combined.replace(/(?:不要|不做|不要做|不是|不需要|无需|禁止)\s*[^，。；、！？,;!?\n]{0,12}/gu,'');
  if(/实景.{0,8}(?:CGI|特效)|(?:CGI|特效).{0,8}实景|虚实结合|混合广告/iu.test(positive))return 'hybrid_tvc';
  if(/动态排版|动态视觉|motion\s*graphics|MG动画/iu.test(positive))return 'motion_graphics';
  if(/超现实|surreal/iu.test(positive))return 'surreal';
  if(/CGI|三维特效|3D\s*(?:广告|商业|产品|特效|动画)|TVC|商业视觉特效/iu.test(positive))return 'cgi_tvc';
  if(/食品感官|美食感官|食欲大片/u.test(positive))return 'food_sensory';
  if(/实拍|真实摄影|自然摄影|纪实|纪录片|白底|产品静物/u.test(positive))return 'natural';
  return request.visualApproach??null;
}
export function recommendVisualDirection(request,intent){
  const explicit=explicitApproach(request);
  let approach=explicit;
  if(!approach){
    if(intent==='regional_brand'&&productScenes.has(request.scene))approach='hybrid_tvc';
    else if(productScenes.has(request.scene)&&(intent==='brand_film'||intent==='product_ad'&&(/广告|宣传|推广|大片|营销|TVC|CGI/iu.test(request.goal)||request.campaignType==='product_ad')&&!/白底|静物展示|简单展示|仅展示/u.test(request.goal)))approach='cgi_tvc';
    else approach='natural';
  }
  return {approach,label:VISUAL_LABELS[approach],source:explicit?'stated_or_extracted':'director_proposed',
    commercialDesignRequired:designed.has(approach)&&ads.has(intent),
    notice:designed.has(approach)?'先选实际商品的真实可见特征与专属创意机制，再设计商业美术、证据、产品动态高潮与最后主视觉；商品 CGI 需要 productIdea，不能仅用通用光环和粒子替代商品事件；特效只作用于本镜已安排元素，商品身份优先。用 Seedance 模拟 CGI/Motion Graphics 视觉，不是实体三维渲染或精确后期排版。':'按用户需求选择真实摄影或自然叙事，不强行增加 CGI。'};
}
const role=(s,r)=>s?.beat?.roles.includes(r)===true;
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
// Natural photography has no CGI contract. Preserve explicit reference transfers.
export function photographyOnly(request,intent){
  return !request.referenceStyleRequired&&['natural','premium_live_action'].includes(recommendVisualDirection(request,intent).approach);
}
const generic=/^(?:高级感|大片感|科技感|视觉震撼|商业感|高级商业美术|动态特效|CGI特效|自然衔接|产品展示|保持一致|效果更好)$/iu;
export const dynamicEffect=e=>VISUAL_EFFECTS.includes(e?.technique)&&!['light_reveal','sensory_action','material_reveal'].includes(e.technique);
export function missingOpeningEffect(story,duration){
  const design=story.visualDesign;
  if(design?.approach!=='cgi_tvc'||!Number.isFinite(duration)||duration<4000||duration>15000)return;
  const limit=Math.min(2500,duration*.25);
  const early=story.shots.filter(shot=>Number.isInteger(shot.startMs)&&shot.startMs<=limit).sort((a,b)=>a.startMs-b.startMs);
  if(!early.length||design.effects?.some(e=>dynamicEffect(e)&&early.some(s=>s.id===e.shotId)))return;
  const ids=early.map(s=>s.id).slice(0,5);
  return {id:ids[0],ids,limit,message:'开场缺少独立动态效果。请在起点不晚于 '+limit+' 毫秒的镜头（'+ids.join('、')+'）中设计商品关联动作，若商品静止而周围运动，subjectMotion 用 environment。同步分镜并补齐 effect 的 technique、element、motion、startState、endState、guard。仅改 action、motionEvent 或用扫光、微距、普通感官动作均不满足。'};
}
// Share deterministic checks with incremental writes. Missing fields can
// arrive later and are handled by the complete storyboard schema.
export function checkEffect(e,shot,add){
  if((e.startState&&e.endState&&compact(e.startState)===compact(e.endState))||[e.element,e.motion,e.guard].some(v=>generic.test(compact(v))))
      add('VISUAL_EFFECT_GENERIC','error','效果没有具体载体、变化或可辨识结束态。','描述是什么元素、如何有序运动、如何结束及禁止变形；不要只写特效术语。',[e.shotId]);
  if(e.technique&&shot.beat?.subjectMotion==='still'&&e.technique!=='light_reveal')add('VISUAL_EFFECT_STILL_CONFLICT','error','逐镜动态特效与有意静止的节拍冲突。','商品静止、周围特效运动时用 subjectMotion=environment，并在 visibleChange 写明变化；主体运动用 subject；全静止则移除此动效。',[e.shotId]);
}
export function assessVisualDesign(story,brief,direction,add){
  const design=story.visualDesign,required=direction.commercialDesignRequired;
  if(!design){
    if(required)add('VISUAL_DESIGN_MISSING','error','商业视觉广告缺少结构化 CGI/动效导演设计，不能只提交普通实拍分镜。','补齐 visualDesign：商业美术、高潮镜头、主视觉留停、文字策略及具体效果的逐镜变化；实际 CGI 由 Seedance 生成。');
    return required?{recommended:direction.approach,designed:false}:null;
  }
  if(design.approach!==direction.approach)
    add('VISUAL_APPROACH_MISMATCH','error','视觉方案与简报选择不一致。','按用户明确风格或简报推荐重新设计；不能把 CGI 降级为普通摄影。');
  if(!designed.has(design.approach))
    add('VISUAL_DESIGN_UNEXPECTED','error','当前自然摄影方向不需要 CGI 广告契约。','移除不适用的特效契约或经用户明确要求重新选风格。');
  const shots=new Map(story.shots.map(s=>[s.id,s])),hero=shots.get(design.heroShotId),climax=shots.get(design.climaxShotId);
  const focus=new Set(story.editorial?.focusSubjectIds??[]);
  if(hero.id!==story.shots.at(-1).id||!role(hero,'payoff')||(focus.size&&!hero.subjectIds.some(id=>focus.has(id)))||
    (story.campaign&&hero.id!==story.campaign.heroShotId))
    add('VISUAL_HERO_MISMATCH','error','收束主视觉没有对应结尾、核心主体或既有广告主视觉。','最终镜留足时间、清楚辨识原主体，与广告 campaign 的 heroShotId 一致。',[hero.id]);
  const holdMin=Math.min(900,hero.endMs-hero.startMs);
  if(design.heroHoldMs<holdMin||design.heroHoldMs>hero.endMs-hero.startMs)
    add('VISUAL_HERO_HOLD','error','主视觉留停超出末镜时间或过短。','留出至少约0.9秒（短镜则为整镜）辨认主体，不延长实际请求。',[hero.id]);
  if(!role(climax,'climax')||climax.startMs>hero.startMs)
    add('VISUAL_CLIMAX_MISSING','error','视觉高潮没有落实到具有 climax 职能的时间位置。','将峰值动作设计成明确可见的变化，并在末镜自然收束。',[climax.id]);
  if(generic.test(compact(design.artDirection))||generic.test(compact(design.escalation)))
    add('VISUAL_DIRECTION_GENERIC','error','商业美术或动效递进过于空泛。','明确造型语言、材质、虚拟空间、光色层次、从开场到峰值再到主视觉的可见变化。');
  const effects=design.effects;
  if(!effects.some(e=>e.shotId===climax.id))
    add('VISUAL_CLIMAX_EFFECT_MISSING','error','高潮镜头没有明确的主视觉效果。','为高潮镜头选择一项创意主效果，明确元素、动作和始末状态。',[climax.id]);
  // Macro, lighting and ordinary sensory actions are supporting photography,
  // not by themselves designed CGI events.
  const dynamic=effects.filter(dynamicEffect);
  if(['cgi_tvc','hybrid_tvc','motion_graphics','surreal'].includes(design.approach)&&!dynamic.length)
    add('VISUAL_EFFECTS_FLAT','error','CGI/动效方案仅有普通灯光、材质微距或实际动作，缺少可辨认的三维/动态视觉创意。','选择适合该商品的悬浮、解构、流体、尺度、粒子或图形运动等；不要求每个镜头都用特效。');
  if(['cgi_tvc','hybrid_tvc'].includes(design.approach)&&!dynamic.some(e=>e.shotId===climax.id))
    add('CGI_CLIMAX_TOO_PASSIVE','error','CGI 高潮只是普通摄影或材质展示，没有独立的动态视觉事件。','在高潮镜设计与商品有关的具体空间、运动、尺度、流体或图形变换；保持商品身份，不靠慢推、水珠微距或静物摆拍充当高潮。',[climax.id]);
  // Short pure-CGI ads need a timely designed hook, not a long live-action
  // establishing section. These are editable planning heuristics, not proof
  // that Seedance will render any planned effect. Hybrid films may establish
  // the real location first, so this gate does not apply to them.
  const duration=story.shots.at(-1).endMs;
  if(design.approach==='cgi_tvc'&&duration>=4000&&duration<=15000&&dynamic.length){
    const gap=missingOpeningEffect(story,duration);
    if(gap)add('CGI_HOOK_TOO_LATE','error','短 CGI 广告开场未登记有效的动态效果。',gap.message,[gap.id]);
    const coverage=dynamic.reduce((total,e)=>{const shot=shots.get(e.shotId);return total+shot.endMs-shot.startMs;},0);
    if(coverage<duration*.3)add('CGI_MOTION_COVERAGE_LOW','warning','承担设计性动态效果的镜头不足全片约30%，可能退化为普通产品摄影。','检查是否需要精简静物/微距停留，增加清晰的空间运动和视觉递进；不要堆叠无关特效。');
  }
  for(const e of effects){
    const shot=shots.get(e.shotId);
    checkEffect(e,shot,add);
    if(shot.endMs-shot.startMs<800)add('VISUAL_EFFECT_SHORT','warning','复杂动效镜头不到0.8秒，可能不可读。','简化或调整节拍，不自动拆分付费任务。',[e.shotId]);
  }
  return {recommended:direction.approach,approach:design.approach,designed:true,climaxShotId:climax.id,heroShotId:hero.id,typography:design.typography,
    notice:'仅检查提示词规划中的效果、高潮和主视觉契约，不验证特效渲染、模型执行、文字或实际视频质量。'};
}
