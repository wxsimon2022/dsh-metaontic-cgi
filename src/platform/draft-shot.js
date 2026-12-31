// One numbered shot and its motion event share an atomic draft transaction.
// Reuse the canonical scalar schemas and field validators, including enums.
import {parts,directorDraftPatchSchema} from './draft-contract.js';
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
export const shotSchema={type:'object',additionalProperties:false,properties,
  required:['draftId','shotNo','subjectId','role','purpose','action','exitState','size','angle','movement','path',
    'composition','focus','subjectMotion','viewerEffect','emotion','kind','carrier','element','trajectory','tempo','midState']};
export function shotBatch(input){
  const fail=(message,large=false)=>{throw new DraftFieldError([{code:large?'DRAFT_LIMIT':'DRAFT_PACKET',message}],true,large);};
  if(Buffer.byteLength(JSON.stringify(input))>3200)fail('单镜超过 3200 UTF-8 字节，请按模块拆写',true);
  for(const key of shotSchema.required)if(!Object.hasOwn(input,key))fail('单镜缺少 '+key);
  if(input.visibleChange===undefined&&input.action?.length>properties.visibleChange.maxLength)
    fail('action 过长，请单独填写 visibleChange');
  const values={shot:{subjectIds:[input.subjectId],'beat.roles':[input.role]},motionEvent:{}};
  for(const [key,v] of Object.entries(input)){
    if(!Object.hasOwn(properties,key)||typeof v!==(properties[key].type==='integer'?'number':'string'))
      fail('只传已定义的单层镜头字段，请核对 '+key);
    if(key==='secondRole')values.shot['beat.roles'].push(v);
    const field=fields.get(key);
    if(field)values[field.section][field.path]=v;
  }
  return {draftId:input.draftId,packets:Object.entries(values).map(([section,values])=>({section,shotNo:input.shotNo,values}))};
}
