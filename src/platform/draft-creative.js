import {decideAds,decisionLimits} from '../businesses/director/ad-decision.js';
import {parts} from './draft-contract.js';
import {fluidUnknown,peakConflict,combinedPeakAdvice} from '../businesses/director/cgi-creative-lab.js';
import {effectOnly,matchesProductName,revealSupported} from '../businesses/director/product-idea.js';
import {allowedPeakTargets} from '../businesses/director/cgi-production-design.js';
import {activeMotions,flatRhythm,stableHeroKind} from '../businesses/director/motion-design.js';

// A secondary prop must never silently acquire the advertised product's name.
export function primaryProduct(story){
  const products=story.visualBible.subjects.filter(s=>s.kind==='product');
  const id=story.visualDesign?.productIdea?.subjectId;
  if(id)return products.find(p=>p.id===id);
  const focus=story.editorial?.focusSubjectIds;
  const candidates=focus?.length?products.filter(p=>focus.includes(p.id)):products;
  return candidates.length===1?candidates[0]:undefined;
}

// Advisory only. Partial drafts can be written out of order.
export function creativeWarnings({storyboard:s,creative,title}){
  const warnings=[];
  const add=(code,path,message)=>warnings.push({code,path,message});
  const v=s.visualDesign,idea=v?.productIdea,product=primaryProduct(s);
  if(product?.name&&creative.request.subject&&!matchesProductName(product.name,creative.request))
    add('CGI_IDEA_IDENTITY_MISMATCH','subject.'+product.id+'.name','核心商品名应为「'+creative.request.subject+'」，外观与示意说明另填 appearance、knowledge。');
  for(const subject of s.visualBible.subjects){
    if(subject.knowledge?.identityKind==='specific'&&subject.knowledge.facts?.some(f=>f.basis==='general'))
      add('PRODUCT_SPECIFIC_GUESS','subject.'+subject.id+'.knowledge.facts','具体商品不能把常识当事实。缺依据时保留原名，外观按示意处理，未知项放入 unknowns。');
  }
  const selection=v?.creativeSelection;
  const selected=selection?.candidates?.find(c=>c?.route===selection.selectedRoute);
  selection?.candidates?.forEach((c,index)=>{
    if(c?.concept&&c.feature?.basis&&fluidUnknown(c))
      add('CREATIVE_CANDIDATE_FLUID_UNKNOWN','visualDesign.creativeSelection.candidates.'+index+'.concept','无法证明内部液体。若实际为外附介质，请写明来源，否则换用有依据的效果。');
  });
  if(selection?.candidates?.length===3&&Array.from(selection.candidates).every(c=>Object.keys(decisionLimits).every(k=>typeof c?.[k]==='string'))){
    const decision=decideAds(s,creative.request);
    if(decision.duplicate)add('CGI10_REPEAT','visualDesign.creativeSelection.candidates','三案不能复用转折或换品理由。');
    const winner=decision.winner;
    if(winner?.problems.length)add('CGI10_DECISION','visualDesign.creativeSelection.selectedRoute',winner.problems.join('。')+
      (decision.alternatives.length?'。复核其他路线 '+decision.alternatives.join('、'):'。重构商品转折。'));
  }
  const type=idea?.climaxType,feature=idea?.feature??selected?.feature,target=v?.productionDesign?.peak?.target;
  if(feature?.basis&&type){
    const known=product?.knowledge?.facts?.some(f=>f?.aspect===feature.aspect&&f.statement===feature.statement);
    if(!revealSupported(type,feature,known))
      add('CGI_IDEA_REVEAL_UNSUPPORTED','visualDesign.productIdea.climaxType','当前档案缺少对应事实。仅有外观示意时可用 product_motion 展示整品运动，或 feature_reveal 展示可见特征。');
  }
  const allowed=allowedPeakTargets(type);
  if(target&&allowed.length&&!allowed.includes(target))
    add('CGI_PEAK_TARGET_MISMATCH','visualDesign.productionDesign.peak.target',type+' 可用 '+allowed.join('、')+'。按实际变化选择载体。');
  const events=v?.motionDesign?.events??[];
  const commercial=product&&["cgi_tvc","motion_graphics"].includes(v?.approach);
  const heroId=v?.heroShotId??s.campaign?.heroShotId;
  const hero=events.find(e=>e.shotId===heroId);
  const end=creative.request.durationSeconds*1000;
  const peak=s.shots.find(shot=>shot.id===v?.climaxShotId);
  if(events.length){
    const missing=parts.motionArt.required.filter(k=>!v.motionDesign.art?.[k]?.trim());
    if(missing.length)add('MOTION_ART_REQUIRED','motionArt','请合并补齐 motionArt 的 '+missing.join('、')+'。');
  }
  if(peak){
    const technique=v.effects?.find(e=>e.shotId===peak.id)?.technique??selected?.technique;
    if(type&&peak.beat?.subjectMotion&&effectOnly(type,technique,peak.beat.subjectMotion,v.approach,creative.request))
      add('CGI_IDEA_EFFECT_ONLY','effect.'+peak.id+'.technique','当前高潮主效果与商品动作不符。用商品真实动作或表面特征驱动转折，同步选中候选、特效与动作节拍。');
    for(const [key,path] of [['start','entryState'],['end','exitState']]){
      const state=v.productionDesign?.peak?.[key];
      if(state&&peak[path]&&state!==peak[path])add('CGI_PEAK_STATE_CONFLICT','visualDesign.productionDesign.peak.'+key,'与 '+peak.id+'.'+path+' 不一致，按实际画面同步。');
    }
    const proof=s.shots.find(shot=>shot.id===idea?.proofShotId);
    if(proof?.beat?.roles&&(!proof.beat.roles.includes('evidence')||proof.startMs>peak.startMs))
      add('CGI_IDEA_PROOF_CHAIN','shot.'+proof.id+'.beat.roles','商品证据镜头应在高潮前或与高潮同镜，核对 evidence 角色和实际可见商品。');
  }
  if(peak?.beat?.subjectMotion&&selected&&events.some(e=>e.shotId===peak.id&&e.kind&&e.carrier)){
    const conflict=peakConflict(s,selected);
    if(conflict)add('CREATIVE_EFFECT_EVENT_MISMATCH','shot.'+peak.id+'.beat.subjectMotion',conflict.message+'。'+conflict.recommendation);
  }
  if(commercial&&hero?.kind&&!stableHeroKind(hero.kind)&&s.shots.some(shot=>shot.id===heroId&&shot.endMs===end))
    add('MOTION_HERO_UNSTABLE','motionEvent.'+heroId+'.kind',peak?.id===heroId?combinedPeakAdvice(selected?.technique):'末镜主视觉需要稳定落点，可用 pose、hold、assembly 或 reveal，勿靠改末镜凑节奏。');
  if(commercial&&s.shots.length>=3&&
    events.length===s.shots.length&&events.every(e=>e.kind&&e.tempo)&&s.shots.every(shot=>events.some(e=>e.shotId===shot.id))){
    const active=activeMotions(events);
    if(flatRhythm(active))add('MOTION_RHYTHM_FLAT','motionEvent','排除 hold、pose、material 后，需至少两种动作和两种节奏。当前 '+active.slice(0,6).map(e=>e.shotId+'='+e.kind+'/'+e.tempo).join('、'));
  }
  const sound=creative.treatment.soundDesign;
  if(sound&&/脆响|清脆|咔嚓/.test(title)&&!/脆|咔嚓|咔哒|叮|啪|click|snap/i.test(sound))
    add('TITLE_SOUND_REVIEW','treatment.soundDesign','核对片名承诺的脆响与实际动作、声音是否一致。若是柔软落点可调整片名，勿虚构商品口感。');
  return warnings.length?{creativeWarnings:warnings}:{};
}
