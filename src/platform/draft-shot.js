// One numbered shot and its motion event share an atomic draft transaction.
// Reuse the canonical scalar schemas and field validators, including enums.
import {parts,directorDraftPatchSchema,draftBatchLimits} from './draft-contract.js';
import {DraftFieldError} from './director-drafts.js';
const {draftId,shotNo}=directorDraftPatchSchema.properties;
const shotPaths=[
  'endMs','purpose','locationId','action','transitionIn','transitionDetail','entryState','exitState','light','sound',
  'camera.size','camera.angle','camera.movement','camera.path','camera.composition','camera.focus','camera.lens',
  'beat.subjectMotion','beat.visibleChange','beat.viewerEffect','beat.emotion','beat.physicalGuard','beat.holdReason'
];
const motionPaths=['kind','carrier','element','trajectory','tempo','midState','turnMs',
  'causality.driver','causality.response','handoff.via','handoff.connection'];
const properties={draftId,shotNo,subjectId:parts.shot.properties.subjectIds.items,
  role:parts.shot.properties.beat.properties.roles.items};
properties.secondRole=properties.role;
const fields=new Map();
for(const [section,paths] of [['shot',shotPaths],['motionEvent',motionPaths]]){
  for(const path of paths){
    const key=path.split('.').at(-1);
    properties[key]=path.split('.').reduce((node,k)=>node.properties[k],parts[section]);
    fields.set(key,{section,path});
  }
}
// Optional self-contained effect. Do not infer the effect from camera motion,
// or replace an existing effect when only the shot is being edited.
const effectFields={effectTechnique:'technique',effectElement:'element',effectMotion:'motion',
  effectStart:'startState',effectEnd:'endState',effectGuard:'guard'};
for(const [key,path] of Object.entries(effectFields)){
  properties[key]=parts.effect.properties[path];
  fields.set(key,{section:'effect',path});
}
export const shotSchema={type:'object',additionalProperties:false,properties,
  required:['draftId','shotNo','subjectId','role','purpose','action','exitState','size','angle','movement','path',
    'composition','focus','subjectMotion','viewerEffect','emotion']};
const motionRequired=['kind','carrier','trajectory','tempo','midState'];
export function shotBatch(input,photo=false){
  const fail=(message,large=false)=>{throw new DraftFieldError([{code:large?'DRAFT_LIMIT':'DRAFT_PACKET',message}],true,large);};
  // applyPacket splits at field boundaries within the same transaction.
  const maxBytes=Math.min(7680,draftBatchLimits.bytes);
  if(Buffer.byteLength(JSON.stringify(input))>maxBytes)fail('单镜超过 '+maxBytes+' UTF-8 字节，请按模块拆写',true);
  for(const key of photo?shotSchema.required:[...shotSchema.required,...motionRequired])if(!Object.hasOwn(input,key))fail('单镜缺少 '+key);
  if(!photo&&!Object.hasOwn(input,'element')){
    if(!Object.hasOwn(input,'effectElement'))fail('单镜缺少 element，合写效果可沿用 effectElement');
    input={...input,element:input.effectElement};
  }
  if(input.visibleChange===undefined&&input.action?.length>properties.visibleChange.maxLength)
    fail('action 过长，请单独填写 visibleChange');
  const values={shot:{subjectIds:[input.subjectId],'beat.roles':[input.role]},motionEvent:{}};
  const effectKeys=Object.keys(effectFields);
  if(!photo&&effectKeys.some(key=>Object.hasOwn(input,key))){
    const missing=effectKeys.filter(key=>!Object.hasOwn(input,key));
    if(missing.length)fail('合写效果缺少 '+missing.join('、')+'。补齐或将效果分开写入。');
    values.effect={};
  }
  for(const [key,v] of Object.entries(input)){
    if(!Object.hasOwn(properties,key)||typeof v!==(properties[key].type==='integer'?'number':'string'))
      fail('只传已定义的单层镜头字段，请核对 '+key);
    if(key==='secondRole')values.shot['beat.roles'].push(v);
    const field=fields.get(key);
    if(field&&(!photo||field.section==='shot'))values[field.section][field.path]=v;
  }
  if(photo)delete values.motionEvent;
  return {draftId:input.draftId,packets:Object.entries(values).map(([section,values])=>({section,shotNo:input.shotNo,values}))};
}
