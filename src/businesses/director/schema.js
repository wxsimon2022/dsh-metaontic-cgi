import {SCENES} from '../../core/manifest.js';
const str={type:'string'},int={type:'integer'},bool={type:'boolean'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const arr=(items,maxItems)=>({type:'array',items,maxItems});
export const requestSchema=object({
  scene:{type:'string',enum:SCENES},subject:str,goal:str,
  audience:str,style:str,platform:{type:'string',enum:['short_feed','widescreen','unspecified']},
  durationSeconds:int,ratio:str,resolution:str,generateAudio:bool,
  facts:arr(str,20),constraints:arr(str,20),unresolved:arr(str,5),
  dialogue:arr(object({speaker:str,line:str},['speaker','line']),30)
},['scene','subject','goal']);
export const treatmentSchema=object({
  coreMessage:str,hook:str,development:str,ending:str,visualStyle:str,soundDesign:str
},['coreMessage','hook','development','ending','visualStyle','soundDesign']);
export const creativeSchema=object({request:requestSchema,treatment:treatmentSchema},['request','treatment']);
