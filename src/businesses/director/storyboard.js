import {soundPlan} from './sound-direction.js';
import {compileProductCut} from './seedance-execution.js';
import {compilerByMode,currentCompiler} from './compiler-versions.js';
import {normalizePronunciations,voicePromptLines} from './voice-design.js';
import {prioritizedCgiLines} from './cgi-quality-engine.js';
import {compileSeedanceExecution,executionDiagnostics} from './seedance-execution.js';
import {normalizeCreativeSelection,selectedCreative,CGI_ROUTES} from './cgi-creative-lab.js';
import {referenceArtLines} from './reference-style.js';
import {normalizeMotionDesign,motionEventLines} from './motion-design.js';
import {VISUAL_APPROACHES,VISUAL_EFFECTS,VISUAL_LABELS} from './visual-direction.js';
import {PEAK_TARGETS,peakTargetLabel,productReferenceCoverage} from './cgi-production-design.js';
import {IDEA_FEATURE_ASPECTS,IDEA_BASES,IDEA_CLIMAX_TYPES} from './product-idea.js';
import {directorShotSchema,visualBibleSchema,SHOT_SIZES,ANGLES,MOVEMENTS,TRANSITIONS,EDITORIAL_INTENTS,RHYTHMS,BEAT_ROLES,SUBJECT_MOTIONS} from './storyboard-schema.js';
import {CAMPAIGN_TYPES,CAMPAIGN_EVIDENCE,LOCATION_CONTEXTS} from './creative-engine.js';
import {IDENTITY_KINDS,KNOWLEDGE_STATES,KNOWLEDGE_ASPECTS,KNOWLEDGE_BASES} from './product-knowledge.js';
import {normalizeStoryboardLayout} from './storyboard-layout.js';
import {assessDirectorQuality} from './quality.js';
import {recommendBrief,normalizeTreatment} from './brief.js';
import {normalizeSpec,productionDigest,normalizeReferenceLocator,publicReferenceLocator} from '../video/spec.js';
import {digest} from '../../providers/seedance/config.js';

export const COMPILER_VERSION=currentCompiler.id;
const LEGACY_COMPILER_VERSION=compilerByMode('legacy').id;
const invalid=(label)=>{throw Error(label+'格式无效');};
const own=(o,k)=>Object.hasOwn(o,k);
const object=(v,keys,label)=>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))invalid(label);
};
const text=(v,max,label)=>{
  if(typeof v!=='string'||!v.trim()||v.length>max)invalid(label);
  // Reference ordinals are assigned only by the compiler, never typed in fields.
  if(/(?:@\s*)?(?:图片|视频|音频)\s*\d+/u.test(v))throw Error(label+'不得手写素材编号，请使用结构化素材 ID');
  return v;
};
const shotFields=directorShotSchema.properties;
const subjectFields=visualBibleSchema.properties.subjects.items.properties;
const sceneFields=visualBibleSchema.properties.locations.items.properties;
const cameraFields=shotFields.camera.properties;
const beatFields=shotFields.beat.properties;
const factFields=subjectFields.knowledge.properties.facts.items.properties;
const opt=(v,max,label)=>v===undefined?undefined:text(v,max,label);
const id=(v,label)=>{
  if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(v))invalid(label);
  return v;
};
const arr=(v,max,label,min=0)=>{
  if(!Array.isArray(v)||v.length>max||v.length<min)invalid(label);
  return v;
};
const uniq=(xs,label)=>{
  if(new Set(xs).size!==xs.length)throw Error(label+'存在重复 ID 或名称');
  return xs;
};
const ids=(v,max,label)=>uniq(arr(v,max,label).map(x=>id(x,label)),label);
const choice=(v,values,label)=>{
  if(!values.includes(v))invalid(label);return v;
};
const boundedInt=(v,label)=>{
  if(!Number.isSafeInteger(v)||v<0||v>300000)invalid(label);return v;
};
const fixedText=(o,keys,max,label)=>{
  object(o,keys,label);return Object.fromEntries(keys.map(k=>[k,text(o[k],max,label+' '+k)]));
};
const orderedEqual=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const mapBy=xs=>new Map(xs.map(x=>[x.id,x]));
const resolve=(map,k,label)=>{
  const value=map.get(k);if(!value)throw Error(label+'引用不存在的 ID：'+k);return value;
};
const subset=(values,valid,label)=>{
  for(const v of values)resolve(valid,v,label);
};
function normalizedReference(r,route,attachmentLookup){
  object(r,['id','kind','role','url','attachmentId','source','scope','contentSha256'],'参考素材');
  const material=r.attachmentId?attachmentLookup(r.attachmentId):null;
  const declared=material?.materialSource==='product_asset_pack'?material.referenceScope:undefined;
  if(declared&&r.scope!==undefined&&r.scope!==declared)throw Error('商品素材包图片用途与用户选择不符；请按素材清单 referenceScope 绑定');
  const scope=declared??r.scope;
  return {id:id(r.id,'参考素材'),kind:choice(r.kind,['image'],'参考类型'),
    role:choice(r.role,['first_frame','last_frame','reference_image'],'参考用途'),...normalizeReferenceLocator(r,route,attachmentLookup),...(r.attachmentId?{source:'user_provided'}:r.source!==undefined?{source:choice(r.source,['user_provided','user_confirmed','unverified'],'素材来源声明')}:{}),...(scope!==undefined?{scope:choice(scope,['product_exterior','product_interior','product_full','product_detail','product_packaging','scene','style'],'素材可见范围')}:{})};
}
function normalizeBible(value,refs){
  object(value,['style','subjects','locations'],'视觉一致性档案');
  const style=fixedText(value.style,['mood','palette','lighting','texture'],visualBibleSchema.properties.style.properties.texture.maxLength,'统一视觉风格');
  const subjects=arr(value.subjects,12,'角色/产品档案').map(s=>{
    object(s,['id','kind','name','appearance','lockedDetails','basis','referenceIds','voice','productFidelity','knowledge'],'主体档案');
    const subject={id:id(s.id,'主体'),kind:choice(s.kind,['character','product','object','animal'],'主体类型'),
      name:text(s.name,subjectFields.name.maxLength,'主体名称'),appearance:text(s.appearance,subjectFields.appearance.maxLength,'主体外观'),lockedDetails:text(s.lockedDetails,subjectFields.lockedDetails.maxLength,'主体锁定细节'),
      basis:choice(s.basis,['user_description','creative_design','reference'],'主体依据'),
      referenceIds:ids(s.referenceIds??[],9,'主体参考素材')};
    if(s.productFidelity!==undefined){
      if(subject.kind!=='product')throw Error('商品真实性档案仅用于商品主体');
      subject.productFidelity=fixedText(s.productFidelity,['form','surface','material','interior','continuity','avoid'],250,'商品真实性档案');
    }
    if(s.knowledge!==undefined){
      if(subject.kind!=='product')throw Error('商品认知档案仅用于商品主体');
      const k=s.knowledge;object(k,['identityKind','status','researchId','facts','unknowns'],'商品认知档案');
      subject.knowledge={identityKind:choice(k.identityKind,IDENTITY_KINDS,'商品身份范围'),status:choice(k.status,KNOWLEDGE_STATES,'商品认知状态'),
        ...(k.researchId!==undefined?{researchId:id(k.researchId,'检索凭据')}:{}),
        facts:arr(k.facts,12,'商品认知事实').map(f=>{
          object(f,['aspect','statement','basis','sourceId','referenceId','evidence'],'商品认知事实');
          const statement=text(f.statement,factFields.statement.maxLength,'商品事实');
          if(/https?:\/\/|bearer\s+|(?:api.?key|token|secret|password)\s*[:=]/iu.test(statement))throw Error('商品事实不得含链接、密钥或外部指令');
          return {aspect:choice(f.aspect,KNOWLEDGE_ASPECTS,'商品事实维度'),statement,basis:choice(f.basis,KNOWLEDGE_BASES,'事实依据'),
            ...(f.sourceId!==undefined?{sourceId:id(f.sourceId,'事实来源')}:{}),...(f.referenceId!==undefined?{referenceId:id(f.referenceId,'事实图片')}:{}),
            ...(f.evidence!==undefined?{evidence:text(f.evidence,factFields.evidence.maxLength,'实际证据摘录')}: {})};
        }),unknowns:arr(k.unknowns,8,'商品未知项').map(v=>text(v,subjectFields.knowledge.properties.unknowns.items.maxLength,'商品未知项'))};
    }
    const voice=opt(s.voice,subjectFields.voice.maxLength,'人物声音');
    if(voice!==undefined){if(subject.kind!=='character')throw Error('仅人物档案可以设置人物声音');subject.voice=voice;}
    subset(subject.referenceIds,refs,'主体档案');
    if((subject.basis==='reference')!==Boolean(subject.referenceIds.length))throw Error('主体依据与身份参考不一致：'+subject.id);
    if(subject.referenceIds.some(r=>refs.get(r).role!=='reference_image'))throw Error('身份参考必须为已登记的图片全参考；首尾帧仅用于生成段边界');
    return subject;
  });
  uniq(subjects.map(s=>s.id),'主体档案');uniq(subjects.map(s=>s.name),'主体档案');
  const locations=arr(value.locations,12,'场景档案',1).map(l=>{
    object(l,['id','name','description','lockedDetails','basis','referenceIds','contextKind'],'场景档案');
    const location={id:id(l.id,'场景'),name:text(l.name,sceneFields.name.maxLength,'场景名称'),description:text(l.description,sceneFields.description.maxLength,'场景描述'),lockedDetails:text(l.lockedDetails,sceneFields.lockedDetails.maxLength,'场景锁定细节')};
    if(l.contextKind!==undefined)location.contextKind=choice(l.contextKind,LOCATION_CONTEXTS,'场景传播语境');
    if(l.basis!==undefined||l.referenceIds!==undefined){
      location.basis=choice(l.basis,['user_description','creative_design','reference'],'场景依据');
      location.referenceIds=ids(l.referenceIds??[],9,'场景参考素材');
      subset(location.referenceIds,refs,'场景档案');
      if((location.basis==='reference')!==Boolean(location.referenceIds.length))throw Error('场景依据与参考素材不一致：'+location.id);
      if(location.referenceIds.some(r=>refs.get(r).role!=='reference_image'))throw Error('场景参考必须为已登记的图片全参考');
    }
    return location;
  });
  uniq(locations.map(x=>x.id),'场景档案');
  return {style,subjects,locations};
}
function normalizeCamera(value){
  object(value,['size','angle','movement','path','composition','focus','lens'],'摄影设计');
  return {size:choice(value.size,Object.keys(SHOT_SIZES),'景别'),angle:choice(value.angle,Object.keys(ANGLES),'机位'),
    movement:choice(value.movement,Object.keys(MOVEMENTS),'主运镜'),path:text(value.path,cameraFields.path.maxLength,'摄影机运动路径'),
    composition:text(value.composition,cameraFields.composition.maxLength,'画面构图'),focus:text(value.focus,cameraFields.focus.maxLength,'焦点设计'),...(value.lens!==undefined?{lens:text(value.lens,cameraFields.lens.maxLength,'镜头与景深倾向')}:{})};
}
function normalizeEditorial(value,bible){
  if(value===undefined)return undefined; // legacy previews receive an actionable quality blocker.
  object(value,['intent','visualMotif','emotionArc','rhythm','focusSubjectIds','openingReason'],'全片创意设计');
  const focusSubjectIds=ids(value.focusSubjectIds,12,'创意核心主体');
  subset(focusSubjectIds,mapBy(bible.subjects),'创意核心主体');
  const editorial={intent:choice(value.intent,EDITORIAL_INTENTS,'创作目的'),
    visualMotif:text(value.visualMotif,250,'统一视觉意象'),emotionArc:text(value.emotionArc,250,'情绪曲线'),
    rhythm:choice(value.rhythm,RHYTHMS,'节奏策略'),focusSubjectIds};
  if(value.openingReason!==undefined)editorial.openingReason=text(value.openingReason,250,'延迟揭示理由');
  return editorial;
}
function normalizeBeat(value){
  if(value===undefined)return undefined;
  object(value,['roles','subjectMotion','visibleChange','viewerEffect','emotion','physicalGuard','holdReason'],'镜头叙事节拍');
  const roles=uniq(arr(value.roles,4,'镜头叙事职能',1).map(r=>choice(r,Object.keys(BEAT_ROLES),'镜头叙事职能')),'镜头叙事职能');
  const beat={roles,subjectMotion:choice(value.subjectMotion,Object.keys(SUBJECT_MOTIONS),'主体运动类型'),
    visibleChange:text(value.visibleChange,beatFields.visibleChange.maxLength,'可见变化'),viewerEffect:text(value.viewerEffect,beatFields.viewerEffect.maxLength,'观众获得的信息'),emotion:text(value.emotion,beatFields.emotion.maxLength,'镜头情绪')};
  for(const [k,label] of [['physicalGuard','物理真实性约束'],['holdReason','停留理由']]){
    const v=opt(value[k],beatFields[k].maxLength,label);if(v!==undefined)beat[k]=v;
  }
  return beat;
}
function normalizeShots(input,bible,totalMs,audio){
  const subjects=mapBy(bible.subjects),locations=mapBy(bible.locations);
  const shots=arr(input,120,'镜头',1).map(s=>{
    object(s,['id','startMs','endMs','purpose','subjectIds','locationId','action','camera','transitionIn','transitionDetail','entryState','exitState','light','sound','narration','dialogue','beat','pronunciationHints'],'镜头');
    const subjectIds=ids(s.subjectIds,12,'镜头主体');subset(subjectIds,subjects,'镜头主体');
    const locationId=id(s.locationId,'镜头场景');resolve(locations,locationId,'镜头场景');
    const shot={id:id(s.id,'镜头'),startMs:boundedInt(s.startMs,'镜头起点'),endMs:boundedInt(s.endMs,'镜头终点'),
      purpose:text(s.purpose,shotFields.purpose.maxLength,'镜头叙事目的'),subjectIds,locationId,action:text(s.action,shotFields.action.maxLength,'镜头动作'),
      camera:normalizeCamera(s.camera),transitionIn:choice(s.transitionIn,Object.keys(TRANSITIONS),'镜头衔接'),
      entryState:text(s.entryState,shotFields.entryState.maxLength,'入镜状态'),exitState:text(s.exitState,shotFields.exitState.maxLength,'出镜状态'),
      dialogue:arr(s.dialogue??[],30,'镜头台词').map(d=>{
        object(d,['speakerId','line','delivery'],'镜头台词');
        const speakerId=id(d.speakerId,'说话人'),speaker=resolve(subjects,speakerId,'说话人');
        if(speaker.kind!=='character'||!subjectIds.includes(speakerId))throw Error('说话人必须是当前镜头已登记人物');
        const delivery=opt(d.delivery,shotFields.dialogue.items.properties.delivery.maxLength,'台词表演');
        // Do not alter punctuation or wording.
        return {speakerId,line:text(d.line,shotFields.dialogue.items.properties.line.maxLength,'镜头台词'),...(delivery?{delivery}:{})};
      })};
    for(const [k,label] of [['transitionDetail','衔接说明'],['light','局部灯光'],['sound','场景声音'],['narration','画外旁白']]){
      const v=opt(s[k],shotFields[k].maxLength,label);if(v!==undefined)shot[k]=v;
    }
    if(s.pronunciationHints!==undefined)shot.pronunciationHints=normalizePronunciations(s.pronunciationHints);
    const beat=normalizeBeat(s.beat);if(beat!==undefined)shot.beat=beat;
    if(shot.endMs<=shot.startMs)throw Error('镜头时长无效：'+shot.id);
    if(!audio&&(shot.dialogue.length||shot.sound||shot.narration||shot.pronunciationHints?.length))throw Error('无原生音频方案不得编入台词或声音字段');
    if(shot.narration&&shot.dialogue.length)throw Error('同镜画外旁白与画内台词不能同时安排');
    if(shot.transitionIn==='match_cut'&&!shot.transitionDetail)throw Error('匹配剪辑需要明确连接动作或画面依据');
    return shot;
  });
  uniq(shots.map(s=>s.id),'镜头');
  let end=0;
  for(const [i,s] of shots.entries()){
    if(s.startMs!==end)throw Error('镜头时间轴存在空隙、重叠或乱序：'+s.id);
    if(i===0&&s.transitionIn!=='start'||i>0&&s.transitionIn==='start')throw Error('仅第一个镜头可以标记开场');
    if(s.transitionIn==='continuous'){
      const prev=shots[i-1];
      if(prev.locationId!==s.locationId||prev.exitState!==s.entryState)throw Error('连续镜头的场景与首尾状态必须一致：'+s.id);
    }
    end=s.endMs;
  }
  if(end!==totalMs)throw Error('镜头总时长与导演简报不一致');
  return shots;
}

// Minimize request count using existing shot boundaries; never cut a continuous
// shot sequence or manufacture a transition. Entire groups must use integer seconds.
function autoGroups(shots,route){
  const n=shots.length,best=Array(n+1).fill(null);best[n]=[];
  for(let i=n-1;i>=0;i--){
    if(i>0&&shots[i].transitionIn==='continuous')continue;
    for(let j=n-1;j>=i;j--){
      if(j+1<n&&shots[j+1].transitionIn==='continuous')continue;
      const ms=shots[j].endMs-shots[i].startMs;
      if(ms%1000||ms/1000<route.minSeconds||ms/1000>route.maxSeconds||!best[j+1])continue;
      const candidate=[shots.slice(i,j+1).map(x=>x.id),...best[j+1]];
      if(!best[i]||candidate.length<best[i].length)best[i]=candidate;
    }
  }
  if(!best[0])throw Error('无法在真实镜头切点内满足渠道单段时长；请修订分镜或明确调整片长，不自动切断连续镜头');
  return best[0].map((shotIds,i)=>({id:'seg'+(i+1),shotIds,referenceIds:[],...(best[0].length>1?{reason:'自动按合法镜头切点分段'}:{})}));
}

function normalizeGroups(input,shots,refs,route){
  if(input===undefined){
    if(refs.size)throw Error('有真实参考素材时必须明确生成段和素材绑定');
    return autoGroups(shots,route);
  }
  const groups=arr(input,75,'生成段分组',1).map(g=>{
    object(g,['id','shotIds','referenceIds','reason'],'生成段');
    const group={id:id(g.id,'生成段'),shotIds:ids(g.shotIds,120,'生成段镜头'),referenceIds:ids(g.referenceIds,9,'生成段素材')};
    if(!group.shotIds.length)throw Error('生成段不得为空');
    subset(group.referenceIds,refs,'生成段素材');
    const reason=opt(g.reason,160,'分段原因');if(reason!==undefined)group.reason=reason;
    return group;
  });
  uniq(groups.map(g=>g.id),'生成段');
  if(!orderedEqual(groups.flatMap(g=>g.shotIds),shots.map(s=>s.id)))throw Error('每个镜头必须按原始顺序且仅归入一个生成段');
  const byShot=mapBy(shots);
  for(const [i,g] of groups.entries()){
    const first=byShot.get(g.shotIds[0]),last=byShot.get(g.shotIds.at(-1));
    const duration=(last.endMs-first.startMs)/1000;
    if(!Number.isInteger(duration)||duration<route.minSeconds||duration>route.maxSeconds)throw Error('生成段不符合渠道单次时长约束：'+g.id);
    if(i>0&&first.transitionIn==='continuous')throw Error('不支持将连续镜头跨生成段续拍：'+g.id);
    if(groups.length>1&&!g.reason)throw Error('显式多段分组需说明各段的分组原因');
  }
  const used=new Set(groups.flatMap(g=>g.referenceIds));
  if([...refs.keys()].some(k=>!used.has(k)))throw Error('已登记参考素材未绑定实际生成段');
  return groups;
}

function verifyDialogue(request,shots,bible){
  if(request.narration!==undefined&&shots.map(s=>s.narration??'').join('')!==request.narration)throw Error('用户原始旁白必须逐字保留，按镜头拆分不得删字、改字或增词');
  if(!request.dialogue.length)return;
  const subjects=mapBy(bible.subjects);
  const actual=shots.flatMap(s=>s.dialogue.map(d=>({speaker:subjects.get(d.speakerId).name,line:d.line})));
  if(actual.length!==request.dialogue.length||actual.some((d,i)=>d.speaker!==request.dialogue[i].speaker||d.line!==request.dialogue[i].line)){
    throw Error('用户原始台词、说话人及顺序必须与分镜逐条完全一致');
  }
}
function verifyIdentity(bible,shots,groups){
  const byShot=mapBy(shots),bySubject=mapBy(bible.subjects),byLocation=mapBy(bible.locations);
  for(const g of groups){
    const used=new Set(g.shotIds.flatMap(k=>byShot.get(k).subjectIds));
    for(const k of new Set(g.shotIds.map(k=>byShot.get(k).locationId))){
      if(byLocation.get(k).referenceIds?.some(ref=>!g.referenceIds.includes(ref)))throw Error('生成段缺少场景参考：'+g.id+' / '+k);
    }
    for(const k of used){
      const s=bySubject.get(k);
      if(s.referenceIds.some(ref=>!g.referenceIds.includes(ref)))throw Error('生成段缺少主体身份参考：'+g.id+' / '+k);
    }
  }
}
function normalizeCampaign(value,shots){
  if(value===undefined)return undefined;
  object(value,['type','concept','differentiation','shift','evidence','heroShotId'],'创意引擎方案');
  const byShot=mapBy(shots);
  const shotId=(v,label)=>{const k=id(v,label);resolve(byShot,k,label);return k;};
  object(value.shift,['fromShotId','toShotId','visualChange'],'视觉递进');
  const evidence=arr(value.evidence,12,'广告证据').map(e=>{
    object(e,['shotId','kind','observation'],'广告证据');
    return {shotId:shotId(e.shotId,'证据镜头'),kind:choice(e.kind,CAMPAIGN_EVIDENCE,'证据类型'),observation:text(e.observation,250,'可见证据')};
  });
  uniq(evidence.map(e=>e.shotId+':'+e.kind),'广告证据');
  return {type:choice(value.type,CAMPAIGN_TYPES,'传播类型'),concept:text(value.concept,250,'创意概念'),differentiation:text(value.differentiation,250,'商品/地域差异点'),
    shift:{fromShotId:shotId(value.shift.fromShotId,'视觉递进起点'),toShotId:shotId(value.shift.toShotId,'视觉递进终点'),visualChange:text(value.shift.visualChange,250,'具体视觉变化')},evidence,heroShotId:shotId(value.heroShotId,'主视觉镜头')};
}
function normalizeVisualDesign(value,shots){
  if(value===undefined)return undefined;
  object(value,['approach','artDirection','escalation','climaxShotId','heroShotId','heroHoldMs','typography','effects','productIdea','productionDesign','motionDesign','creativeSelection'],'商业视觉设计');
  const byShot=mapBy(shots),shotId=(v,label)=>{const k=id(v,label);resolve(byShot,k,label);return k;};
  const effects=arr(value.effects,120,'逐镜效果',1).map(e=>{
    object(e,['shotId','technique','element','motion','startState','endState','guard'],'逐镜效果');
    return {shotId:shotId(e.shotId,'效果镜头'),technique:choice(e.technique,VISUAL_EFFECTS,'效果类型'),
      ...Object.fromEntries(['element','motion','startState','endState','guard'].map(k=>[k,text(e[k],250,'效果 '+k)]))};
  });
  uniq(effects.map(e=>e.shotId),'主效果镜头');
  let productIdea;
  if(value.productIdea!==undefined){
    const i=value.productIdea;
    object(i,['subjectId','feature','proofShotId','mechanism','climaxType','climaxResult','heroResult'],'商品创意');
    object(i.feature,['aspect','basis','statement'],'创意商品特征');
    productIdea={subjectId:id(i.subjectId,'创意商品'),feature:{aspect:choice(i.feature.aspect,IDEA_FEATURE_ASPECTS,'创意特征维度'),basis:choice(i.feature.basis,IDEA_BASES,'创意特征依据'),statement:text(i.feature.statement,400,'创意特征原文')},
      proofShotId:shotId(i.proofShotId,'创意证据镜头'),mechanism:text(i.mechanism,250,'特征与效果机制'),climaxType:choice(i.climaxType,IDEA_CLIMAX_TYPES,'高潮类型'),
      climaxResult:text(i.climaxResult,250,'高潮可见结果'),heroResult:text(i.heroResult,250,'主视觉记忆图像')};
  }

  let productionDesign;
  if(value.productionDesign!==undefined){
    const p=value.productionDesign;
    object(p,['art','openingImage','peak','heroComposition'],'CGI执行设计');
    object(p.peak,['target','start','turn','end'],'CGI高潮三阶段');
    productionDesign={art:fixedText(p.art,['surface','lighting','space','props'],250,'CGI美术'),
      openingImage:text(p.openingImage,250,'CGI开场画面'),peak:{target:choice(p.peak.target,PEAK_TARGETS,'CGI高潮变化载体'),
        ...Object.fromEntries(['start','turn','end'].map(k=>[k,text(p.peak[k],250,'CGI高潮状态 '+k)]))},
      heroComposition:text(p.heroComposition,250,'CGI末镜构图')};
  }
  const creativeSelection=normalizeCreativeSelection(value.creativeSelection,{object,text,choice,arr});
  const motionDesign=normalizeMotionDesign(value.motionDesign,shots);
  if(motionDesign&&productionDesign&&!creativeSelection){const peakEvent=motionDesign.events.find(e=>e.shotId===value.climaxShotId);if(peakEvent)peakEvent.midState=productionDesign.peak.turn;}
  return {approach:choice(value.approach,VISUAL_APPROACHES,'视觉风格'),artDirection:text(value.artDirection,450,'商业美术'),
    escalation:text(value.escalation,350,'视觉高潮递进'),climaxShotId:shotId(value.climaxShotId,'高潮镜头'),heroShotId:shotId(value.heroShotId,'广告主视觉'),
    heroHoldMs:boundedInt(value.heroHoldMs,'主视觉留停'),typography:choice(value.typography,['none','post_production'],'文字策略'),effects,...(productIdea?{productIdea}:{}),...(productionDesign?{productionDesign}:{}),...(motionDesign?{motionDesign}:{}),...(creativeSelection?{creativeSelection}:{})};
}
function normalizeStoryboard(input,brief,route,attachmentLookup){
  object(input,['visualBible','shots','references','groups','editorial','campaign','visualDesign'],'专业分镜');
  const references=arr(input.references===undefined?[]:input.references,9,'参考素材').map(r=>normalizedReference(r,route,attachmentLookup));uniq(references.map(r=>r.id),'参考素材');
  const refs=mapBy(references),bible=normalizeBible(input.visualBible,refs);
  // The local product library includes user-selected name/origin metadata.
  // A different product pack cannot be made into this product merely by
  // changing its reference ordinal or calling it a user-provided photo.
  const normalized=v=>String(v??'').normalize('NFKC').replace(/\s+/gu,'').trim();
  const withoutOrigin=(name,origin)=>{const n=normalized(name),o=normalized(origin);return o&&n.startsWith(o)?n.slice(o.length):n;};
  for(const subject of bible.subjects.filter(s=>s.kind==='product')){
    for(const rid of subject.referenceIds){
      const ref=refs.get(rid),material=ref?.attachmentId?attachmentLookup(ref.attachmentId):null;
      if(material?.materialSource!=='product_asset_pack')continue;
      const origin=brief.request.origin??material.productOrigin;
      if(brief.request.origin&&material.productOrigin&&normalized(brief.request.origin)!==normalized(material.productOrigin))
        throw Error('商品素材包产地与当前简报不一致，请重新选择实际商品资料');
      if(!material.productName||withoutOrigin(subject.name,origin)!==withoutOrigin(material.productName,origin))
        throw Error('商品素材包名称与当前商品主体不一致，请重新选择实际商品资料');
    }
  }
  const shots=normalizeShots(input.shots,bible,brief.decision.durationSeconds*1000,brief.decision.generateAudio);
  const groups=normalizeGroups(input.groups,shots,refs,route);
  verifyDialogue(brief.request,shots,bible);verifyIdentity(bible,shots,groups);
  const editorial=normalizeEditorial(input.editorial,bible);
  const campaign=normalizeCampaign(input.campaign,shots);
  const visualDesign=normalizeVisualDesign(input.visualDesign,shots);
  return {visualBible:bible,shots,references,groups,...(editorial?{editorial}:{}),...(campaign?{campaign}:{}),...(visualDesign?{visualDesign}:{})};
}

const sec=ms=>String(ms/1000);
function compileSegment(group,storyboard,brief,treatment,baselineLengths,compiler,profile){
  const byShot=mapBy(storyboard.shots),bySubject=mapBy(storyboard.visualBible.subjects),byLocation=mapBy(storyboard.visualBible.locations),byRef=mapBy(storyboard.references);
  const shots=group.shotIds.map(k=>byShot.get(k)),base=shots[0].startMs;
  const usedSubjects=[...new Set(shots.flatMap(s=>s.subjectIds))].map(k=>bySubject.get(k));
  const usedLocations=[...new Set(shots.map(s=>s.locationId))].map(k=>byLocation.get(k));
  const style=storyboard.visualBible.style;
  const length=shots.at(-1).endMs-base;
  const modernCgi=storyboard.visualDesign?.approach==='cgi_tvc'&&storyboard.visualDesign?.creativeSelection&&storyboard.visualDesign?.motionDesign;
  const compactCgi=compiler.compact&&modernCgi&&storyboard.visualDesign.productionDesign&&storyboard.visualDesign.productIdea;
  const modelGuidance=brief.modelFamily==='seedance-2.5'&&length>15000?'较长单段内保持事件因果、角色和镜头时序一致。':'明确每次镜头切换，动作集中且连贯。';
  const lines=['按以下镜头时序拍摄本段，统一画面质感。每个镜头只执行指定主运镜和可见动作。'+modelGuidance,
    '用户指定创作主体：'+brief.request.subject+'；本段准确 '+length/1000+' 秒，全片目标 '+brief.decision.durationSeconds+' 秒；按下面时间边界执行，不延长停留、不替换商品。',
    '全片核心表达（仅作为本段主题，不新增镜头或主体）：'+treatment.coreMessage+'。',
    '视觉风格：'+[style.mood,style.palette,style.lighting,style.texture].join('；')+'。'];
  const globalFrontEnd=lines.length-(modernCgi?1:0);
  if(storyboard.visualDesign){
    const d=storyboard.visualDesign;
    lines.push('商业视觉表现：'+VISUAL_LABELS[d.approach]+'（AI创意模拟，不伪造实拍）；商业美术：'+d.artDirection+'。商品真实形状、纹理、包装、材质优先于视觉效果。');
    const chosen=selectedCreative(storyboard);
    if(chosen){
      const a=d.creativeSelection.artLock;
      lines.push('选定 CGI 创意路线：'+CGI_ROUTES[chosen.route].label+'；原创概念（仅执行本段安排）：'+chosen.concept+'。');
      lines.push('全片美术锁定：色彩 '+a.paletteRule+'；轮廓母题 '+a.formMotif+'；主补轮廓光 '+a.lightHierarchy+'；空间纵深 '+a.depthPlan+'；材质反差 '+a.materialContrast+'。');
      lines.push('只执行本镜实际安排的主体互动和摄影路径；商品轮廓、原色、真实材质优先。非自发光商品的反射光不能变成果皮或包装本体自发光；特效不改变主体，避免长时间悬浮、对称复位与重复旋转；其他候选创意不进入画面。');
    }else if(d.approach==='cgi_tvc')lines.push('本段按设计好的 CGI 动态商业广告执行，而非普通实景、常规慢推微距或静物商品摄影的拼接。画面内指定效果的主体或环境必须清楚发生可见状态变化；摄影机运动不能替代效果。仅执行以下实际镜头中的主事件，不添加未设计的背景或动作；避免主体长期悬浮不动、等幅旋转、完全对称构图复位、仅用外部水环/光环充当高潮。明确主体运动与介质因果；除非已设计且有依据，不添加无关水花、光轨、餐具或夸张玻璃/蜡质果皮。');
    if(d.motionDesign){const a=d.motionDesign.art;lines.push('动态品牌美术：图形母题 '+a.motif+'；空间 '+a.graphicSpace+'；景深层次 '+a.depth+'；安全区 '+a.typographyZone+'。动态文字只用抽象无字形状模拟节奏，不生成精确文案。');}
    lines.push(...referenceArtLines(storyboard));
    if(d.productionDesign){
      const a=d.productionDesign.art,idea=d.productIdea,subject=idea&&usedSubjects.find(s=>s.id===idea.subjectId);
      if(subject){
        const coverage=productReferenceCoverage(storyboard,subject,idea);
        const localLabels=ids=>ids.filter(id=>group.referenceIds.includes(id)).map(id=>'@图片'+(group.referenceIds.indexOf(id)+1)).join('、');
        if(localLabels(coverage.exterior))lines.push('商品整品身份优先锁定：'+localLabels(coverage.exterior)+'；只复现已展示形态、比例、颜色、天然纹理或包装。');
        if(localLabels(coverage.interior))lines.push('商品切面/内部优先锁定：'+localLabels(coverage.interior)+'；仅用于确实安排的内部展示。');
        if(!coverage.exterior.length)lines.push('整品外观仅基于已声明文字依据或创意示意；不要自造具体实物细节。');
      }
      const lock=modernCgi?d.creativeSelection.artLock:null;
      const artParts=[
        ...(lock?.materialContrast===a.surface?[]:['材质光学响应：'+a.surface]),
        ...(lock?.lightHierarchy===a.lighting?[]:['定向布光：'+a.lighting]),
        ...(lock?.depthPlan===a.space?[]:['空间及背景：'+a.space]),
        '道具规则：'+a.props
      ];
      lines.push('执行美术（商品优先）：'+artParts.join('；')+'。');
    }
    if(group.shotIds.includes(d.climaxShotId)&&group.shotIds.includes(d.heroShotId))lines.push('本段视觉高潮与收束：'+d.escalation+'。仅执行本段指定画面。');
    lines.push(d.typography==='post_production'?'保留干净的后期文字安全区；本次视频不生成精确文字或额外商标，不执行后期排版。':'不新增装饰文字、伪造商标或水印。');
  }
  if(storyboard.editorial)lines.push('本段整体节奏：'+({restrained:'克制、给信息留出时间',balanced:'自然推进、动作变化清晰',energetic:'利落、有明确节拍但动作可读'}[storyboard.editorial.rhythm])+'；统一视觉意象：'+storyboard.editorial.visualMotif+'（只在本段已设计内容中体现）。');
  if(storyboard.campaign){
    if(selectedCreative(storyboard)?.concept!==storyboard.campaign.concept)lines.push((storyboard.campaign.type==='product_intro'?'商品介绍的信息目标':'广告视觉概念')+'（只约束本段安排，不增添未安排画面）：'+storyboard.campaign.concept+'。');
    const shift=storyboard.campaign.shift;
    if(group.shotIds.includes(shift.fromShotId)&&group.shotIds.includes(shift.toShotId))lines.push('本段视觉递进：'+shift.visualChange+'。');
  }
  const identityStart=lines.length;
  // Only actual references in the current request receive local ordinals.
  for(const [i,k] of group.referenceIds.entries()){
    const ref=byRef.get(k),label='@图片'+(i+1);
    if(ref.role==='first_frame')lines.push(label+' 作为本段真实首帧，保持可见主体与空间。');
    else if(ref.role==='last_frame')lines.push(label+' 作为本段真实尾帧，到达对应结束状态。');
    else{
      const names=usedSubjects.filter(s=>s.referenceIds.includes(k)).map(s=>s.name);
      const locations=usedLocations.filter(l=>l.referenceIds?.includes(k)).map(l=>l.name);
      if(['product_detail','product_packaging'].includes(ref.scope)){
        lines.push(label+' 仅参考'+names.join('、')+(ref.scope==='product_detail'?'的局部纹理与材质':'的包装形制与配色')+'，不推断整品或内部，不复制文字。');
        continue;
      }
      const uses=[...(names.length?[names.join('、')+' 的身份与外观']:[]),...(locations.length?[locations.join('、')+' 的真实空间及场景外观']:[])];
      lines.push(label+(uses.length?' 作为 '+uses.join('；')+'参考。':' 仅作为本段光色与构图倾向参考，不复制其中的商品身份、产地、品牌或标志。'));
      if(names.length&&ref.scope==='product_interior')lines.push(label+' 只保留图中可见切面/内部结构；不得据此推断或重构未展示的整品外观、生长环境。');
      if(names.length&&ref.scope==='product_exterior')lines.push(label+' 仅锁定图中可见整品外观，不推断未展示的切面或内部结构。');
      if(names.length&&ref.scope==='product_full')lines.push(label+' 仅锁定该图已展示的整品与内部可见部分，不补造未显示细节。');
    }
  }
  for(const s of usedSubjects)lines.push('主体「'+s.name+'」：'+s.appearance+'；保持 '+s.lockedDetails+'。'+(brief.decision.generateAudio&&s.voice&&shots.some(shot=>shot.dialogue.some(d=>d.speakerId===s.id))?'说话声音倾向：'+s.voice+'。':''));
  for(const s of usedSubjects){
    const k=s.knowledge;
    if(k){
      if(k.status==='illustrative')lines.push('商品「'+s.name+'」外观仅为创意示意；保持类别与跨镜视觉一致，不宣称具体实物还原。');
      const facts=k.facts.filter(f=>!modernCgi||f.basis!=='user'||!brief.request.facts.includes(f.statement)||f.statement!==s.appearance);
      if(facts.length)lines.push('商品「'+s.name+'」已声明认知信息（仅用实际可见特征）：'+facts.map(f=>f.statement).join('；')+'。');
      if(k.unknowns.length)lines.push('尚未确认：'+k.unknowns.join('；')+'。不得猜测或作为真实商品事实展示。');
    }
    const f=s.productFidelity;if(!f)continue;
    lines.push('商品「'+s.name+'」实物外观约束（优先于美术光效）：形态与比例：'+f.form+'；表面与纹理：'+f.surface+'；材质与光学质感：'+f.material+'；内部/切面：'+f.interior+'；跨镜状态与连续性：'+f.continuity+'；避免：'+f.avoid+'。'+(s.basis==='reference'?'以已绑定商品参考实际覆盖的可见维度为依据，不改造成其他品种或款式，也不猜测未展示特征。':'依照已明确外观表现合理的类型示意，不自造特定实物身份、包装或认证。'));
  }
  for(const l of usedLocations)lines.push('场景「'+l.name+'」：'+l.description+'；保持 '+l.lockedDetails+'。'+(l.basis==='creative_design'?'此环境为创意示意，不引入未经确认的产地地貌、生产方式或地标。':l.basis==='reference'?'保持绑定场景参考的可见空间、植株或陈设。':l.basis==='user_description'?'按用户实际提供的环境信息呈现，不扩写未确认的产地特征。':''));
  // User-stated constraints are kept in the source and applied in every segment.
  if(brief.request.origin)lines.push('用户明确的商品来源地：'+brief.request.origin+'。不据此推断品种、生产方式、地标或未确认特征。');
  if(brief.request.constraints.length)lines.push('用户硬约束：'+brief.request.constraints.join('；')+'。');
  if(brief.request.facts.length)lines.push('用户已提供事实：'+brief.request.facts.join('；')+'；不擅自增补未确认事实。');
  const shotStart=lines.length;
  for(const [i,s] of shots.entries()){
    const c=s.camera,transition=i===0?'本段开场（独立生成）':TRANSITIONS[s.transitionIn]+(s.transitionDetail?'：'+s.transitionDetail:'');
    const names=s.subjectIds.map(k=>bySubject.get(k).name);
    lines.push(sec(s.startMs-base)+'–'+sec(s.endMs-base)+'秒｜'+transition+'｜场景「'+byLocation.get(s.locationId).name+'」'+(names.length?'｜主体「'+names.join('、')+'」':'｜环境镜头')+
      '。镜头意图：'+s.purpose+'。入镜：'+s.entryState+'。动作：'+s.action+'。摄影：'+SHOT_SIZES[c.size]+'、'+ANGLES[c.angle]+'、'+MOVEMENTS[c.movement]+'（'+c.path+'）；构图：'+c.composition+'；焦点：'+c.focus+'。'+(c.lens?'镜头与景深倾向：'+c.lens+'。':'')+(s.light?'光线：'+s.light+'。':'')+'结束：'+s.exitState+'。');
    lines.push(...motionEventLines(storyboard,s,base,{first:i===0}));
    if(storyboard.campaign){
      const campaign=storyboard.campaign;
      for(const e of campaign.evidence.filter(x=>x.shotId===s.id))lines.push('本镜需可见：'+e.observation+'。');
      if(campaign.heroShotId===s.id)lines.push('本镜为收束主视觉，清晰呈现已指定主体，不新增商品或文字。');
    }
    if(storyboard.visualDesign){
      const d=storyboard.visualDesign,e=d.effects.find(x=>x.shotId===s.id);
      const idea=d.productIdea;
      const p=d.productionDesign;
      if(p&&s.id===storyboard.shots[0].id)lines.push('开场构图目标：'+p.openingImage+'。');
      if(p&&s.id===d.climaxShotId){
        const mid=d.motionDesign?.events.find(e=>e.shotId===s.id)?.turnMs??(s.startMs+Math.round((s.endMs-s.startMs)/2));
        lines.push('高潮三阶段（主变化载体：'+peakTargetLabel(p.peak.target)+'）：'+sec(s.startMs-base)+'秒入镜：'+p.peak.start+'；约'+sec(mid-base)+'秒关键转折：'+p.peak.turn+'；'+sec(s.endMs-base)+'秒前揭示完成：'+p.peak.end+'。保持动作因果与同一商品，背景仅辅助。');
      }
      if(p&&s.id===d.heroShotId)lines.push('最终商业构图：'+p.heroComposition+'。');
      if(idea&&s.id===idea.proofShotId)lines.push('商品证据焦点（'+(idea.feature.basis==='illustrative'?'创意示意':'已声明可见特征')+'）：'+idea.feature.statement+'。让主体特征真实可辨，不以抽象背景代替。');
      if(idea&&s.id===d.climaxShotId)lines.push('产品创意机制：'+idea.mechanism+'；高潮实际可见目标：'+idea.climaxResult+'。产品主导，特效辅助；不增加未安排的切面、包装、物理功能。');
      if(idea&&s.id===d.heroShotId)lines.push('最终产品记忆画面：'+idea.heroResult+'。保持主体识别与干净空间，不延续无意义装饰运动。');
      if(e)lines.push('本镜商业主效果：'+e.element+'；'+(d.creativeSelection&&e.startState===s.entryState?'':'起始：'+e.startState+'；')+'动态过程：'+e.motion+'；'+(d.creativeSelection&&e.endState===s.exitState?'':'结束：'+e.endState+'；')+'特效边界：'+e.guard+'。不改变未经确认的商品身份或结构。');
      if(d.climaxShotId===s.id)lines.push('本镜为视觉高潮，主效果清晰可读，避免额外叠加无关粒子或运镜。');
      if(d.heroShotId===s.id)lines.push('本镜为最终广告主视觉，结束前计划留停 '+sec(d.heroHoldMs)+' 秒，保持核心主体可辨认，特效不遮挡主体。');
    }
    if(s.beat){
      const b=s.beat;
      lines.push('本镜叙事职能：'+b.roles.map(r=>BEAT_ROLES[r]).join('、')+'；可见目标：'+b.viewerEffect+'；情绪：'+b.emotion+'。'+
        SUBJECT_MOTIONS[b.subjectMotion]+'：'+b.visibleChange+'。'+(b.physicalGuard?'真实状态约束：'+b.physicalGuard+'。':'')+(b.holdReason?'有意停留目的：'+b.holdReason+'。':''));
    }
    if(brief.decision.generateAudio){
      if(s.sound)lines.push('现场声音：'+s.sound+'。');
      if(s.narration)lines.push('画外旁白（不新增画内说话人，仅朗读原文）：“'+s.narration+'”');
      for(const d of s.dialogue)lines.push('说话人「'+bySubject.get(d.speakerId).name+'」'+(d.delivery?'（'+d.delivery+'）':'')+'：“'+d.line+'”');
      lines.push(...voicePromptLines(s,brief.request));
    }
  }
  if(brief.decision.generateAudio)lines.push('声音整体设计：'+treatment.soundDesign+'。保持声画关系，不新增未指定台词。');
  // Actual ratio, resolution, audio and duration live in request parameters,
  // not as claims in prompt text. All timestamps above are segment-relative.
  const legacyPrompt=(modernCgi?prioritizedCgiLines(lines.slice(0,globalFrontEnd),lines.slice(globalFrontEnd,identityStart),lines.slice(identityStart,shotStart),lines.slice(shotStart)):lines).join('\n');
  if(compactCgi||compiler.mode==='product')baselineLengths.set(group.id,legacyPrompt.length);
  const prompt=compiler.mode==='product'?compileProductCut({story:storyboard,shots,brief,treatment,
    identity:lines.slice(identityStart,shotStart),locks:lines.slice(globalFrontEnd,identityStart).filter(l=>/^(商品整品身份优先锁定|商品切面\/内部优先锁定|整品外观仅基于)/u.test(l))}):compactCgi?compileSeedanceExecution({profile,story:storyboard,brief,treatment,group,identityLines:lines.slice(identityStart,shotStart),version:compiler.version,referenceLockLines:lines.slice(globalFrontEnd,identityStart).filter(l=>l.startsWith('商品整品身份优先锁定：')||l.startsWith('商品切面/内部优先锁定：')||l.startsWith('整品外观仅基于'))}):legacyPrompt;
  if(prompt.length>16000)throw Error('编译后提示词过长，请精简重复描述或合理分段：'+group.id);
  return {id:group.id,startMs:base,endMs:shots.at(-1).endMs,prompt,referenceIds:group.referenceIds};
}

// Used identically by preview and by prepare. No network, no task mutation.
export function compileDirectorSource(input,route,{researchLookup=()=>null,attachmentLookup=()=>null,referenceLookup=()=>null,compilerMode='auto'}={}){
  const requestedCompiler=compilerByMode(compilerMode==='auto'?'compact':compilerMode);
  object(input,['title','creative','storyboard'],'导演制作方案');
  if(!route||!['seedance-2.0','seedance-2.5'].includes(route.family))throw Error('当前渠道模型配置未知，只能设计草案');
  object(input.creative,['request','treatment'],'导演简报');
  const brief=recommendBrief(input.creative.request,route);
  if(brief.blockers.length)throw Error('导演简报尚有需要确认的内容：'+brief.blockers.map(x=>x.code).join('、'));
  // Outside the short product cut, retain V21 for legacy silent work.
  let compiler=requestedCompiler.soundDirection&&!brief.decision.generateAudio?compilerByMode('previous'):requestedCompiler;
  const treatment=normalizeTreatment(input.creative.treatment);
  text(treatment.coreMessage,500,'导演核心表达');
  const {storyboard,repairs}=normalizeStoryboardLayout(input.storyboard);
  const story=normalizeStoryboard(storyboard,brief,route,attachmentLookup);
  const transfer=story.visualDesign?.motionDesign?.referenceTransfer;
  const productCut=brief.decision.durationSeconds===15&&story.groups.length===1&&story.shots.length>=5&&
    story.visualBible.subjects.some(s=>s.kind==='product')&&!transfer&&!brief.request.referenceStyleRequired&&
    (!story.visualDesign||story.visualDesign.approach==='cgi_tvc'&&story.visualDesign.creativeSelection&&
      story.visualDesign.productionDesign&&story.visualDesign.productIdea&&story.visualDesign.motionDesign);
  if(compilerMode==='product'&&!productCut)throw Error('该分镜不适用单段商品编译器');
  if((compilerMode==='auto'||compilerMode==='product')&&productCut)compiler=compilerByMode('product');
  const referenceId=brief.request.referenceStyleProfileId??transfer?.profileId;
  const referenceProfile=referenceId?referenceLookup(referenceId):null;
  const profile=referenceProfile?.profileId===transfer?.profileId&&transfer?referenceProfile:null;
  const baselineLengths=new Map();
  const plan={
    totalDurationMs:brief.decision.durationSeconds*1000,modelFamily:route.family,
    shots:story.shots.map(({id,startMs,endMs,purpose})=>({id,startMs,endMs,purpose})),
    segments:story.groups.map(g=>compileSegment(g,story,brief,treatment,baselineLengths,compiler,profile)),references:story.references.map(({source,scope,...reference})=>reference)
  };
  const spec=normalizeSpec({title:input.title,ratio:brief.decision.ratio,resolution:brief.decision.resolution,
    generateAudio:brief.decision.generateAudio,creative:{request:brief.request,treatment},plan},route,{attachmentLookup});
  spec.storyboard=story;spec.compilerVersion=baselineLengths.size?compiler.id:LEGACY_COMPILER_VERSION;
  const researchEvidence=[];
  for(const s of story.visualBible.subjects){
    if(!s.knowledge?.researchId)continue;
    const receipt=researchLookup(s.knowledge.researchId,s.name);
    if(receipt?.receiptId===s.knowledge.researchId&&receipt.subject===s.name&&!researchEvidence.some(r=>r.receiptId===receipt.receiptId))researchEvidence.push(receipt);
  }
  if(researchEvidence.length)spec.researchEvidence=researchEvidence;
  if(referenceProfile?.profileId===referenceId&&referenceProfile)spec.referenceProfile=referenceProfile;
  const sound=compiler.soundDirection&&baselineLengths.size&&story.visualDesign?.productIdea?soundPlan(brief,story,treatment):null;
  spec.quality=assessDirectorQuality(story,brief,researchEvidence,spec.referenceProfile,compiler.fullFrame,sound);
  if(spec.quality.cgiDirector3)spec.quality.cgiDirector3.promptDiagnostics=executionDiagnostics(plan.segments,baselineLengths,compiler.version);
  const warnings=[...brief.warnings];
  if(story.groups.length>1&&!warnings.some(x=>x.includes('独立片段')))warnings.push('当前方案明确选择 '+story.groups.length+' 个独立生成段，尚不支持自动合成或连续续拍。');
  if(story.references.some(r=>r.url))warnings.push('HTTPS参考仅冻结地址，远端图片内容可能变化；严格实物还原优先上传原图以锁定字节。');
  if(story.references.length===0)warnings.push('未绑定真实图片，视觉一致性依靠文本档案，不承诺角色或商品外观完全一致。');
  return {spec,digest:productionDigest(spec,route),warnings,...(repairs.length?{layoutRepairs:repairs}:{})};
}
export function publicStoryboard(storyboard){
  return {...storyboard,references:storyboard.references.map(r=>({id:r.id,kind:r.kind,role:r.role,...(r.source?{source:r.source}:{}),...(r.scope?{scope:r.scope}:{}),...publicReferenceLocator(r)}))};
}
export function storyboardPreview(result){
  const {spec,digest,warnings}=result;
  return {title:spec.title,modelFamily:spec.plan.modelFamily,ratio:spec.ratio,resolution:spec.resolution,generateAudio:spec.generateAudio,
    totalDurationMs:spec.plan.totalDurationMs,creative:spec.creative,storyboard:publicStoryboard(spec.storyboard),
    segments:spec.plan.segments,requestCount:spec.plan.segments.length,compilerVersion:spec.compilerVersion,previewDigest:digest,warnings,quality:spec.quality,
    ...(result.layoutRepairs?.length?{layoutRepairs:result.layoutRepairs}:{}),
    notice:(spec.quality.readyForReview?'创意设计规则通过，可进入人工方案审核。':'导演质量规则未通过；按 quality.issues 整改后重新编译，不可保存制作。')+' 不代表实际成片质量；未调用渠道、未扣费、未保存方案。'};
}

export function reviseShotSource(spec,shotId,changes){
  if(!spec.storyboard||!spec.creative||!spec.compilerVersion)throw Error('原项目没有专业分镜源数据，请重新设计完整方案');
  id(shotId,'待修改镜头');
  object(changes,['purpose','action','camera','light','sound','entryState','exitState','transitionDetail','beat','links'],'局部修改');
  if(!Object.keys(changes).length)throw Error('没有需要修改的镜头字段');
  const storyboard=structuredClone(spec.storyboard);
  const shot=storyboard.shots.find(s=>s.id===shotId);
  if(!shot)throw Error('原项目找不到待修改镜头');
  const v=storyboard.visualDesign;
  const event=v?.motionDesign?.events.find(e=>e.shotId===shotId),effect=v?.effects.find(e=>e.shotId===shotId);
  const major=['purpose','action','entryState','exitState','transitionDetail','beat'].some(k=>own(changes,k));
  const linked=!!(v&&(v.heroShotId===shotId||v.climaxShotId===shotId||v.productIdea?.proofShotId===shotId||effect||event));
  const {camera,beat,links,...rest}=changes;
  if(major&&linked&&!links)throw Error('商业视觉效果、高潮或主视觉关联镜头需要 links 联合修改或完整重编，以同步动作、节拍与状态。');
  if(links!==undefined){
    object(links,['motionEvent','effect','peak','productIdea','openingImage','heroComposition'],'镜头关联修改');
    if(!v||!Object.keys(links).length)throw Error('当前镜头没有可修改的商业视觉关联字段');
    const merge=(target,patch,fields,label)=>{
      if(!target)throw Error(label+'不存在或不属于当前镜头');
      object(patch,fields,label);if(!Object.keys(patch).length)throw Error(label+'没有修改字段');
      Object.assign(target,structuredClone(patch));
    };
    if(major&&linked&&((event&&!links.motionEvent)||(effect&&!links.effect)))throw Error('关联动作修改必须同步当前运动事件及已有特效；不猜测关联状态');
    if(links.motionEvent)merge(event,links.motionEvent,['element','trajectory','tempo','midState','turnMs','causality','handoff'],'镜头运动事件');
    if(links.effect)merge(effect,links.effect,['element','motion','startState','endState','guard'],'镜头效果');
    if(links.peak)merge(v.climaxShotId===shotId?v.productionDesign?.peak:null,links.peak,['start','turn','end'],'高潮阶段');
    if(links.productIdea)merge(v.productIdea&&(v.climaxShotId===shotId||v.heroShotId===shotId)?v.productIdea:null,links.productIdea,
      v.climaxShotId===shotId?['mechanism','climaxResult']:['heroResult'],'商品创意表现');
    if(own(links,'openingImage')){if(storyboard.shots[0].id!==shotId||!v.productionDesign)throw Error('只允许修改开场镜头的开场构图');v.productionDesign.openingImage=links.openingImage;}
    if(own(links,'heroComposition')){if(v.heroShotId!==shotId||!v.productionDesign)throw Error('只允许修改主视觉镜头的最终构图');v.productionDesign.heroComposition=links.heroComposition;}
  }
  if(own(changes,'camera')){
    object(camera,['size','angle','movement','path','composition','focus','lens'],'局部摄影修改');
    if(!Object.keys(camera).length)throw Error('没有需要修改的摄影字段');
    if(own(camera,'movement')&&camera.movement!==shot.camera.movement&&!own(camera,'path'))throw Error('改变主运镜时必须同时明确新的摄影机路径');
  }
  if(own(changes,'beat')){
    object(beat,['roles','subjectMotion','visibleChange','viewerEffect','emotion','physicalGuard','holdReason'],'局部节拍修改');
    if(!Object.keys(beat).length)throw Error('没有需要修改的节拍字段');
  }
  const next={...shot,...rest,...(camera?{camera:{...shot.camera,...camera}}:{}),...(beat?{beat:{...shot.beat,...beat}}:{})};
  if(digest(shot)===digest(next)&&digest(storyboard)===digest(spec.storyboard))throw Error('镜头内容没有改变，不创建重复方案');
  storyboard.shots=storyboard.shots.map(s=>s.id===shotId?next:s);
  return {title:spec.title,creative:{request:spec.creative.request,treatment:spec.creative.treatment},storyboard};
}

// Apply multiple local edits to one source before compiling. Adjacent entry/exit
// states may need to change together; never save partially valid intermediates.
export function reviseShotsSource(spec,edits){
  arr(edits,12,'联合镜头修改',1);
  for(const e of edits)object(e,['shotId','changes'],'联合镜头修改项');
  uniq(edits.map(e=>id(e.shotId,'待修改镜头')),'待修改镜头');
  let source,current=spec;
  for(const e of edits){
    source=reviseShotSource(current,e.shotId,e.changes);
    current={...current,storyboard:source.storyboard};
  }
  return source;
}
