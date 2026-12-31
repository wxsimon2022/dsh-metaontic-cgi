import {recommendShotPacing} from './shot-pacing.js';
import {soundBrief,soundPolicy} from './sound-direction.js';
import {treatmentTextLimit} from './schema.js';
import {recommendPreviewMode} from './product-visual-contract.js';
import {normalizePronunciations} from './voice-design.js';
import {recommendProductCognition} from './product-knowledge.js';
import {recommendCgiQualityProfile} from './cgi-quality-engine.js';
import {recommendCgiIndustry} from './cgi-industry.js';
import {recommendCgiRoutes} from './cgi-creative-lab.js';
import {SCENES} from '../../core/manifest.js';
import {CAMPAIGN_TYPES,recommendCreativeDirection} from './creative-engine.js';
import {VISUAL_APPROACHES,recommendVisualDirection} from './visual-direction.js';
import {planDurations} from '../video/planning.js';

const own=(o,k)=>Object.hasOwn(o,k);
const fail=(label)=>{throw Error(label+'格式无效');};
const object=(v,allowed,label)=>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))fail(label);
};
const requiredText=(v,max,label)=>{
  if(typeof v!=='string'||!v.trim()||v.length>max)fail(label);
  return v;
};
const optionalText=(v,max,label)=>v===undefined?undefined:requiredText(v,max,label);
const list=(v,max,label)=>{
  if(v===undefined)return [];
  if(!Array.isArray(v)||v.length>max)fail(label);
  return v.map(x=>requiredText(x,500,label));
};
const PLATFORMS=['short_feed','widescreen','unspecified'];
export const VIDEO_RATIOS=['16:9','9:16'];
const REQUEST_FIELDS=['scene','subject','goal','audience','style','platform','durationSeconds','ratio','resolution','generateAudio','facts','constraints','dialogue','unresolved','productFidelity','campaignType','origin','visualApproach','pronunciations','narration','referenceStyleRequired','referenceStyleProfileId'];
const TREATMENT_FIELDS=['coreMessage','hook','development','ending','visualStyle','soundDesign'];

export function normalizeRequest(input){
  object(input,REQUEST_FIELDS,'创作需求');
  if(!SCENES.includes(input.scene))fail('创作题材');
  if(own(input,'productFidelity')&&!['creative_allowed','reference_required'].includes(input.productFidelity))fail('商品还原要求');
  if(own(input,'campaignType')&&!CAMPAIGN_TYPES.includes(input.campaignType))fail('传播类型');
  const platform=input.platform??'unspecified';
  if(!PLATFORMS.includes(platform))fail('发布用途');
  const request={scene:input.scene,subject:requiredText(input.subject,500,'创作主体'),
    goal:requiredText(input.goal,500,'创作目标'),platform,
    facts:list(input.facts,20,'用户事实'),constraints:list(input.constraints,20,'用户硬约束'),
    unresolved:list(input.unresolved,5,'需要用户澄清的矛盾')};
  if(own(input,'productFidelity'))request.productFidelity=input.productFidelity;
  if(own(input,'referenceStyleRequired')){
    if(typeof input.referenceStyleRequired!=='boolean')fail('参考风格要求');
    request.referenceStyleRequired=input.referenceStyleRequired;
  }
  if(own(input,'referenceStyleProfileId')){
    if(typeof input.referenceStyleProfileId!=='string'||!/^[a-f0-9]{64}$/.test(input.referenceStyleProfileId)||input.referenceStyleRequired===false)fail('参考风格档案');
    request.referenceStyleRequired=true;
    request.referenceStyleProfileId=input.referenceStyleProfileId;
  }
  if(own(input,'pronunciations'))request.pronunciations=normalizePronunciations(input.pronunciations);
  if(own(input,'narration'))request.narration=requiredText(input.narration,1000,'用户原始旁白');
  if(own(input,'campaignType'))request.campaignType=input.campaignType;
  if(own(input,'visualApproach')){if(!VISUAL_APPROACHES.includes(input.visualApproach))fail('视觉表现类型');request.visualApproach=input.visualApproach;}
  for(const [key,label] of [['audience','目标受众'],['style','视觉风格'],['origin','用户明确产地或来源地']]){
    const v=optionalText(input[key],250,label);if(v!==undefined)request[key]=v;
  }
  if(own(input,'durationSeconds')){
    if(!Number.isSafeInteger(input.durationSeconds))fail('目标时长');
    request.durationSeconds=input.durationSeconds;
  }
  for(const [key,label] of [['ratio','画幅'],['resolution','清晰度']]){
    const v=optionalText(input[key],30,label);if(v!==undefined)request[key]=v;
  }
  if(own(input,'generateAudio')){
    if(typeof input.generateAudio!=='boolean')fail('原生音频');
    request.generateAudio=input.generateAudio;
  }
  if(input.dialogue!==undefined&&(!Array.isArray(input.dialogue)||input.dialogue.length>30))fail('用户原始台词');
  request.dialogue=(input.dialogue??[]).map(item=>{
    object(item,['speaker','line'],'台词');
    return {speaker:requiredText(item.speaker,60,'说话人'),line:requiredText(item.line,1000,'原始台词')};
  });
  return request;
}

// Recover explicit short-film durations from the literal request/goal when
// there is a single clear target. No inference from time ranges or multiple
// durations (e.g. a product feature or a comparison).
export function explicitGoalDuration(goal){
  const value=String(goal??'').normalize('NFKC').trim();
  const matches=[...value.matchAll(/(\d+)\s*(?:秒(?:钟)?|seconds?\b|s(?=\s|[^a-z0-9]|$))/giu)];
  if(matches.length!==1||!/^(?:(?:请|帮我|给我|我想|我要|我希望|麻烦)\s*)*(?:(?:生成|制作|拍摄|做|创作|设计)\s*(?:(?:一个|一条|一部|一段|个|条|部|段)\s*)?)?\d+\s*(?:秒|seconds?\b|s(?=\s|[^a-z0-9]|$))/iu.test(value))return null;
  const n=Number(matches[0][1]);return Number.isSafeInteger(n)?n:null;
}

// Popup options favor short single-request ads. Any explicit legal total duration
// (including a multi-segment total) can still be supplied by the user.
export function durationSupported(seconds,route=null){
  if(!Number.isSafeInteger(seconds)||seconds<4||seconds>300)return false;
  if(!route)return true;
  try{planDurations(seconds,route);return true;}catch{return false;}
}
export function recommendDurationOptions(route=null){
  const min=route?.minSeconds??4,max=route?.maxSeconds??15;
  const candidates=[5,10,15,30].filter(n=>n>=min&&n<=max);
  if(!candidates.length&&Number.isSafeInteger(min)&&min<=max)candidates.push(min);
  if(Number.isSafeInteger(max)&&!candidates.includes(max))candidates.push(max);
  return [...new Set(candidates)].filter(n=>durationSupported(n,route)).sort((a,b)=>a-b);
}

// The conversational agent extracts only user-stated requirements. Defaults are
// selected here, not represented as if the user had already agreed to them.
function previewOptions(request,route,single){
  const recommendation=recommendPreviewMode(request,route);
  const options=[{id:'quick',paidImages:0,label:'快速生成，不额外出图'}];
  if(single){
    if(recommendation.visualBindingAvailable)options.push(
      {id:'master_only',paidImages:1,label:'先看一张主视觉，可确认后绑定'},
      {id:'anchored',paidImages:null,label:'完整关键视觉预演（按实际不同镜头计算）'});
    else options.push({id:'independent',paidImages:1,label:'独立主视觉预览，仅出一张图，不绑定视频',frameIds:['kf_hero']});
  }
  return {...recommendation,options,suggestedMode:single?recommendation.suggestedMode:'quick',
    referenceVideoInput:false,notice:'仅列出 options 内的模式。参考视频仅用于手法分析，出图前需独立确认费用。'};
}
export function recommendBrief(input,route=null){
  const request=normalizeRequest(input);
  const explicit=explicitGoalDuration(request.goal);
  if(explicit!==null&&!own(request,'durationSeconds'))request.durationSeconds=explicit;
  const policy=soundPolicy(request);
  const defaults={
    durationSeconds:null, // explicit user preference, never a director default
    ratio:null, // a creative composition decision reserved for the user
    resolution:'480p',
    generateAudio:!policy.silent&&(!!request.narration||request.dialogue.length>0||request.scene==='dialogue'||route?.allowAudio===true),
  };
  if(route){
    if(!route.resolutions.includes(defaults.resolution))defaults.resolution=route.resolutions[0];
  }
  const decision={},sources={};
  for(const key of Object.keys(defaults)){
    const specified=own(request,key);
    decision[key]=specified?request[key]:defaults[key];
    sources[key]=specified?'user_stated':['ratio','durationSeconds'].includes(key)?'user_choice_required':'director_proposed';
  }
  const blockers=request.unresolved.map(message=>({code:'NEEDS_CLARIFICATION',message}));
  const block=(code,message,options)=>blockers.push({code,message,...(options?{options}:{})});
  const warnings=[];
  if(policy.silent&&decision.generateAudio)block('SILENT_AUDIO_CONFLICT','静音要求与原生音频开启冲突，请关闭原生音频。');
  if(request.referenceStyleRequired&&!request.referenceStyleProfileId)block('REFERENCE_STYLE_PROFILE_REQUIRED','用户要求参考视频风格，先解析真实参考并关联档案；不可静默改为无参考原创。');
  if(explicit!==null&&explicit!==decision.durationSeconds)block('DURATION_TEXT_MISMATCH','简报片长与目标原文中的明确片长不一致，请保留 '+explicit+' 秒或确认用户已修改片长。');
  const ratioOptions=route?route.ratios.filter(r=>VIDEO_RATIOS.includes(r)):[...VIDEO_RATIOS];
  if(decision.ratio===null)block('RATIO_CHOICE_REQUIRED','请先由用户选择视频画幅，不能按发布用途自动决定。',ratioOptions);
  else if(!ratioOptions.includes(decision.ratio))block('UNSUPPORTED_RATIO','当前制作层不支持所选画幅，请由用户确认替代画幅。',ratioOptions);
  const durationOptions=recommendDurationOptions(route);
  if(decision.durationSeconds===null)block('DURATION_CHOICE_REQUIRED','请先由用户选择视频时长，不能默认15秒。',durationOptions);
  // Unsupported explicit settings stay visible. No automatic substitution.
  let windows=null;
  if(request.productFidelity==='reference_required'&&route&&!route.referenceImages)block('PRODUCT_REFERENCE_UNSUPPORTED','严格还原实物需要启用且核实渠道的图片全参考能力；不能擅自降级为文生视频。');
  if(route){
    if(!route.resolutions.includes(decision.resolution))block('UNSUPPORTED_RESOLUTION','当前渠道配置不支持所选清晰度，请确认替代清晰度。',route.resolutions);
    if(decision.generateAudio&&!route.allowAudio)block('AUDIO_UNSUPPORTED','当前渠道配置未启用原生音频；请确认无声方案或重新配置支持音频的渠道。');
    if(decision.durationSeconds!==null)try{
      windows=planDurations(decision.durationSeconds,route);
      if(windows.requestCount>1)warnings.push('当前需生成 '+windows.requestCount+' 个独立片段，尚不支持自动合成或连续续拍；不能承诺输出一条完整成片。');
    }catch{
      block('UNSUPPORTED_DURATION','目标时长无法由当前渠道合法覆盖，请确认新的片长。',{minSeconds:route.minSeconds,maxSecondsPerSegment:route.maxSeconds});
    }
  }else{
    warnings.push('无法读取真实渠道配置，规格仅用于草案，制作前需要重新核对。');
  }
  // Editorial budgeting heuristic, not a measured speech or model capability.
  const originalSpeech=[...request.dialogue,...(request.narration?[{line:request.narration}]:[])];
  const speechBudget=originalSpeech.length?Math.ceil(originalSpeech.reduce((sum,{line})=>{
    const cjk=(line.match(/[\u3400-\u9fff]/gu)??[]).length;
    const latin=(line.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g)??[]).length;
    return sum+cjk/4+latin/2.5+0.25;
  },0)):null;
  if(speechBudget!==null&&decision.durationSeconds!==null&&speechBudget>decision.durationSeconds)warnings.push('原始台词粗略预算约 '+speechBudget+' 秒（不含表演停顿；非实际语速测量），超过目标片长。先集中确认延长或经用户同意修改原文，不能默默删词。');
  if((request.dialogue.length||request.narration)&&!decision.generateAudio)block('DIALOGUE_AUDIO_CONFLICT','有用户原始台词却选择无原生音频；需明确是否取消台词、启用原生音频，或仅交付后期方案（插件当前不会自动配音/字幕）。');
  if(!route&&decision.durationSeconds!==null&&!durationSupported(decision.durationSeconds))block('UNSUPPORTED_DURATION','片长超出当前制作层4–300秒范围。');
  const creativeDirection=recommendCreativeDirection(request);
  const visualDirection=recommendVisualDirection(request,creativeDirection.type),cgiCreativeRoutes=recommendCgiRoutes(request,visualDirection),qualityProfile=recommendCgiQualityProfile(request,visualDirection);
  const shotPacing=recommendShotPacing(request,decision.durationSeconds,visualDirection);
  if(shotPacing)visualDirection.shotPacing=shotPacing;
  const productCognition=recommendProductCognition(request);
  return {request,decision,sources,ratioOptions,durationOptions,creativeDirection,visualDirection,...(productCognition?{productCognition}:{}),...(visualDirection.approach==='cgi_tvc'?{industryVisualGuidance:recommendCgiIndustry(request)}:{}),...(cgiCreativeRoutes?{cgiCreativeRoutes}:{}),...(qualityProfile?{qualityProfile,...(decision.generateAudio?{soundDirection:soundBrief(request,qualityProfile.industry)}:{})}:{}),modelFamily:route?.family??'unknown',model:route?.model??null,
    ...(visualDirection.approach==='cgi_tvc'?{visualPreview:previewOptions(request,route,windows?.requestCount===1&&decision.durationSeconds<=15)}:{}),
    plannedRequestCount:windows?.requestCount??null,windows:windows?.windows??null,speechBudgetSeconds:speechBudget,blockers,warnings,
    notice:'推荐值不是用户授权；实际制作时必须集中展示并通过方案审核，之后仍独立确认费用。'};
}

export function normalizeTreatment(input){
  object(input,TREATMENT_FIELDS,'导演方案');
  return Object.fromEntries(TREATMENT_FIELDS.map(k=>[k,requiredText(input[k],treatmentTextLimit,'导演方案 '+k)]));
}

export function normalizeCreative(input,route,spec){
  object(input,['request','treatment'],'导演简报');
  const brief=recommendBrief(input.request,route);
  if(brief.blockers.length)throw Error('导演简报尚有需要确认的内容：'+brief.blockers.map(x=>x.code).join('、'));
  const actual={durationSeconds:spec.plan.totalDurationMs/1000,ratio:spec.ratio,resolution:spec.resolution,generateAudio:spec.generateAudio};
  for(const key of Object.keys(actual))if(actual[key]!==brief.decision[key])throw Error('制作规格与导演简报不一致：'+key+'；请修订需求并重新展示方案');
  // Original dialogue text and order can be checked deterministically, speaker
  // assignment and actual lip sync still require the director/real video review.
  if(brief.request.dialogue.length){
    const prompts=spec.plan.segments.map(s=>s.prompt).join('\n');
    let from=0;
    for(const {speaker,line} of brief.request.dialogue){
      const index=prompts.indexOf(line,from);
      if(index<0)throw Error('用户原始台词缺失、改写或顺序不一致；请保留原文');
      if(!prompts.slice(from,index).includes(speaker))throw Error('用户原始台词缺少对应说话人；请明确绑定');
      from=index+line.length;
    }
  }
  return {request:brief.request,treatment:normalizeTreatment(input.treatment),decision:brief.decision,sources:brief.sources};
}

// Display a bounded, non-secret review summary. The agent presents shot design,
// original dialogue and reference uses before review; raw prompts are opt-in.
