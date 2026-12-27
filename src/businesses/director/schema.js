import {CAMPAIGN_TYPES} from './creative-engine.js';
import {SCENES} from '../../core/manifest.js';
const str={type:'string'},int={type:'integer'},bool={type:'boolean'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const arr=(items,maxItems)=>({type:'array',items,maxItems});
export const requestSchema=object({
  scene:{type:'string',enum:SCENES},subject:str,goal:str,
  audience:str,style:str,platform:{type:'string',enum:['short_feed','widescreen','unspecified']},
  durationSeconds:int,ratio:str,resolution:str,generateAudio:bool,
  campaignType:{type:'string',enum:CAMPAIGN_TYPES,description:'按用户传播目标提取类型；不额外向普通用户询问。'},
  productFidelity:{type:'string',enum:['creative_allowed','reference_required'],description:'仅在用户明确要求严格还原具体实物时选 reference_required；普通真实摄影风格不强制参考。'},
  facts:arr(str,20),constraints:arr(str,20),unresolved:arr(str,5),
  dialogue:arr(object({speaker:str,line:str},['speaker','line']),30)
},['scene','subject','goal']);
export const treatmentSchema=object({
  coreMessage:str,hook:str,development:str,ending:str,visualStyle:str,soundDesign:str
},['coreMessage','hook','development','ending','visualStyle','soundDesign']);
export const creativeSchema=object({request:requestSchema,treatment:treatmentSchema},['request','treatment']);
