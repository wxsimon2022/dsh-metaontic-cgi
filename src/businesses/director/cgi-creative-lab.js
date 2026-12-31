import {decisionLimits,decisionHelp} from './ad-decision.js';
import {productMechanisms} from './product-mechanisms.js';
// Creative route library and deterministic design checks for one director.
// Routes are recommendations, not classifiers or pre-written shot templates.
// Neither candidate selection nor quality gates claim video-model execution.
import {IDEA_FEATURE_ASPECTS,IDEA_BASES} from './product-idea.js';
import {VISUAL_EFFECTS} from './visual-direction.js';
import {recommendCgiIndustry} from './cgi-industry.js';
const route=(label,focus,techniques)=>Object.freeze({label,focus,techniques:Object.freeze(techniques)});
export const CGI_ROUTES=Object.freeze({
  luxury_sculpture:route('高奢雕塑','以真实轮廓、材质反射和克制的展示面构图组织商品运动',['gravity_motion','surface_travel','scale_transition','suspension','ordered_assembly']),
  sensory_food:route('感官美食','从可确认表面、完整形态或真实内容物获得可见感官证据',['gravity_motion','surface_travel','fluid','scale_transition','ordered_assembly','controlled_disassembly']),
  precision_structure:route('精密结构','已知结构、装配边界、可见材质与用途；未知内部不拆解',['controlled_disassembly','ordered_assembly','scale_transition','surface_travel']),
  surreal_scale:route('超现实尺度','以商品真实特征建立虚拟尺度或空间关系，避免改变实物形态',['scale_transition','gravity_motion','ordered_assembly','geometric_motion','graphic_motion']),
  geometric_space:route('几何空间','从商品自身轮廓、方向及比例提取空间母题，不用背景替代主体',['gravity_motion','scale_transition','ordered_assembly','geometric_motion','surface_travel']),
  micro_world:route('微观世界','从真实表面纹理进入尺度变化，揭开完整商品而非凭空生成内部',['material_reveal','surface_travel','scale_transition']),
  origin_metaphor:route('产地意象','用用户已确认产地及商品特征提炼虚拟空间隐喻，不模拟未确认的真实地理',['geometric_motion','scale_transition','surface_travel','gravity_motion']),
  product_reveal:route('结构揭晓','通过遮挡、层次与可核实的使用或装配关系形成商品揭晓，不以特效代替事实',['geometric_motion','material_reveal','scale_transition','ordered_assembly','controlled_disassembly']),
  fluid_kinetic:route('流体动力','以已知材料或明确为外部创意介质的动势与商品反馈构成因果',['fluid','gravity_motion','surface_travel','scale_transition','ordered_assembly'])
});
const routeIds=Object.keys(CGI_ROUTES);
const str={type:'string'},en=values=>({type:'string',enum:values}),obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const feature=obj({aspect:en(IDEA_FEATURE_ASPECTS),basis:en(IDEA_BASES),statement:{...str,maxLength:400}});
const lockFields=['paletteRule','formMotif','lightHierarchy','depthPlan','materialContrast'];
export const creativeSelectionSchema=obj({
  candidates:{type:'array',minItems:1,maxItems:3,items:{...obj({
    route:en(routeIds),feature,concept:{...str,maxLength:200},technique:en(VISUAL_EFFECTS),
    ...Object.fromEntries(Object.entries(decisionLimits).map(([k,maxLength])=>[k,{...str,maxLength}]))
  }),required:['route','feature','concept','technique']}},
  selectedRoute:en(routeIds),selectionReason:{...str,maxLength:240},
  artLock:obj(Object.fromEntries(lockFields.map(k=>[k,{...str,maxLength:180}])))
});
export function creativeDepth(request){
  if(request.referenceStyleRequired||request.referenceStyleProfileId||request.productFidelity==='reference_required')return 'professional';
  const clauses=[request.goal,request.style,...(request.constraints??[])].join('，').split(/[，。；、！？,;!?]/u);
  const professional=clauses.some(text=>/专业模式|专业创作|多方案|三案|[三3][套个种](?:方案|创意)/u.test(
    text.replace(/(?:不要|不用|不需要|无需|取消|不做|避免).{0,8}?(?:专业模式|专业创作|多方案|三案|[三3][套个种](?:方案|创意))/gu,'')));
  return professional?'professional':'quick';
}
export function recommendCgiRoutes(request,direction){
  if(direction?.approach!=='cgi_tvc'||!direction.commercialDesignRequired)return undefined;
  const industry=recommendCgiIndustry(request).id;
  const focus={
    produce:['sensory_food','micro_world',request.origin?'origin_metaphor':'surreal_scale'],
    food:['sensory_food','micro_world','product_reveal'],
    beverage:['fluid_kinetic','sensory_food','luxury_sculpture'],
    beauty:['luxury_sculpture','micro_world','fluid_kinetic'],
    jewelry:['luxury_sculpture','micro_world','product_reveal'],
    electronics:['precision_structure','product_reveal','geometric_space'],
    automotive:['surreal_scale','geometric_space','luxury_sculpture'],
    sports:['surreal_scale','product_reveal','geometric_space'],
    home:['product_reveal','luxury_sculpture','geometric_space'],
    industrial:['precision_structure','product_reveal','micro_world']
  }[industry]??['luxury_sculpture','geometric_space','product_reveal'];
  const allowed=routeIds.filter(id=>id!=='origin_metaphor'||Boolean(request.origin));
  // Reorder only creative suggestions. Keep every available route discoverable.
  const limits=[request.goal,...(request.constraints??[])].join(' ');
  const facts=(request.facts??[]).filter(s=>!/未知|未确认|无法确认|禁止/.test(s)).join(' ');
  const preferred=[];
  if(/纹理|网纹|果皮|绒毛|拉丝|磨砂/.test(facts)&&!/禁止微距|不要特写/.test(limits))preferred.push('micro_world');
  if(/开合|折叠|卡扣|接缝/.test(facts))preferred.push('precision_structure');
  const excluded=/禁止液体|不要水花|禁止水滴|无水花/.test(limits)?['fluid_kinetic']:[];
  const ranking=[...new Set([...preferred,...focus,...allowed])];
  const ids=[...ranking.filter(id=>!excluded.includes(id)),...excluded];
  const depth=creativeDepth(request);
  return {depth,candidateCount:depth==='quick'?1:3,subject:request.subject,industry,mechanisms:productMechanisms(industry,request),shortlist:ids.slice(0,3),routes:ids.map(id=>({id,...CGI_ROUTES[id]})),
    brief:depth==='quick'?'快速创作只写 candidates.0，先用商品特征设计开场伏笔和高潮揭晓，预检通过再分镜。单案仍须通过商品证据、换品、动作与高潮检查。'+decisionHelp:decisionHelp+'逐案换品、去特效、复述记忆点。换品仍成立且没有独有表现就淘汰，去特效后仍须有可见证据。候选分别尝试材质揭示、动作反馈、尺度反转。用同一商品特征串联开场伏笔、感官证据、高潮变化和末镜呼应。10秒优先一个主创意、2–3个必要视觉阶段（可合镜），不按固定四镜模板。',
    notice:'仅为创意启发，不表示已知商品属性、产地或用户已选风格。不把摄影机运动、反复悬浮或更换布景当成商品创意。未知内部、液体及真实地理禁止猜测。'};
}
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;“”"'']/gu,'').toLowerCase();
const generic=/^(?:高级感|科技感|艺术感|大片感|视觉冲击|高端大气|商业质感|产品展示|保持一致|自然过渡|漂亮画面|光影效果|悬浮旋转|通用特效|产品运动|商品展示)$/u;
const concrete=v=>compact(v).length>=6&&!generic.test(compact(v));
export function normalizeCreativeSelection(v,{object,text,choice,arr}){
  if(v===undefined)return undefined;
  object(v,['candidates','selectedRoute','selectionReason','artLock'],'CGI创意筛选');
  if(v.candidates?.length===2)throw Error('CGI创意候选需快速一案或专业三案');
  const candidates=arr(v.candidates,3,'CGI创意候选',1).map(c=>{
    object(c,['route','feature','concept','technique',...Object.keys(decisionLimits)],'CGI创意候选');object(c.feature,['aspect','basis','statement'],'候选商品特征');
    return {route:choice(c.route,routeIds,'CGI创意路线'),feature:{aspect:choice(c.feature.aspect,IDEA_FEATURE_ASPECTS,'候选特征维度'),basis:choice(c.feature.basis,IDEA_BASES,'候选特征依据'),statement:text(c.feature.statement,400,'候选特征原文')},
      ...Object.fromEntries(Object.entries(decisionLimits).filter(([k])=>c[k]!==undefined).map(([k,n])=>[k,text(c[k],n,'创意决策 '+k)])),
      concept:text(c.concept,200,'候选原创概念'),technique:choice(c.technique,VISUAL_EFFECTS,'候选主效果')};
  });
  object(v.artLock,lockFields,'全片统一美术');
  return {candidates,selectedRoute:choice(v.selectedRoute,routeIds,'选定创意路线'),selectionReason:text(v.selectionReason,240,'导演选择理由'),
    artLock:Object.fromEntries(lockFields.map(k=>[k,text(v.artLock[k],180,'统一美术 '+k)]))};
}
const sameFeature=(a,b)=>a?.aspect===b?.aspect&&a?.basis===b?.basis&&a?.statement===b?.statement;
const isKnown=(subject,feature)=>feature.basis==='known_feature'?(subject?.knowledge?.facts??[]).some(f=>f?.aspect===feature.aspect&&f.statement===feature.statement):
  subject?.knowledge?.status==='illustrative'&&['exterior','material'].includes(feature.aspect)&&feature.statement===subject.appearance;
export function selectedCreative(story){
  const design=story.visualDesign,selection=design?.creativeSelection;
  return selection?.candidates.find(c=>c.route===selection.selectedRoute);
}
export function checkCandidates(s,subject,request,add){
  if(s.candidates.length===1){
    if(creativeDepth(request)!=='quick')add('CREATIVE_PRO_REQUIRED','error','专业创作需要三个不同方案。','补齐三个候选，至少两种主效果。');
    if(Object.keys(decisionLimits).some(key=>!s.candidates[0][key]))add('CGI10_REQUIRED','error','快速创作缺少商品创意依据。',decisionHelp);
  }else if(new Set(s.candidates.map(c=>c.route)).size!==3||new Set(s.candidates.map(c=>compact(c.concept))).size!==3||new Set(s.candidates.map(c=>c.technique)).size<2)
    add('CREATIVE_CANDIDATES_DUPLICATE','error','三个候选不是不同的商业创意，或都套用同一种主效果。','用同一真实商品的特征构思三条不同路线，至少两种主效果，不以更换色名冒充创意差异。');
  for(const [index,c] of s.candidates.entries()){
    if(!isKnown(subject,c.feature))add('CREATIVE_CANDIDATE_UNGROUNDED','error','候选「'+CGI_ROUTES[c.route].label+'」引用了当前商品未确认的特征。','修改 creativeSelection.candidates.'+index+'.feature，原样复制同一条 knowledge.facts 的 aspect 和 statement，或使用已声明示意的 appearance 原文。');
    if(!CGI_ROUTES[c.route].techniques.includes(c.technique)||!concrete(c.concept))
      add('CREATIVE_CANDIDATE_GENERIC','error','候选「'+CGI_ROUTES[c.route].label+'」缺少可画出的创意，或主效果与路线不匹配。','在 visualDesign 修改 creativeSelection.candidates.'+index+(!CGI_ROUTES[c.route].techniques.includes(c.technique)?'.technique，当前 '+c.technique+' 与路线不匹配，可选 '+CGI_ROUTES[c.route].techniques.join('、'):'.concept，写清商品特征如何变成具体可见事件，至少六个有效字符。'));
    if(c.route==='origin_metaphor'&&!request.origin)add('CREATIVE_ORIGIN_UNKNOWN','error','产地意象缺少用户已明确的产地。','先取得真实来源；否则采用不声称产地的几何或微观创意。');
    if(c.technique==='controlled_disassembly'&&!(c.feature.basis==='known_feature'&&['interior','usage'].includes(c.feature.aspect)))
      add('CREATIVE_CANDIDATE_STRUCTURE_UNKNOWN','error','候选主效果拆解商品，却没有相应已知内部或使用依据。','保留完整商品，以真实外观、表面或尺度变化替代未知结构拆解。');
    if(fluidUnknown(c))
      add('CREATIVE_CANDIDATE_FLUID_UNKNOWN','error','候选液体效果没有已知内容物/材料，也未明确为外部创意介质。','核对 creativeSelection.candidates.'+index+'.concept。仅实际使用外部创意介质时明确写出外部来源，否则改用有依据的效果。');
  }
}
export function assessCreativeSelection(story,brief,add){
  const d=story.visualDesign,s=d?.creativeSelection;
  if(!s)return null; // frozen legacy plans remain readable/revisable; new short-draft path requires this contract
  const idea=d.productIdea,subject=story.visualBible.subjects.find(p=>p.id===idea?.subjectId&&p.kind==='product');
  const selected=selectedCreative(story),climax=d.effects.find(e=>e.shotId===d.climaxShotId);
  if(d.approach!=='cgi_tvc'||!brief.visualDirection.commercialDesignRequired||!subject||!idea){
    add('CREATIVE_ROUTE_SCOPE','error','CGI 创意筛选只适用于当前核心商品商业 CGI。','保留实际视觉方向和商品身份；非商品或实拍方案不强制此契约。');return {designed:false};
  }
  checkCandidates(s,subject,brief.request,add);
  const mismatches=[];
  if(!selected)mismatches.push('selectedRoute 必须匹配候选路线');
  else{
    if(!sameFeature(selected.feature,idea.feature))mismatches.push('productIdea.feature 须与选中 feature 完全一致');
    if(climax?.technique!==selected.technique)mismatches.push('高潮镜头 '+d.climaxShotId+' 的 effect.technique 须与选中 technique 一致');
    if(story.campaign&&selected.concept!==story.campaign.concept)mismatches.push('campaign.concept 须与选中 concept 逐字一致');
  }
  if(mismatches.length)add('CREATIVE_SELECTED_NOT_EXECUTED','error','选中创意没有完整落实。',mismatches.join('；'),[d.climaxShotId]);
  if(!concrete(s.selectionReason)||!Object.values(s.artLock).every(concrete))
    add('CREATIVE_ART_LOCK_GENERIC','error','路线选择或全片美术规范仍为空泛形容。','说明为什么该路线更服务真实特征及片长；具体固定色彩、商品轮廓母题、主补轮廓光、空间深度和材质反差。');
  // A real state/interaction should drive the change. These are explicit
  // contract checks, not a physical simulation or semantic truth judgement.
  const events=d.motionDesign?.events??[];
  for(const e of events){
    if(e.kind==='hold')continue;
    if(e.turnMs===undefined||!e.causality||![e.causality.driver,e.causality.response].every(concrete)||compact(e.causality.driver)===compact(e.causality.response))
      add('CREATIVE_EVENT_CAUSALITY_MISSING','error','新 CGI 动态镜头缺少明确转折时点或主因/可见反馈。','为每个非留停事件填 turnMs（全片毫秒，严格在本镜内）、causality.driver/response；区分商品动作和摄影机运动。',[e.shotId]);
  }
  const peakEvent=events.find(e=>e.shotId===d.climaxShotId);
  if(peakEvent&&d.productionDesign&&compact(peakEvent.midState)!==compact(d.productionDesign.peak.turn))
    add('CREATIVE_PEAK_TURN_MISMATCH','error','动态事件的中间状态与美术高潮转折不一致。','实际高潮必须只有一个关键转折，motionEvent.midState 原样使用 productionDesign.peak.turn。',[d.climaxShotId]);
  const peakShot=story.shots.find(shot=>shot.id===d.climaxShotId);
  const conflict=peakConflict(story,selected);
  if(conflict)add('CREATIVE_EFFECT_EVENT_MISMATCH','error',conflict.message,conflict.recommendation,[d.climaxShotId]);
  // Route-specific design evidence. This does not classify pixels or prove
  // an advert is aesthetically original. Keep slow/minimal user intent.
  if(selected?.route==='micro_world'&&!story.shots.some(sh=>['macro','extreme_close'].includes(sh.camera.size))&&!events.some(e=>e.kind==='scale'))
    add('CGI_CREATIVE_MICRO_WITHOUT_DETAIL','warning','微观世界创意没有微距或明确尺度变化。','用真实纹理与完整轮廓形成尺度揭晓，不虚构内部。',[d.climaxShotId]);
  if(selected?.route==='origin_metaphor'&&!story.visualBible.locations.some(l=>l.basis==='creative_design'))
    add('CGI_CREATIVE_ORIGIN_SCENE','warning','产地意象未标出原创虚拟空间。','区分真实产地资料与虚拟视觉隐喻，不冒充实地。',[d.climaxShotId]);
  const opening=story.shots[0],hero=story.shots.find(sh=>sh.id===d.heroShotId),proof=story.shots.find(sh=>sh.id===idea.proofShotId);
  const focal=[opening,proof,peakShot,hero].filter(Boolean);
  const states=focal.map(sh=>compact(sh.exitState));
  const singleEvent=compact(peakEvent?.midState??'')===compact(peakShot?.entryState??'')&&compact(peakShot?.entryState??'')===compact(peakShot?.exitState??'');
  if(singleEvent&&peakEvent?.kind!=='hold')add('CGI_CREATIVE_NO_TURN','error','主创意高潮的入镜、转折和结束状态完全相同。','重新设计一个可见商品事件，避免只有机位变化或同姿态旋转。',[d.climaxShotId]);
  if(new Set(states).size===1&&new Set(focal.map(sh=>sh.id)).size>1)
    add('CGI_CREATIVE_FLAT_STATES','warning','开场、商品证据、高潮和主视觉的结果描述完全相同。','用实际商品变化或新信息推进创意，不以重复展示增加镜头。',focal.map(sh=>sh.id));
  const proofPlan={
    concept:selected?.concept??null,feature:idea.feature.statement,mechanism:idea.mechanism,
    stages:[
      {role:'opening',shotId:opening.id,timeMs:opening.endMs-1,visual:d.productionDesign?.openingImage??opening.exitState,state:opening.exitState},
      ...(proof?[{role:'proof',shotId:proof.id,timeMs:proof.endMs-1,visual:idea.feature.statement,state:proof.exitState}]:[]),
      ...(peakShot?[{role:'climax',shotId:peakShot.id,timeMs:peakEvent?.turnMs??Math.floor((peakShot.startMs+peakShot.endMs)/2),visual:d.productionDesign?.peak.turn??idea.climaxResult,state:peakEvent?.midState??idea.climaxResult}]:[]),
      ...(hero?[{role:'hero',shotId:hero.id,timeMs:hero.endMs-1,visual:d.productionDesign?.heroComposition??idea.heroResult,state:hero.exitState}]:[])
    ],
    acceptance:['真实商品轮廓/材质可辨','核心转折与真实商品特征有关','开场与高潮/末镜有可见信息或空间变化','结束商品可辨且不被特效遮挡'],
    notice:'设计目标，不是已生成画面。先检查真实视觉预演，再由用户决定是否生成。'
  };
  return {designed:true,creativeProof:proofPlan,selectedRoute:s.selectedRoute,label:CGI_ROUTES[s.selectedRoute].label,candidateCount:s.candidates.length,
    selectedConcept:selected?.concept??null,notice:'候选去重、事实锚点和实际镜头绑定为确定性检查；路线优劣由单 Agent 定性选择，不是实际视频评分。'};
}

// Shared by draft guidance and final validation. A combined climax/hero
// needs an active event that can also finish in a recognizable pose.
const physical=new Map([['gravity_motion',['gravity']],['ordered_assembly',['assembly']],['surface_travel',['material','reveal','flow']]]);
export function peakConflict(story,selected){
  const kinds=physical.get(selected?.technique);
  if(!kinds)return;
  const d=story.visualDesign,id=d.climaxShotId;
  const shot=story.shots.find(s=>s.id===id),event=d.motionDesign?.events?.find(e=>e.shotId===id);
  const motion=shot?.beat?.subjectMotion;
  const medium=selected.technique==='surface_travel'&&event?.carrier==='medium'&&
    selected.feature?.basis==='known_feature'&&['material','interior'].includes(selected.feature.aspect);
  const conflicts=[];
  if(!kinds.includes(event?.kind))conflicts.push('motionEvent.kind 需为 '+kinds.join('、'));
  if(!['product','feature','medium','use'].includes(event?.carrier))conflicts.push('motionEvent.carrier 需对应商品、特征、介质或使用反馈');
  if(!medium&&motion!=='subject')conflicts.push('beat.subjectMotion 当前为 '+(motion??'未填')+'，本体动态需要 subject 和实际商品动作');
  if(!conflicts.length)return;
  const combined=id===d.heroShotId&&story.shots.at(-1)?.id===id;
  const landing=combined?combinedPeakAdvice(selected.technique):'';
  return {message:'高潮 '+selected.technique+' 与镜头冲突。'+conflicts.join('。'),
    recommendation:landing+'联动修改 shot.action、beat.visibleChange、beat.subjectMotion、effect 和 motionEvent，写清商品变化。仅有扫光时重构主事件，不能只改枚举。'};
}
export function combinedPeakAdvice(technique){
  if(technique==='gravity_motion')return '重力运动无法同时稳定收尾，将高潮提前一镜，末镜单独展示落定结果。';
  if(technique==='ordered_assembly')return '合镜用 assembly 展示有依据的汇聚并稳定落定，或提前高潮。';
  if(technique==='surface_travel')return '合镜用 reveal 让商品运动揭示表面特征后稳定收尾，或提前高潮。';
  return '将动态高潮提前一镜，末镜稳定展示结果，或用 reveal 展现真实特征变化后落定。';
}

export function fluidUnknown(c){
  return c.technique==='fluid'&&!(c.feature?.basis==='known_feature'&&['interior','material'].includes(c.feature.aspect))&&
    !/外部|外置|虚拟|创意介质|external/iu.test(c.concept);
}
