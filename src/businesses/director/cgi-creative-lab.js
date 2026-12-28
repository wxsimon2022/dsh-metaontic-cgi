// Creative route library and deterministic design checks for one director.
// Routes are recommendations, not classifiers or pre-written shot templates.
// Neither candidate selection nor quality gates claim video-model execution.
import {IDEA_FEATURE_ASPECTS,IDEA_BASES} from './product-idea.js';
import {VISUAL_EFFECTS} from './visual-direction.js';
const route=(label,focus,techniques)=>Object.freeze({label,focus,techniques:Object.freeze(techniques)});
export const CGI_ROUTES=Object.freeze({
  luxury_sculpture:route('高奢雕塑','以真实轮廓、材质反射和克制的展示面构图组织商品运动',['gravity_motion','surface_travel','scale_transition','suspension','ordered_assembly']),
  sensory_food:route('感官美食','从可确认表面、完整形态或真实内容物获得可见感官证据',['gravity_motion','surface_travel','fluid','scale_transition','ordered_assembly','controlled_disassembly']),
  precision_structure:route('精密结构','已知结构、装配边界、可见材质与用途；未知内部不拆解',['controlled_disassembly','ordered_assembly','scale_transition','surface_travel']),
  surreal_scale:route('超现实尺度','以商品真实特征建立虚拟尺度或空间关系，避免改变实物形态',['scale_transition','gravity_motion','ordered_assembly','geometric_motion','graphic_motion']),
  geometric_space:route('几何空间','从商品自身轮廓、方向及比例提取空间母题，不用背景替代主体',['gravity_motion','scale_transition','ordered_assembly','geometric_motion','surface_travel']),
  fluid_kinetic:route('流体动力','以已知材料或明确为外部创意介质的动势与商品反馈构成因果',['fluid','gravity_motion','surface_travel','scale_transition','ordered_assembly'])
});
const routeIds=Object.keys(CGI_ROUTES);
const str={type:'string'},en=values=>({type:'string',enum:values}),obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const feature=obj({aspect:en(IDEA_FEATURE_ASPECTS),basis:en(IDEA_BASES),statement:str});
const lockFields=['paletteRule','formMotif','lightHierarchy','depthPlan','materialContrast'];
export const creativeSelectionSchema=obj({
  candidates:{type:'array',minItems:3,maxItems:3,items:obj({route:en(routeIds),feature,concept:str,technique:en(VISUAL_EFFECTS)})},
  selectedRoute:en(routeIds),selectionReason:str,
  artLock:obj(Object.fromEntries(lockFields.map(k=>[k,str])))
});
export function recommendCgiRoutes(request,direction){
  if(direction?.approach!=='cgi_tvc'||!direction.commercialDesignRequired)return undefined;
  const food=['food','agriculture'].includes(request.scene);
  const ids=food?['sensory_food','geometric_space','luxury_sculpture','surreal_scale','fluid_kinetic','precision_structure']:
    ['luxury_sculpture','geometric_space','precision_structure','surreal_scale','fluid_kinetic','sensory_food'];
  return {subject:request.subject,shortlist:ids.slice(0,3),routes:ids.map(id=>({id,...CGI_ROUTES[id]})),
    notice:'仅为题材初始候选，不表示已知商品特征或用户选定风格。先完成真实认知档案，再提出三个不同路线的商品专属概念；内部比较商品关联、视觉冲击、原创性、连续性、可执行性，选择一案。不得强行使用不适用的路线或未经确认的内部/液体。'};
}
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;“”"'']/gu,'').toLowerCase();
const generic=/^(?:高级感|科技感|艺术感|大片感|视觉冲击|高端大气|商业质感|产品展示|保持一致|自然过渡|漂亮画面|光影效果|悬浮旋转|通用特效|产品运动|商品展示)$/u;
const concrete=v=>compact(v).length>=6&&!generic.test(compact(v));
export function normalizeCreativeSelection(v,{object,text,choice,arr}){
  if(v===undefined)return undefined;
  object(v,['candidates','selectedRoute','selectionReason','artLock'],'CGI创意筛选');
  const candidates=arr(v.candidates,3,'CGI创意候选',3).map(c=>{
    object(c,['route','feature','concept','technique'],'CGI创意候选');object(c.feature,['aspect','basis','statement'],'候选商品特征');
    return {route:choice(c.route,routeIds,'CGI创意路线'),feature:{aspect:choice(c.feature.aspect,IDEA_FEATURE_ASPECTS,'候选特征维度'),basis:choice(c.feature.basis,IDEA_BASES,'候选特征依据'),statement:text(c.feature.statement,400,'候选特征原文')},
      concept:text(c.concept,200,'候选原创概念'),technique:choice(c.technique,VISUAL_EFFECTS,'候选主效果')};
  });
  object(v.artLock,lockFields,'全片统一美术');
  return {candidates,selectedRoute:choice(v.selectedRoute,routeIds,'选定创意路线'),selectionReason:text(v.selectionReason,240,'导演选择理由'),
    artLock:Object.fromEntries(lockFields.map(k=>[k,text(v.artLock[k],180,'统一美术 '+k)]))};
}
const sameFeature=(a,b)=>a?.aspect===b?.aspect&&a?.basis===b?.basis&&a?.statement===b?.statement;
const isKnown=(subject,feature)=>feature.basis==='known_feature'?(subject?.knowledge?.facts??[]).some(f=>f.aspect===feature.aspect&&f.statement===feature.statement):
  subject?.knowledge?.status==='illustrative'&&['exterior','material'].includes(feature.aspect)&&feature.statement===subject.appearance;
export function selectedCreative(story){
  const design=story.visualDesign,selection=design?.creativeSelection;
  return selection?.candidates.find(c=>c.route===selection.selectedRoute);
}
export function assessCreativeSelection(story,brief,add){
  const d=story.visualDesign,s=d?.creativeSelection;
  if(!s)return null; // frozen legacy plans remain readable/revisable; new short-draft path requires this contract
  const idea=d.productIdea,subject=story.visualBible.subjects.find(p=>p.id===idea?.subjectId&&p.kind==='product');
  const selected=selectedCreative(story),climax=d.effects.find(e=>e.shotId===d.climaxShotId);
  if(d.approach!=='cgi_tvc'||!brief.visualDirection.commercialDesignRequired||!subject||!idea){
    add('CREATIVE_ROUTE_SCOPE','error','CGI 创意筛选只适用于当前核心商品商业 CGI。','保留实际视觉方向和商品身份；非商品或实拍方案不强制此契约。');return {designed:false};
  }
  if(new Set(s.candidates.map(c=>c.route)).size!==3||new Set(s.candidates.map(c=>compact(c.concept))).size!==3||new Set(s.candidates.map(c=>c.technique)).size<2)
    add('CREATIVE_CANDIDATES_DUPLICATE','error','三个候选不是不同的商业创意，或都套用同一种主效果。','用同一真实商品的特征构思三条不同路线，至少两种主效果，不以更换色名冒充创意差异。');
  for(const [index,c] of s.candidates.entries()){
    if(!isKnown(subject,c.feature))add('CREATIVE_CANDIDATE_UNGROUNDED','error','候选「'+CGI_ROUTES[c.route].label+'」引用了当前商品未确认的特征。','逐一引用本商品 knowledge.facts 的原文，或已授权 illustrative 外观；不能借用别的商品事实。');
    if(!CGI_ROUTES[c.route].techniques.includes(c.technique)||!concrete(c.concept))
      add('CREATIVE_CANDIDATE_GENERIC','error','候选「'+CGI_ROUTES[c.route].label+'」缺少可画出的创意，或主效果与路线不匹配。','在 visualDesign 修改 creativeSelection.candidates.'+index+(!CGI_ROUTES[c.route].techniques.includes(c.technique)?'.technique，当前 '+c.technique+' 与路线不匹配，可选 '+CGI_ROUTES[c.route].techniques.join('、'):'.concept，写清商品特征如何变成具体可见事件，至少六个有效字符。'));
    if(c.technique==='controlled_disassembly'&&!(c.feature.basis==='known_feature'&&['interior','usage'].includes(c.feature.aspect)))
      add('CREATIVE_CANDIDATE_STRUCTURE_UNKNOWN','error','候选主效果拆解商品，却没有相应已知内部或使用依据。','保留完整商品，以真实外观、表面或尺度变化替代未知结构拆解。');
    if(c.technique==='fluid'&&!(c.feature.basis==='known_feature'&&['interior','material'].includes(c.feature.aspect))&&!/外部|外置|虚拟|创意介质|external/iu.test(c.concept))
      add('CREATIVE_CANDIDATE_FLUID_UNKNOWN','error','候选液体效果没有已知内容物/材料，也未明确为外部创意介质。','未知果汁、内部液体或功效不可展示；只允许有真实依据或明确为商品外部的原创介质。');
  }
  if(!selected||!sameFeature(selected.feature,idea.feature)||climax?.technique!==selected.technique||story.campaign&&selected.concept!==story.campaign.concept)
    add('CREATIVE_SELECTED_NOT_EXECUTED','error','选中创意没有落实到同一真实商品特征和实际高潮效果。','selectedRoute 对应唯一候选；其 feature 与 productIdea.feature 完全一致，technique 与高潮镜头 effects 一致；存在 campaign 时 concept 与 campaign.concept 一致。',[d.climaxShotId]);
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
  const physical={gravity_motion:['gravity'],ordered_assembly:['assembly'],surface_travel:['material','reveal','flow']};
  const peakShot=story.shots.find(shot=>shot.id===d.climaxShotId);
  if(selected&&physical[selected.technique]&&(!peakEvent||!physical[selected.technique].includes(peakEvent.kind)||!['product','feature','medium','use'].includes(peakEvent.carrier)||['gravity_motion','ordered_assembly'].includes(selected.technique)&&peakShot?.beat?.subjectMotion!=='subject'||selected.technique==='surface_travel'&&peakShot?.beat?.subjectMotion!=='subject'&&!(peakEvent.carrier==='medium'&&selected.feature.basis==='known_feature'&&['material','interior'].includes(selected.feature.aspect))))
    add('CREATIVE_EFFECT_EVENT_MISMATCH','error','选中本体动态的高潮，实际事件类型/载体却未对应。','重设高潮主事件为该效果的真实商品运动、结构汇聚或表面行进；不能以纯背景动效替代。',[d.climaxShotId]);
  return {designed:true,selectedRoute:s.selectedRoute,label:CGI_ROUTES[s.selectedRoute].label,candidateCount:s.candidates.length,
    selectedConcept:selected?.concept??null,notice:'候选去重、事实锚点和实际镜头绑定为确定性检查；路线优劣由单 Agent 定性选择，不是实际视频评分。'};
}
