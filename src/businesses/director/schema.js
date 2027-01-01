import {pronunciationSchema} from './voice-design.js';
import {VISUAL_APPROACHES} from './visual-direction.js';
import {CAMPAIGN_TYPES} from './creative-engine.js';
import {SCENES} from '../../core/manifest.js';
const str={type:'string'},int={type:'integer'},bool={type:'boolean'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const arr=(items,maxItems)=>({type:'array',items,maxItems});
export const requestSchema=object({
  scene:{type:'string',enum:SCENES},subject:str,goal:str,
  audience:str,style:{type:'string',description:'仅保留用户明确提出的风格；未指定时省略。导演自主构思的美术和摄影风格填 treatment.visualStyle，不写入 request.style。'},origin:{type:'string',description:'仅提取用户明确的商品产地/来源地，包括商品名中的已明确地域；不要猜测或扩写未知地理。'},platform:{type:'string',enum:['short_feed','widescreen','unspecified']},
  durationSeconds:{...int,description:"仅用户明确指定或之前实际确认的片长（整秒）；未指定请省略，当前制作固定15秒，其他时长须先确认调整。"},ratio:str,resolution:str,generateAudio:bool,
  visualApproach:{type:'string',enum:VISUAL_APPROACHES,description:'仅提取用户明确选择的视觉风格；未明确省略，由简报推荐 CGI 或对应摄影方式。'},
  campaignType:{type:'string',enum:CAMPAIGN_TYPES,description:'按用户传播目标提取类型；不额外向普通用户询问。'},
  productFidelity:{type:'string',enum:['creative_allowed','reference_required'],description:'仅在用户明确要求严格还原具体实物时选 reference_required；普通真实摄影风格不强制参考。'},
  referenceStyleRequired:{type:'boolean',description:'用户明确要求参考视频视觉风格时为 true；缺少真实档案先分析。仅用户明确同意改为无参考原创才取消。'},
  referenceStyleProfileId:{type:'string',pattern:'^[a-f0-9]{64}$',description:'仅填写 cgi_reference_report 本会话实际返回、用户所选参考片的 profileId；不编造。'},
  facts:arr(str,20),constraints:arr(str,20),unresolved:arr(str,5),
  narration:{type:'string',maxLength:1000,description:'仅用户明确给出的完整画外旁白原文，逐字保留；导演创作的旁白填镜头 narration。'},
  pronunciations:{...pronunciationSchema,description:"仅填用户明确提供/纠正的普通话读音；导演建议使用镜头 pronunciationHints。"},
  dialogue:arr(object({speaker:str,line:str},['speaker','line']),30)
},['scene','subject','goal']);
export const treatmentTextLimit=500;
const treatmentText={type:'string',maxLength:treatmentTextLimit};
export const treatmentSchema=object({
  coreMessage:treatmentText,hook:treatmentText,development:treatmentText,ending:treatmentText,visualStyle:treatmentText,soundDesign:treatmentText
},['coreMessage','hook','development','ending','visualStyle','soundDesign']);
export const creativeSchema=object({request:requestSchema,treatment:treatmentSchema},['request','treatment']);
