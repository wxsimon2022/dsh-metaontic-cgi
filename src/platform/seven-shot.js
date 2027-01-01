import {soundPolicy} from '../businesses/director/sound-direction.js';
import {recommendCreativeDirection} from '../businesses/director/creative-engine.js';
import {creativeDepth} from '../businesses/director/cgi-creative-lab.js';
import {recommendShotPacing} from '../businesses/director/shot-pacing.js';
import {conceptPreflight} from './draft-creative.js';

export class SevenInputError extends Error {}
const fields=['openingState','peakTurn','physicalGuard',...Array.from({length:7},(_,i)=>['action'+(i+1),'result'+(i+1)]).flat()];
export const sevenFields={...Object.fromEntries(fields.map(key=>[key,{type:'string',minLength:6,maxLength:90}])),
  peakSound:{type:'string',maxLength:90,description:'仅启用拟音时写第六镜可见动作的声音及衰减，配乐沿用全片设计。'}};
export function sevenEligible(request,direction){
  return request.durationSeconds===15&&direction?.approach==='cgi_tvc'&&direction.commercialDesignRequired&&
    creativeDepth(request)==='quick'&&!request.narration&&!request.dialogue?.length&&
    recommendShotPacing(request,15,direction)?.mode==='suggested';
}
export const sevenGuide='15秒单商品单场景，先建三句初稿，bundle 补 treatment 和 style，场景和美术每项150字内，写商品、场景与 draft_concepts。优先用商品外观或材质驱动 surface_travel 或 scale_transition，重力落位用 gravity_motion。候选通过后直接 compile_draft 合写七镜，自动关联美术、节拍、特效与证据，不另写 editorial、campaign、visualDesign 或单镜。';
const beats=[
  [1500,'hook','close','push_in','沿产品外缘推近，保留主体轮廓','reveal','accelerate'],
  [3200,'development','medium_close','orbit','绕主体小幅移向侧面，建立体积','scale','steady'],
  [5100,'evidence','macro','track','贴近表面沿特征走向横移','reveal','decelerate'],
  [7200,'development','close','pull_out','从表面退到外形边缘，保持运动轴线','scale','steady'],
  [9600,'development','medium_close','track','与主体同向跟拍，留出运动前方空间','reveal','accelerate'],
  [13000,'climax','medium_close','pull_out','顺动作拉开景别，露出完整商品','reveal','burst_release'],
  [15000,'payoff','medium_close','static','锁定机位，保持商品完整可辨','hold','hold']
];

// The hint and the write must use identical prerequisites. Do not invite a
// seven-shot call before the product, location and art direction are usable.
export function sevenBlocker(source,direction){
  const {creative:{request,treatment},storyboard:s}=source;
  const {subjects,locations,style}=s.visualBible,v=s.visualDesign;
  const items=v?.creativeSelection?.candidates;
  if(!sevenEligible(request,direction)||items?.length!==1||s.shots.length||s.editorial||s.campaign||
    subjects.length!==1||locations.length>1||v.creativeSelection.artLock||v.creativeSelection.selectionReason||
    Object.keys(v).some(k=>k!=='creativeSelection'&&!(k==='effects'&&!v.effects?.length)))
    return '已有分镜、自定义设计或多主体场景，请保留原稿，沿用逐镜流程。';
  const c=items[0];
  if(!['surface_travel','scale_transition','gravity_motion'].includes(c.technique)||!['exterior','material'].includes(c.feature?.aspect))
    return '该创意请用逐镜设计，保留选案，不要强改主效果。';
  const missing=[];
  for(const [name,record,keys] of [
    ['treatment',treatment,['hook','development','ending','coreMessage','visualStyle','soundDesign']],
    ['style',style,['mood','lighting','palette','texture']],
    ['location',locations[0],['name','description','lockedDetails']],
    ['subject',subjects[0],['appearance','basis','lockedDetails']],
    ['subject.productFidelity',subjects[0].productFidelity,['form','surface','material','interior','continuity','avoid']]
  ])for(const key of keys)if(!record?.[key]?.trim())missing.push(name+'.'+key);
  if(missing.length)return '七镜合写前请补齐 '+missing.join('、')+'。';
  if([style.mood,style.palette,style.lighting,style.texture,locations[0].description].some(v=>v.length>150))
    return '请将风格、色彩、布光、材质和场景描述分别精简至150字内，或使用逐镜方式。';
}

export function buildSeven(source,input,direction){
  const blocker=sevenBlocker(source,direction);
  if(blocker)throw new SevenInputError(blocker);
  const {creative:{request,treatment},storyboard:s}=source;
  const {subjects,locations,style}=s.visualBible;
  const v=s.visualDesign,product=subjects[0],location=locations[0];
  const missing=fields.filter(k=>typeof input[k]!=='string'||input[k].trim().length<6||input[k].length>90);
  if(input.peakSound!==undefined&&(typeof input.peakSound!=='string'||!input.peakSound.trim()||input.peakSound.length>90||request.generateAudio===false||!soundPolicy(request).effects))
    throw new SevenInputError('请核对声音要求，静音时省略 peakSound，拟音不超过90字。');
  if(missing.length||Object.keys(input).some(k=>!Object.hasOwn(sevenFields,k)))throw new SevenInputError('七镜各项用6至90字短句，核对 '+missing.join('、'));
  const check=conceptPreflight(source,[]);
  if(!check.ready)throw new SevenInputError(check.message);
  if(check.peakAdvice)throw new SevenInputError(check.peakAdvice.message);
  const selection=v.creativeSelection,c=selection.candidates.find(x=>x.route===check.selectedRoute);
  const {anchor,payoff,technique}=c,guard=input.physicalGuard;
  const motif=anchor+'从局部延伸至完整商品轮廓';
  const events=[],effects=[];
  const shots=beats.map(([endMs,role,size,movement,path,kind,tempo],i)=>{
    const n=i+1,id='shot_'+n,startMs=i?beats[i-1][0]:0;
    const peak=i===5,hold=i===6;
    const authored=input['action'+n];
    const action=peak&&!authored.includes(payoff)?authored+'。'+payoff:authored;
    const entryState=i?input['result'+i]:input.openingState,exitState=input['result'+n];
    const transitionDetail='沿用上镜落点与受光方向：'+entryState;
    const composition=hold?'完整商品居中稳定留停，轮廓清晰，背景延续现场光色':'围绕'+anchor+'安排景深，前景避开主体识别区域';
    const midState=peak?input.peakTurn:authored;
    if(peak)kind=technique==='gravity_motion'?'gravity':technique==='scale_transition'?'scale':'reveal';
    events.push({shotId:id,kind,carrier:i===2?'feature':'product',element:request.subject+'的'+anchor,trajectory:authored,tempo,midState,
      ...(!hold?{turnMs:Math.round((startMs+endMs)/2),causality:{driver:authored,response:exitState}}:{}),
      ...(i?{handoff:{via:'shape',connection:transitionDetail}}:{})});
    if(!i||peak)effects.push({shotId:id,technique:peak?technique:'surface_travel',element:request.subject+'的'+anchor,
      motion:action,startState:entryState,endState:exitState,guard});
    return {id,startMs,endMs,subjectIds:[product.id],locationId:location.id,purpose:exitState,action,entryState,exitState,
      transitionIn:i?'match_cut':'start',...(i?{transitionDetail}:{}),camera:{size,angle:'eye_level',movement,path,composition,focus:exitState},
      beat:{roles:[role],subjectMotion:hold?'still':'subject',visibleChange:action,viewerEffect:exitState,emotion:style.mood,physicalGuard:guard,
        ...(hold?{holdReason:'让观众辨认商品完整外形与'+anchor}:{})}};
  });
  const peak=shots[5],hero=shots[6],proof=shots[2];
  if(input.peakSound)peak.sound=input.peakSound;
  s.shots=shots;
  s.editorial={intent:'commercial',visualMotif:motif,emotionArc:style.mood+'，从局部悬念到完整揭晓',rhythm:'balanced',focusSubjectIds:[product.id]};
  s.campaign={type:recommendCreativeDirection(request).type,concept:c.concept,differentiation:c.swapLoss,heroShotId:hero.id,
    shift:{fromShotId:shots[0].id,toShotId:peak.id,visualChange:payoff},
    evidence:[{shotId:proof.id,kind:'observable_feature',observation:proof.action},{shotId:peak.id,kind:'outcome',observation:peak.exitState}]};
  const depth='前景避开主体，中景突出商品，远景沿用'+location.description;
  Object.assign(selection,{selectedRoute:c.route,selectionReason:c.swapLoss,
    artLock:{paletteRule:style.palette+'，统一商品原色',formMotif:motif,lightHierarchy:style.lighting+'，轮廓与背景分离',depthPlan:depth,materialContrast:style.texture+'，背景低反光'}});
  Object.assign(v,{approach:'cgi_tvc',artDirection:treatment.visualStyle,escalation:treatment.development,climaxShotId:peak.id,
    heroShotId:hero.id,heroHoldMs:2000,typography:'none',effects,
    productIdea:{subjectId:product.id,feature:structuredClone(c.feature),proofShotId:proof.id,mechanism:c.concept,climaxType:'feature_reveal',climaxResult:payoff,heroResult:hero.exitState},
    productionDesign:{art:{surface:style.texture,lighting:style.lighting,space:location.description,props:'只保留已设计的场景元素，避免遮挡'+anchor},
      openingImage:shots[0].action,peak:{target:'product_feature',start:peak.entryState,turn:input.peakTurn,end:peak.exitState},heroComposition:hero.exitState+'，'+hero.camera.composition},
    motionDesign:{art:{motif,graphicSpace:location.description,depth,typographyZone:'保持背景连续，不叠加文字或独立色块'},events}});
  return source;
}
