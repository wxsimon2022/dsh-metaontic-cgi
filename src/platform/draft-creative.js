import {travelOnly} from '../businesses/director/commercial-gates.js';
import {recommendCgiIndustry} from '../businesses/director/cgi-industry.js';
import {recommendShotPacing} from '../businesses/director/shot-pacing.js';
import {dynamicEffect,checkEffect,missingOpeningEffect} from '../businesses/director/visual-direction.js';
import {cleanEvidenceText} from '../businesses/director/product-knowledge.js';
import {decideAds,decisionLimits,physicalAdvice,physicalConflicts,rankAds} from '../businesses/director/ad-decision.js';
import {parts} from './draft-contract.js';
import {CGI_ROUTES,checkCandidates,creativeDepth,fluidUnknown,peakConflict,combinedPeakAdvice} from '../businesses/director/cgi-creative-lab.js';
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

// Only a literal name can inherit identity evidence. Never infer an attribute.
export function identityEvidence(product,request,fact){
  const name=request.subject;
  if(!name||!product||(product.name!==undefined&&product.name!==name)||fact?.basis!=='user'||
    fact.aspect!=='identity'||Object.hasOwn(fact,'evidence'))return;
  if([name,name+'（用户指定的商品名称）',name+'（用户指定）','商品名称为'+name,'商品名称为'+name+'。'].includes(fact.statement))return name;
}

// Validate the choice with the same rules as compilation, before shots exist.
export function conceptPreflight({storyboard:s,creative:{request}},pending){
  const product=primaryProduct(s),selection=s.visualDesign?.creativeSelection;
  const fail=(path,message,code='CGI_CONCEPT_REQUIRED')=>({ready:false,code,path,message});
  if(!product)return fail('subject','先写核心商品 kind=product 和特征依据，多商品用 productIdea.subjectId 指定主角。');
  const root='creativeSelection.',items=selection?.candidates??[];
  const count=creativeDepth(request)==='professional'||items.length>1?3:1;
  const open=pending.find(x=>x.section==='visualDesign'&&x.path.startsWith(root)||x.section==='subject'&&x.entryId===product.id&&/^(appearance|knowledge)/.test(x.path));
  if(open)return fail(open.path,'先续完分块字段 '+open.section+'.'+open.path);
  for(let i=0;i<count;i++){
    const c=items[i];
    const missing=['route','technique','feature.aspect','feature.basis','feature.statement','concept',...Object.keys(decisionLimits)]
      .filter(key=>!key.split('.').reduce((v,k)=>v?.[k],c)?.trim());
    const path=root+'candidates.'+i+'.';
    if(missing.length)return fail(path+missing[0],'在 visualDesign 补 '+path+' 下的 '+missing.join('、')+'。用商品特征设计转折，说明换品会破坏什么。');
  }
  let first;
  checkCandidates(selection,product,request,(code,severity,message,repair)=>{
    if(severity==='error')first??=fail(root+'candidates',message+repair,code);
  });
  if(first)return first;
  const ranking=count===3?rankAds(items,request):undefined;
  const selectedRoute=selection.selectedRoute??(count===1?items[0].route:ranking.recommendedRoute);
  if(!selectedRoute)return {...fail(root+'candidates','没有合格候选，请按淘汰原因重构转折。','CGI10_DECISION'),ranking};
  if(!items.some(c=>c.route===selectedRoute))return fail(root+'selectedRoute','指定胜出候选的路线。');
  const chosen=items.find(c=>c.route===selectedRoute);
  let peakAdvice;
  if(!dynamicEffect(chosen)||effectOnly('feature_reveal',chosen.technique,'subject','cgi_tvc',request)){
    const alternatives=CGI_ROUTES[selectedRoute].techniques.filter(technique=>dynamicEffect({technique})&&
      !effectOnly('feature_reveal',technique,'subject','cgi_tvc',request)&&['surface_travel','scale_transition','gravity_motion'].includes(technique));
    peakAdvice=fail(root+'candidates.'+items.indexOf(chosen)+'.technique',
      '该主效果只能辅助展示。按商品动作重新选择本路线可用的 '+alternatives.join('、')+'，同时更新转折，勿仅换枚举。','CGI_PEAK_ROUTE_CONFLICT');
  }
  const {duplicate,winner}=decideAds({...s,shots:[],visualDesign:{...s.visualDesign,creativeSelection:{...selection,selectedRoute}}},request);
  if(duplicate)return fail(root+'candidates','三案须有不同的转折和换品理由。','CGI10_REPEAT');
  if(winner.problems.length)return {...fail(root+'candidates.'+items.findIndex(c=>c.route===winner.route),winner.problems.join('。'),'CGI10_DECISION'),...(ranking?{ranking}:{})};
  return {ready:true,selectedRoute,...(peakAdvice?{peakAdvice}:{}),...(ranking?{ranking}:{}),...(winner.warnings.length?{warning:winner.warnings[0]}:{})};
}

// Advisory only. Partial drafts can be written out of order.
export function creativeWarnings({storyboard:s,creative,title}){
  const warnings=[];
  const add=(code,path,message)=>warnings.push({code,path,message});
  const v=s.visualDesign,idea=v?.productIdea,product=primaryProduct(s);
  if(product?.name&&creative.request.subject&&!matchesProductName(product.name,creative.request))
    add('CGI_IDEA_IDENTITY_MISMATCH','subject.'+product.id+'.name','核心商品名应为「'+creative.request.subject+'」，外观与示意说明另填 appearance、knowledge。');
  for(const subject of s.visualBible.subjects){
    subject.knowledge?.facts?.forEach((fact,i)=>{
      if(fact?.basis!=='user'||!fact.statement||!fact.aspect)return;
      if(subject===product&&identityEvidence(product,creative.request,fact))return;
      const evidence=cleanEvidenceText(fact.evidence),name=cleanEvidenceText(creative.request.subject);
      if(!evidence||(evidence===name?fact.aspect!=='identity':!(creative.request.facts??[]).some(x=>cleanEvidenceText(x)===evidence)))
        add('PRODUCT_USER_FACT_UNSUPPORTED','subject.'+subject.id+'.knowledge.facts.'+i+'.evidence','请逐字引用用户提供的事实。商品名仅支持身份，未知属性放入 unknowns。');
    });
    if(subject.knowledge?.identityKind==='specific'&&subject.knowledge.facts?.some(f=>f.basis==='general'))
      add('PRODUCT_SPECIFIC_GUESS','subject.'+subject.id+'.knowledge.facts','具体商品不能把常识当事实。缺依据时保留原名，外观按示意处理，未知项放入 unknowns。');
  }
  let selection=v?.creativeSelection;
  if(selection?.candidates?.length===1&&!Object.hasOwn(selection,'selectedRoute')&&creativeDepth(creative.request)==='quick'){
    selection={...selection,selectedRoute:selection.candidates[0]?.route};
  }
  if(!creative.request.origin&&selection?.candidates?.some(c=>c?.route==='origin_metaphor'))
    add('CREATIVE_ORIGIN_UNKNOWN','visualDesign.creativeSelection.candidates','商品名不能证明实际产地，请改用有依据的商品特征，不声明真实产地。');
  const selected=selection?.candidates?.find(c=>c?.route===selection.selectedRoute);
  if(selected?.concept&&s.campaign?.concept&&selected.concept!==s.campaign.concept)
    add('CREATIVE_SELECTED_NOT_EXECUTED','campaign.concept','须与选中候选的 concept 逐字一致。修改时同步两处，未填可自动沿用。');
  selection?.candidates?.forEach((c,index)=>{
    if(c?.concept){
      const physics=physicalAdvice(c.concept,creative.request);
      if(physics)add('MOTION_FORCE_REVIEW','visualDesign.creativeSelection.candidates.'+index+'.concept',physics);
    }
    if(c?.concept&&c.feature?.basis&&fluidUnknown(c))
      add('CREATIVE_CANDIDATE_FLUID_UNKNOWN','visualDesign.creativeSelection.candidates.'+index+'.concept','无法证明内部液体。若实际为外附介质，请写明来源，否则换用有依据的效果。');
  });
  if([1,3].includes(selection?.candidates?.length)&&Array.from(selection.candidates).every(c=>Object.keys(decisionLimits).every(k=>typeof c?.[k]==='string'))){
    const decision=decideAds({...s,visualDesign:{...v,creativeSelection:selection}},creative.request);
    if(decision.duplicate)add('CGI10_REPEAT','visualDesign.creativeSelection.candidates','三案不能复用转折或换品理由。');
    const winner=decision.winner;
    if(winner?.problems.length)add('CGI10_DECISION','visualDesign.creativeSelection.candidates.'+selection.candidates.indexOf(selected),winner.problems.join('。')+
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
  for(const effect of v?.effects??[]){
    const shot=s.shots.find(x=>x.id===effect.shotId);
    if(!shot)continue;
    const climax=shot.id===v.climaxShotId;
    if(climax&&selected?.technique&&effect.technique&&effect.technique!==selected.technique)
      add('CREATIVE_SELECTED_NOT_EXECUTED','effect.'+shot.id+'.technique','高潮效果与选中候选不一致，请同步候选与实际动作。');
    checkEffect({...effect,technique:effect.technique??(climax?selected?.technique:undefined)},shot,
      (code,_severity,_message,advice)=>add(code,code==='VISUAL_EFFECT_STILL_CONFLICT'?'shot.'+shot.id+'.beat.subjectMotion':'effect.'+shot.id,advice));
  }
  const gap=missingOpeningEffect(s,end);
  if(gap&&s.shots.some(shot=>shot.id===gap.id&&shot.action))add('CGI_HOOK_TOO_LATE','effect.'+gap.id+'.technique',gap.message);
  // Advisory only. A requested pace, reference or shot count takes priority.
  if(commercial&&end===15000&&s.shots.length>=3&&
      recommendShotPacing(creative.request,15,{approach:v.approach,commercialDesignRequired:true})?.mode==='suggested'){
    const ordered=s.shots.filter(x=>Number.isInteger(x.startMs)).sort((a,b)=>a.startMs-b.startMs);
    const first=ordered.slice(0,3);
    if(gap&&first.length===3&&first[0].startMs===0&&first.every((shot,i)=>
      (!i||shot.startMs===first[i-1].endMs)&&['environment','still'].includes(shot.beat?.subjectMotion)&&
      ['push_in','pull_out','orbit','track'].includes(shot.camera?.movement))){
      add('CGI_OPENING_PACING','shot.'+first[0].id+'.action','前三镜主要靠运镜或环境变化。把商品特征引发的转折提前到前三秒，合并重复的展示。');
    }
    const last=ordered.at(-1);
    if(last?.endMs===end&&last.id===heroId&&hero?.kind==='hold'&&last.endMs-last.startMs>2500)
      add('CGI_ENDING_PACING','shot.'+last.id+'.startMs','末镜静止超过 2.5 秒。若没有阅读或辨识需求，可将留停缩至 1–2 秒，余时留给高潮动作，同步前镜结束时间。');
  }
  const peak=s.shots.find(shot=>shot.id===v?.climaxShotId);
  for(const event of events){
    const shot=s.shots.find(x=>x.id===event.shotId);
    if(!shot||!event.kind)continue;
    const path='motionEvent.'+event.shotId;
    const motionText=[shot.action,event.causality?.driver,event.causality?.response,event.trajectory].join('。');
    for(const conflict of physicalConflicts(motionText,creative.request))add('CGI10_PHYSICS',path+'.causality.driver',conflict);
    const physics=physicalAdvice(motionText,creative.request);
    if(physics)add('MOTION_FORCE_REVIEW',path+'.causality.driver',physics);
    if(event.turnMs!==undefined&&(event.kind==='hold'||event.turnMs<=shot.startMs||event.turnMs>=shot.endMs))
      add('MOTION_TURN_RANGE',path+'.turnMs','留停不填转折时点，运动转折必须严格位于本镜起止之间，使用全片毫秒。');
    if(event.kind!=='hold'&&event.midState&&event.tempo&&shot.action){
      const missing=['turnMs','driver','response'].filter(k=>k==='turnMs'?event.turnMs===undefined:!event.causality?.[k]);
      if(missing.length)add('MOTION_CAUSE_REQUIRED',path,'请补齐本镜的 '+missing.join('、')+'。');
    }
  }
  if(events.length){
    const missing=parts.motionArt.required.filter(k=>!v.motionDesign.art?.[k]?.trim());
    if(missing.length)add('MOTION_ART_REQUIRED','motionArt','请合并补齐 motionArt 的 '+missing.join('、')+'。');
  }
  if(peak){
    const effect=v.effects?.find(e=>e.shotId===peak.id);
    if(effect?.technique&&['cgi_tvc','hybrid_tvc'].includes(v.approach)&&!dynamicEffect(effect))
      add('CGI_CLIMAX_TOO_PASSIVE','effect.'+peak.id+'.technique','当前效果仅用于辅助展示。让整品转动揭示特征，候选和主效果同用 surface_travel，事件用 reveal、载体 feature、本体动作 subject。若属于重力运动则改用 gravity_motion 和 gravity，并单独留尾镜。');
    if(commercial&&peak.action&&feature?.statement&&travelOnly(peak.action,feature.statement,creative.request,recommendCgiIndustry(creative.request).id))
      add('CGI9_EMPTY_PEAK','shot.'+peak.id+'.action','高潮只有位移。让镜头揭示商品特征引起的可见变化，同步候选 payoff、高潮动作和运动反馈，勿原样重编。');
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
