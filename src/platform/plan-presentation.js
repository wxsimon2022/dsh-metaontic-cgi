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
