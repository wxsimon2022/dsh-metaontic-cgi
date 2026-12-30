import {peakConflict,combinedPeakAdvice} from '../businesses/director/cgi-creative-lab.js';
import {matchesProductName,revealSupported} from '../businesses/director/product-idea.js';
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
  const selection=v?.creativeSelection;
  const selected=selection?.candidates?.find(c=>c?.route===selection.selectedRoute);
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
