import {pronunciationSchema} from './voice-design.js';
import {creativeSelectionSchema} from './cgi-creative-lab.js';
import {motionDesignSchema} from './motion-design.js';
import {VISUAL_APPROACHES,VISUAL_EFFECTS} from './visual-direction.js';
import {PEAK_TARGETS} from './cgi-production-design.js';
import {IDEA_FEATURE_ASPECTS,IDEA_BASES,IDEA_CLIMAX_TYPES} from './product-idea.js';
import {CAMPAIGN_TYPES,CAMPAIGN_EVIDENCE,LOCATION_CONTEXTS} from './creative-engine.js';
import {IDENTITY_KINDS,KNOWLEDGE_STATES,KNOWLEDGE_ASPECTS,KNOWLEDGE_BASES} from './product-knowledge.js';
import {creativeSchema} from './schema.js';

export const SHOT_SIZES=Object.freeze({extreme_wide:'大远景',wide:'远景',full:'全景',medium:'中景',medium_close:'中近景',close:'近景',extreme_close:'特写',macro:'微距'});
export const ANGLES=Object.freeze({eye_level:'平视',low:'低机位',high:'高机位',overhead:'顶视',ground:'贴地',over_shoulder:'过肩',pov:'主观视角'});
export const MOVEMENTS=Object.freeze({static:'固定机位',push_in:'推近',pull_out:'拉远',pan:'横摇',tilt:'纵摇',track:'平移',orbit:'环绕',crane:'升降',handheld:'手持',follow:'跟拍',aerial:'航拍'});
export const TRANSITIONS=Object.freeze({start:'开场',cut:'切镜',match_cut:'匹配剪辑',continuous:'连续运动'});
export const EDITORIAL_INTENTS=Object.freeze(['commercial','informational','narrative','observational','demonstration']);
export const RHYTHMS=Object.freeze(['restrained','balanced','energetic']);
export const BEAT_ROLES=Object.freeze({hook:'吸引',context:'建立情境',development:'推进',evidence:'可见证据',climax:'高潮',payoff:'收束记忆点',response:'反应',atmosphere:'氛围'});
export const SUBJECT_MOTIONS=Object.freeze({subject:'主体动作',environment:'环境变化',still:'有意停留'});
const limit=maxLength=>({type:'string',maxLength});
const str={type:'string'},int={type:'integer'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const arr=(items,maxItems)=>({type:'array',items,maxItems});
const enumOf=values=>({type:'string',enum:values});
export const cameraSchema=object({
  size:enumOf(Object.keys(SHOT_SIZES)),angle:enumOf(Object.keys(ANGLES)),movement:enumOf(Object.keys(MOVEMENTS)),
  path:limit(300),composition:limit(250),focus:limit(250),lens:limit(160),
},['size','angle','movement','path','composition','focus']);
const style=object({mood:limit(220),palette:limit(220),lighting:limit(220),texture:limit(220)},['mood','palette','lighting','texture']);
const basis=enumOf(['user_description','creative_design','reference']);
const productProfile=object({form:limit(250),surface:limit(250),material:limit(250),interior:limit(250),continuity:limit(250),avoid:limit(250)},['form','surface','material','interior','continuity','avoid']);
const knowledge=object({identityKind:enumOf(IDENTITY_KINDS),status:enumOf(KNOWLEDGE_STATES),researchId:str,facts:arr(object({aspect:enumOf(KNOWLEDGE_ASPECTS),statement:limit(250),basis:enumOf(KNOWLEDGE_BASES),sourceId:str,referenceId:str,evidence:limit(500)},['aspect','statement','basis']),12),unknowns:arr(limit(180),8)},['identityKind','status','facts','unknowns']);
const subject=object({
  id:str,kind:enumOf(['character','product','object','animal']),name:limit(80),appearance:limit(400),lockedDetails:limit(400),
  basis,referenceIds:arr(str,9),voice:limit(180),productFidelity:productProfile,knowledge,
},['id','kind','name','appearance','lockedDetails','basis']);
const location=object({id:str,name:limit(80),description:limit(400),lockedDetails:limit(300),basis,referenceIds:arr(str,9),contextKind:enumOf(LOCATION_CONTEXTS)},['id','name','description','lockedDetails']);
const dialogue=object({speakerId:str,line:limit(1000),delivery:limit(100)},['speakerId','line']);
export const editorialSchema=object({
  intent:enumOf(EDITORIAL_INTENTS),visualMotif:limit(250),emotionArc:limit(250),rhythm:enumOf(RHYTHMS),focusSubjectIds:arr(str,12),openingReason:limit(250),
},['intent','visualMotif','emotionArc','rhythm','focusSubjectIds']);
const beatFields={
  roles:arr(enumOf(Object.keys(BEAT_ROLES)),4),subjectMotion:enumOf(Object.keys(SUBJECT_MOTIONS)),
  visibleChange:limit(300),viewerEffect:limit(220),emotion:limit(160),physicalGuard:limit(250),holdReason:limit(250),
};
export const beatSchema=object(beatFields,['roles','subjectMotion','visibleChange','viewerEffect','emotion']);
export const directorShotSchema=object({
  id:str,startMs:int,endMs:int,purpose:limit(250),subjectIds:arr(str,12),locationId:str,action:limit(500),camera:cameraSchema,
  transitionIn:enumOf(Object.keys(TRANSITIONS)),transitionDetail:limit(220),entryState:limit(220),exitState:limit(220),
  light:limit(220),sound:limit(220),narration:{type:'string',maxLength:250,description:'可选的实际画外旁白原文；仅在启用原生声音时使用，不虚构画内人物。'},pronunciationHints:{...pronunciationSchema,description:"仅本镜实际台词/旁白中出现的词语，导演提出的普通话读音建议；用户纠正优先。"},dialogue:arr(dialogue,30),beat:beatSchema,
},['id','startMs','endMs','purpose','subjectIds','locationId','action','camera','transitionIn','entryState','exitState']);
const reference=object({id:str,kind:enumOf(['image']),role:enumOf(['first_frame','last_frame','reference_image']),url:str,attachmentId:str,source:enumOf(['user_provided','user_confirmed','unverified']),scope:enumOf(['product_exterior','product_interior','product_full','product_detail','product_packaging','scene','style'])},['id','kind','role']);
const group=object({id:str,shotIds:arr(str,120),referenceIds:arr(str,9),reason:limit(160)},['id','shotIds','referenceIds']);
const campaign=object({type:enumOf(CAMPAIGN_TYPES),concept:limit(250),differentiation:limit(250),shift:object({fromShotId:str,toShotId:str,visualChange:limit(250)},['fromShotId','toShotId','visualChange']),evidence:arr(object({shotId:str,kind:enumOf(CAMPAIGN_EVIDENCE),observation:limit(250)},['shotId','kind','observation']),12),heroShotId:str},['type','concept','differentiation','shift','evidence','heroShotId']);
// All effects are scoped to a real shot. Exact text remains post-production only.
const visualEffect=object({shotId:str,technique:enumOf(VISUAL_EFFECTS),element:limit(250),motion:limit(250),startState:limit(250),endState:limit(250),guard:limit(250)},['shotId','technique','element','motion','startState','endState','guard']);
const productIdea=object({subjectId:str,feature:object({aspect:enumOf(IDEA_FEATURE_ASPECTS),basis:enumOf(IDEA_BASES),statement:limit(400)},['aspect','basis','statement']),proofShotId:str,mechanism:limit(250),climaxType:enumOf(IDEA_CLIMAX_TYPES),climaxResult:limit(250),heroResult:limit(250)},['subjectId','feature','proofShotId','mechanism','climaxType','climaxResult','heroResult']);
const productionArt=object({surface:limit(250),lighting:limit(250),space:limit(250),props:limit(250)},['surface','lighting','space','props']);
const productionPeak=object({target:enumOf(PEAK_TARGETS),start:limit(250),turn:limit(250),end:limit(250)},['target','start','turn','end']);
const productionDesign=object({art:productionArt,openingImage:limit(250),peak:productionPeak,heroComposition:limit(250)},['art','openingImage','peak','heroComposition']);
export const visualDesignSchema=object({approach:enumOf(VISUAL_APPROACHES),artDirection:limit(450),escalation:limit(350),climaxShotId:str,heroShotId:str,
  heroHoldMs:int,creativeSelection:{...creativeSelectionSchema,description:'新商品 CGI：快速一案或专业三案、选定路线及理由、统一美术；仅选中方案进入执行。'},typography:enumOf(['none','post_production']),effects:arr(visualEffect,120),motionDesign:{...motionDesignSchema,description:'商品 CGI 必填：独立动态事件链，逐镜对应真实时间轴，图形美术、节奏和相邻视觉交接。'},productionDesign:{...productionDesign,description:'纯商品 CGI 商业广告必填。镜头可执行的光学材质、空间、布光、道具策略，开场、三阶段商品状态和末镜构图。'},productIdea:{...productIdea,description:'商品 CGI 商业方案必填；绑定真实核心商品事实、证据镜头与产品视觉高潮，不以装饰特效冒充产品卖点。'}},['approach','artDirection','escalation','climaxShotId','heroShotId','heroHoldMs','typography','effects']);
export const visualBibleSchema=object({style,subjects:arr(subject,12),locations:{...arr(location,12),minItems:1}},['style','subjects','locations']);
// These three misplaced sibling modules alone have a lossless compatibility
// path. New plans must use the canonical root-level fields.
export const storyboardSiblingSchemas=Object.freeze({editorial:editorialSchema,campaign,visualDesign:visualDesignSchema});
const visualBibleInputSchema={
  ...visualBibleSchema,
  description:'视觉一致性档案仅包含 style（mood、palette、lighting、texture）、subjects 数组、locations 数组。editorial、campaign、visualDesign 是 storyboard 同级字段，不要嵌套在此档案内。以下三个兼容字段仅用于纠正旧的误放。',
  properties:{...visualBibleSchema.properties,...Object.fromEntries(Object.entries(storyboardSiblingSchemas).map(([key,value])=>[key,{...value,description:'兼容误放；新方案请填写 storyboard.'+key+'，不要填写在 visualBible 内。'}]))}
};
export const storyboardSchema={
  ...object({
    visualBible:visualBibleInputSchema,
    shots:arr(directorShotSchema,120),references:arr(reference,9),groups:arr(group,75),
    ...Object.fromEntries(Object.entries(storyboardSiblingSchemas).map(([key,value])=>[key,{...value,description:'storyboard 根级字段，与 visualBible、shots 同级。'}])),
  },['visualBible','shots']),
  description:'分镜对象：visualBible、shots、references、groups、editorial、campaign、visualDesign 均为直接子字段，不嵌套到视觉一致性档案。'
};
export const directorSourceSchema=object({title:str,creative:creativeSchema,storyboard:storyboardSchema},['title','creative','storyboard']);
export const directorPrepareSchema=object({title:str,creative:creativeSchema,storyboard:storyboardSchema,previewDigest:str},['title','creative','storyboard','previewDigest']);

// A localized design revision cannot change chronology, identity, asset binding,
// or original dialogue. Larger editorial changes require a full source replan.
const motionPatch=object(Object.fromEntries(Object.entries(motionDesignSchema.properties.events.items.properties).filter(([k])=>['element','trajectory','tempo','midState','turnMs','causality','handoff'].includes(k))),[]);
export const shotLinkPatchSchema=object({
  motionEvent:motionPatch,effect:object({element:limit(250),motion:limit(250),startState:limit(250),endState:limit(250),guard:limit(250)},[]),
  peak:object({start:limit(250),turn:limit(250),end:limit(250)},[]),productIdea:object({mechanism:limit(250),climaxResult:limit(250),heroResult:limit(250)},[]),
  openingImage:limit(250),heroComposition:limit(250),
},[]);
export const shotPatchSchema=object({
  purpose:str,action:str,camera:object({
    size:enumOf(Object.keys(SHOT_SIZES)),angle:enumOf(Object.keys(ANGLES)),movement:enumOf(Object.keys(MOVEMENTS)),
    path:limit(300),composition:limit(250),focus:limit(250),lens:limit(160),
  },[]),light:limit(220),sound:limit(220),entryState:str,exitState:str,transitionDetail:str,beat:object(beatFields,[]),links:shotLinkPatchSchema,
},[]);
export const shotRevisionSchema=object({
  action:enumOf(['preview','prepare']),projectId:str,shotId:str,changes:shotPatchSchema,previewDigest:str,
},['action','projectId','shotId','changes']);
export const shotsRevisionSchema=object({
  action:enumOf(['preview','prepare']),projectId:str,edits:{type:'array',minItems:1,maxItems:12,items:object({shotId:str,changes:shotPatchSchema},['shotId','changes'])},previewDigest:str,
},['action','projectId','edits']);
