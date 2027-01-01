import {assessExecutionGuards} from './execution-guards.js';
import {assessVisualContract} from './product-visual-contract.js';
import {assessReferenceStyle} from './reference-style.js';
import {assessVoiceDesign} from './voice-design.js';
import {assessCgiQualityEngine} from './cgi-quality-engine.js';
import {assessCreativeSelection} from './cgi-creative-lab.js';
import {assessMotionDesign} from './motion-design.js';
// Editorial guardrails, deliberately not a semantic or actual-video quality score.
// Thresholds below are heuristics for short-form planning, never provider limits.
import {assessVisualDesign} from './visual-direction.js';
import {assessCgiProductionDesign} from './cgi-production-design.js';
import {assessProductIdea} from './product-idea.js';
import {assessProductKnowledge} from './product-knowledge.js';
import {assessCampaign,recommendCreativeDirection} from './creative-engine.js';
import {assessProductFidelity} from './product-fidelity.js';
export const QUALITY_VERSION='director-quality-v16';
const compact=v=>String(v??'').trim().replace(/[\s，。！、；：,.!;:]/gu,'');
const genericLink=/^(?:自然(?:切换|衔接|过渡|转场)|流畅(?:衔接|过渡)|顺畅(?:衔接|过渡)|切镜|切换|转场|承接上一个镜头|承接上一镜|保持连贯)$/u;
const role=(shot,name)=>shot.beat?.roles.includes(name)===true;
const hasText=v=>typeof v==='string'&&Boolean(v.trim());

export function assessDirectorQuality(story,brief,researchEvidence=[],referenceProfile=null,v9=true,sound=null){
  const issues=[];
  const add=(code,severity,message,recommendation,shotIds=[])=>issues.push({code,severity,shotIds,message,recommendation});
  assessExecutionGuards(story,brief,add);
  const shots=story.shots,editorial=story.editorial;
  const duration=brief.decision.durationSeconds*1000;
  if(duration===15000&&shots.length>=5&&story.visualBible.subjects.some(s=>s.kind==='product')){
    const groups=new Map();
    for(const s of shots){
      const key=JSON.stringify([s.locationId,s.camera.size,s.camera.angle,s.camera.movement,compact(s.camera.composition)]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(s.id);
    }
    const repeated=[...groups.values()].sort((a,b)=>b.length-a.length)[0];
    if(repeated.length>=3)add('PRODUCT_FRAME_REPEAT','warning','多个镜头重复同一景别、机位与构图。','核对是否有意呼应。保留主视觉，其他镜头改为局部纹理、光线或接触变化。',repeated);
    const decorative=story.visualDesign?.effects?.filter(f=>
      /光圈|光环|光弧|光带|光线|光弦|粒子|飘带|丝带/.test(f.element+f.motion)&&
      !/纹路|纵纹|紫纹|果皮|表皮|棱线|瓶身|接触|折射|反射|轮廓/.test(f.element+f.motion+f.endState));
    if(decorative?.length)add('PRODUCT_DECORATION','warning','装饰效果缺少与商品表面的明确联系。','让光效沿真实材质或接触点发生，移除脱离主体的通用光圈。',decorative.map(f=>f.shotId));
    const precise=shots.filter(s=>/[一二三四五六七八九十0-9]+[根道条束股].{0,50}(?:逐|依次|对应|一一|复原|弯回)/u.test(s.action));
    if(precise.length>=2)add('PRODUCT_EFFECT_COUNT','warning','多镜依赖精确计数和逐一形变，容易出现数量或位置漂移。','优先一次连贯的局部受光变化，用户明确指定时保留并提示风险。',precise.map(s=>s.id));
  }
  const intent=recommendCreativeDirection(brief.request).type;
  const commercial=!['product_intro','demonstration','documentary'].includes(intent)&&(editorial?.intent==='commercial'||['commercial','product'].includes(brief.request.scene)||['product_ad','sales_video','regional_brand','brand_film'].includes(intent));
  const missing=shots.filter(s=>!s.beat).map(s=>s.id);
  if(!editorial)add('EDITORIAL_MISSING','error','缺少全片创意与节奏设计。','补齐 editorial：目的、统一视觉意象、情绪曲线、节奏与核心主体。');
  if(missing.length)add('SHOT_BEAT_MISSING','error','部分镜头缺少叙事职能与画面变化设计。','逐镜补齐 beat：角色职能、主体/环境运动或有意停留、可见变化、观众可获得的信息和情绪。',missing);
  if(editorial){
    const focus=new Set(editorial.focusSubjectIds);
    if(commercial&&story.visualBible.subjects.length&&!focus.size)add('COMMERCIAL_FOCUS_MISSING',story.visualBible.subjects.some(s=>s.kind==='product')?'error':'warning','商业方案没有明确核心可见主体。','从真实主体档案中选择观众需要记住的主体；无实体的风光或服务方案可不虚构产品。');
    const visible=shots.filter(s=>s.subjectIds.some(id=>focus.has(id)));
    const unseen=[...focus].filter(id=>!visible.some(s=>s.subjectIds.includes(id)));
    if(unseen.length)add('FOCUS_NOT_ONSCREEN','error','部分核心主体不在任何镜头中。','将实际核心主体安排进镜头或修订 editorial.focusSubjectIds。');
    const first=visible[0];
    if(commercial&&first&&first.startMs>3000&&first.startMs/duration>0.3){
      add('LATE_FOCUS_REVEAL',editorial.openingReason?'warning':'error','首个含核心主体的计划镜头在 '+first.startMs/1000+' 秒出现，短广告开场可能缺少产品识别。','优先压缩铺垫、提前呈现关键主体；如果延迟揭示是有意创意，给出具体 openingReason 并核对是否值得。',[first.id]);
    }
    if(commercial&&['food','product'].includes(brief.request.scene)&&story.visualBible.subjects.some(s=>s.kind==='product')&&
      !story.visualBible.subjects.some(s=>s.kind==='product'&&focus.has(s.id))){
      add('PRODUCT_NOT_FOCUSED','error','商品或食材档案存在，但商业方案没有将任何产品列为核心主体。','明确具体产品 ID，而不是仅展示背景或人物。');
    }
  }
  // Only assess editorial roles when they were actually supplied.
  if(commercial&&!missing.length){
    if(!role(shots[0],'hook'))add('OPENING_WITHOUT_HOOK','error','商业方案第一镜没有承担吸引注意的职能。','用具体产品、风土、动作或视觉悬念建立开场吸引力。',[shots[0].id]);
    if(!shots.some(s=>role(s,'evidence')))add('EVIDENCE_MISSING','error','商业方案缺少可见证据镜头。','将卖点转译为可见食材状态、使用过程、服务动作或其他真实证据；不虚构支撑事实。');
    if(!role(shots.at(-1),'payoff'))add('ENDING_WITHOUT_PAYOFF','error','商业方案末镜没有明确收束记忆点。','设计可识别的成品、主题回扣或用户要求的收尾；不强制品牌文字。',[shots.at(-1).id]);
    if(editorial?.focusSubjectIds.length){
      const focus=new Set(editorial.focusSubjectIds);
      const evidence=shots.filter(s=>role(s,'evidence'));
      if(evidence.length&&!evidence.some(s=>s.subjectIds.some(id=>focus.has(id))))add('EVIDENCE_WITHOUT_FOCUS','error','可见证据镜头没有直接呈现任何核心主体。','用核心主体的真实状态、动作或结果连接卖点。',evidence.map(s=>s.id));
    }
  }
  for(const [i,shot] of shots.entries()){
    const b=shot.beat;
    if(i&&shot.transitionIn!=='continuous'&&(!hasText(shot.transitionDetail)||genericLink.test(compact(shot.transitionDetail)))){
      add('TRANSITION_WITHOUT_LINK','error','剪辑切换缺少具体连接依据。','说明前镜结束如何通过因果、同一主体、图形、运动、空间、视线或声音连接本镜；普通切镜也要说明叙事关系。',[shots[i-1].id,shot.id]);
    }
    if(shot.narration){
      const cjk=(shot.narration.match(/[\u3400-\u9fff]/gu)??[]).length;
      const words=(shot.narration.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g)??[]).length;
      if(cjk/4+words/2.5+0.25>(shot.endMs-shot.startMs)/1000)
        add('NARRATION_TOO_DENSE','error','画外旁白的粗略口播预算超过本镜时长。','精简导演自拟旁白或重新分配时长；用户原始台词不得自行删改。预算是启发式，不是实测语速。',[shot.id]);
    }
    if(!b)continue;
    if(b.subjectMotion==='still'&&!hasText(b.holdReason))add('HOLD_WITHOUT_REASON','error','画面选择有意停留，但缺少停留目的。','补充 holdReason（例如让观众看清材质、表情或收束主视觉），或改为真实主体/环境动作。',[shot.id]);
    if(commercial&&['evidence','climax','payoff'].some(r=>role(shot,r))&&!hasText(b.physicalGuard)){
      add('REALISM_GUARD_MISSING','error','商业证据、高潮或收束镜头缺少真实性约束。','明确实际物理状态、材质、动作因果或产品一致性；烹饪尤其明确食材阶段和合理的时间省略。',[shot.id]);
    }
    if(b.subjectMotion!=='still'&&compact(shot.entryState)===compact(shot.exitState)){
      add('NO_STATE_CHANGE','warning','主体或环境运动镜头的入镜和出镜状态完全相同。','明确动作阶段及可见终点；若是循环或动作后复位，解释循环过程。',[shot.id]);
    }
    if(i&&compact(shot.action)===compact(shots[i-1].action)&&compact(b.visibleChange)===compact(shots[i-1].beat?.visibleChange)){
      add('REPEATED_ACTION','warning','相邻镜头的动作与可见变化完全重复。','确认是否有必要；改变信息、视角、反应或时间进展，不为增加镜头数而重复。',[shots[i-1].id,shot.id]);
    }
    if(shot.endMs-shot.startMs<800)add('VERY_SHORT_BEAT','warning','该镜头不到0.8秒，观众可能来不及理解。','只有确有瞬时插镜用途才保留；复杂动作或对白应给足可见时间。',[shot.id]);
  }
  if(commercial&&!missing.length&&shots.length>1&&shots.every(s=>s.beat.subjectMotion==='still')){
    add('ALL_STILL_COMMERCIAL','warning','所有镜头都标记有意停留，没有主体或环境变化。','检查是否有真实制作、使用、表演或环境变化可展示；静物广告可以克制，但需要明确视觉推进。',shots.map(s=>s.id));
  }
  for(const group of story.groups){
    const groupShots=shots.filter(s=>group.shotIds.includes(s.id));
    const segmentMs=groupShots.at(-1).endMs-groupShots[0].startMs;
    if(groupShots.length>1&&segmentMs/groupShots.length<1600)add('DENSE_SEGMENT','warning','本段镜头平均不足1.6秒，细节与动作可能拥挤。','优先减少重复镜头或简化动作；这是剪辑预算建议，不是模型上限，不自动增加生成段。',group.shotIds);
  }
  const productFidelity=assessProductFidelity(story,brief,add);
  const campaign=assessCampaign(story,brief,add);
  const productKnowledge=assessProductKnowledge(story,brief,researchEvidence,add);
  const productVisualContract=assessVisualContract(story,brief,add);
  const visualDirection=assessVisualDesign(story,brief,brief.visualDirection,add);
  const productIdea=assessProductIdea(story,brief,brief.visualDirection,add);
  const cgiProduction=assessCgiProductionDesign(story,brief,add);
  const motionDesign=assessMotionDesign(story,brief,add,referenceProfile);
  const referenceStyle=assessReferenceStyle(story,brief,referenceProfile,add);
  const creativeSelection=assessCreativeSelection(story,brief,add);
  const signal=(code,...args)=>{
    if(code==='CGI8_SOUND_CUE'&&sound&&!sound.effects)return;
    add(code,...args);
  };
  const cgiDirector3=assessCgiQualityEngine(story,brief,signal,v9);
  if(sound&&cgiDirector3?.commercial){
    const plan=cgiDirector3.commercial;
    plan.sound=sound;
    plan.audioTurnMs=sound.score||sound.effects?sound.turnMs:null;
    const conflicts=shots.filter(s=>!sound.speech&&(s.narration||s.dialogue.length));
    if(conflicts.length)add('CGI_VOICE_LAYER_CONFLICT','error','声音模式与台词冲突','核对原始声音要求及台词，不能自行删词。',conflicts.map(s=>s.id));
  }
  const voiceDesign=assessVoiceDesign(story,brief,add);
  return {version:QUALITY_VERSION,voiceDesign,...(productVisualContract?{productVisualContract}:{}),...(referenceStyle?{referenceStyle}:{}),...(cgiDirector3?{cgiDirector3}:{}),...(creativeSelection?{creativeSelection}:{}),...(motionDesign?{motionDesign}:{}),...(cgiProduction?{cgiProduction}:{}),...(productIdea?{productIdea}:{}),...(visualDirection?{visualDirection}:{}),...(productKnowledge?{productKnowledge}:{}),...(campaign?{campaign}:{}),...(productFidelity?{productFidelity}:{}),readyForReview:!issues.some(x=>x.severity==='error'),issues,
    notice:'仅检查创意设计字段与可解释编辑规则；不判断真实视频、自然语言创意优劣、模型执行效果或广告真实性。'};
}
