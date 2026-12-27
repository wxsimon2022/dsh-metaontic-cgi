export const AGENT_ID = 'metaontic-film-director';
export const TASKS = Object.freeze(['creative','script','storyboard','prompt','revision','review']);
export const SCENES = Object.freeze(['general','commercial','product','food','agriculture','tourism','corporate','documentary','dialogue','action','animation']);
export const MODELS = Object.freeze(['seedance-2.0','seedance-2.5','unknown']);
export const KNOWLEDGE = Object.freeze(['creative-direction','creative-engine','product-knowledge','product-fidelity','storytelling','cinematography','composition','lighting','editing','continuity','performance','sound','review']);
const taskRules = {
  creative: ['creative-direction','storytelling','composition','lighting','review'],
  script: ['creative-direction','storytelling','performance','editing','review'],
  storyboard: ['creative-direction','storytelling','cinematography','composition','lighting','editing','continuity','review'],
  prompt: ['creative-direction','cinematography','composition','lighting','editing','continuity','review'],
  revision: ['creative-direction','cinematography','composition','lighting','editing','continuity','review'],
  review: ['creative-direction','editing','continuity','review'],
};
const sceneRules = {
  commercial: ['product-knowledge','creative-engine','product-fidelity','cinematography','lighting','composition','storytelling'],
  product: ['product-knowledge','creative-engine','product-fidelity','cinematography','composition','continuity'],
  food: ['product-knowledge','creative-engine','product-fidelity','cinematography','lighting','sound'],
  agriculture: ['product-knowledge','creative-engine','product-fidelity','cinematography','lighting','continuity'],
  tourism: ['creative-engine','cinematography','composition','editing'],
  corporate: ['creative-engine','storytelling','composition','performance'],
  documentary: ['performance','sound','continuity'],
  dialogue: ['performance','sound','continuity'],
  action: ['cinematography','editing','continuity'],
  animation: ['composition','continuity'],
  general: [],
};
function assertChoice(value, allowed, field) {
  if (!allowed.includes(value)) throw new Error('无效的 '+field+'：'+String(value));
  return value;
}
export function routeRules({scene='general', task='prompt', modelFamily='unknown', auxiliaryScenes=[], extras=[]} = {}) {
  assertChoice(scene,SCENES,'scene');
  assertChoice(task,TASKS,'task');
  assertChoice(modelFamily,MODELS,'modelFamily');
  if(!Array.isArray(auxiliaryScenes) || auxiliaryScenes.length>2 || !Array.isArray(extras) || extras.length>3) throw new Error('辅助题材最多2个，附加知识最多3个');
  for(const s of auxiliaryScenes) assertChoice(s,SCENES,'auxiliaryScenes');
  for(const x of extras) assertChoice(x,KNOWLEDGE,'extras');
  const scenes=[...new Set([scene,...auxiliaryScenes])];
  const keys=[...new Set([...taskRules[task],...scenes.flatMap(s=>sceneRules[s]),...extras])];
  return Object.freeze({scene,task,modelFamily,modules:Object.freeze([
    ...keys.map(k=>'knowledge/'+k+'.md'),
    ...scenes.map(s=>'strategies/'+s+'.md'),
    'adapters/seedance-common.md','adapters/'+modelFamily+'.md'
  ])});
}
