// Keep the frozen production prompt available for an explicit user request,
// without repeating it in normal conversational tool results or altering digest.
export function presentPlan(result,includePrompts=false){
  if(includePrompts===true||!result||!Array.isArray(result.segments))return result;
  if(!result.segments.some(s=>Object.hasOwn(s,'prompt')))return result;
  return {...result,segments:result.segments.map(({prompt,...segment})=>segment),compiledPromptsAvailable:true};
}
export function splitPromptVisibility(input){
  const {includePrompts=false,...source}=input??{};
  if(typeof includePrompts!=='boolean')throw Error('includePrompts 必须为布尔值');
  return {source,includePrompts};
}
export function promptVisibilitySchema(schema){
  return {...schema,properties:{...schema.properties,includePrompts:{type:'boolean',description:'仅当用户明确要求查看完整实际编译提示词时传 true；正常制作省略。'}}};
}

// DSH requires lossless JSON. Omit absent optional fields only from the
// newly projected summary records; retain explicit null, false and zero.
function defined(record){
  return Object.fromEntries(Object.entries(record).filter(([,value])=>value!==undefined));
}

// A compact view for the new draft flow only. Never change frozen content,
// digest, review readiness or actual execution prompt.
export function summarizeProduction(result){
  if(!result?.storyboard)return result;
  const {storyboard:s,quality:q,shots:_duplicateShots,references:_duplicateRefs,...rest}=result;
  const v=s.visualDesign;
  return {...rest,storyboard:defined({
    editorial:s.editorial,campaign:s.campaign,
    shots:s.shots.map(({id,startMs,endMs,purpose,action,camera,light,sound,narration,dialogue,pronunciationHints,subjectIds,locationId,beat})=>defined({id,startMs,endMs,purpose,action,camera,light,sound,narration,dialogue,pronunciationHints,subjectIds,locationId,roles:beat?.roles,visibleChange:beat?.visibleChange})),
    references:s.references??[],
    subjects:s.visualBible?.subjects?.map(({id,name,kind,basis,referenceIds,knowledge})=>defined({id,name,kind,basis,referenceIds,...(knowledge?{knowledge}: {})})),
    ...(v?{visualDesign:defined({climaxShotId:v.climaxShotId,heroShotId:v.heroShotId,productIdea:v.productIdea,productionDesign:v.productionDesign,selectedRoute:v.creativeSelection?.selectedRoute,referenceTransfer:v.motionDesign?.referenceTransfer,signatureEvent:v.motionDesign?.events.find(e=>e.shotId===v.climaxShotId),artLock:v.creativeSelection?.artLock})}:{})
  }),...(q?{quality:defined({readyForReview:q.readyForReview,issues:q.issues,creativeProof:q.creativeSelection?.creativeProof,voiceDesign:q.voiceDesign,productKnowledge:q.productKnowledge,productVisualContract:q.productVisualContract&&{products:q.productVisualContract.products.map(({identityFields,...p})=>p),notice:q.productVisualContract.notice},
    commercial:q.cgiDirector3?.commercial,identityReadability:q.cgiDirector3?.identityReadability,referenceStyle:q.referenceStyle,productFidelity:q.productFidelity})}:{}),
    detailsAvailable:true};
}

// The real review receipt has already been granted by the host. Do not send
// the same full storyboard and actual prompt a third time to the model.
export function summarizeReview(result){
  if(!result?.projectId||!result.storyboard)return result;
  const {storyboard,shots,references,creative,quality,keyframeBinding,...rest}=result;
  return {...rest,segments:result.segments?.map(({prompt,referenceIds,...s})=>s),
    ...(keyframeBinding?{keyframeCount:keyframeBinding.frames?.length??0}:{}),
    planDetailAvailable:true};
}
