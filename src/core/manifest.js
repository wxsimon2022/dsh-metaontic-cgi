import {VISUAL_APPROACHES} from '../businesses/director/visual-direction.js';
import {CAMPAIGN_TYPES} from '../businesses/director/creative-engine.js';
export const AGENT_ID = 'metaontic-cgi-director';
export const TASKS = Object.freeze(['creative','script','storyboard','prompt','revision','review']);
export const SCENES = Object.freeze(['general','commercial','product','food','agriculture','tourism','corporate','documentary','dialogue','action','animation']);
export const MODELS = Object.freeze(['seedance-2.0','seedance-2.5','unknown']);
export const KNOWLEDGE = Object.freeze(['workflow-reference','workflow-materials','workflow-keyframes','workflow-review','workflow-revision','compact-director','compact-product','compact-cgi','creative-direction','creative-engine','commercial-visual','cgi-effects','product-cgi-idea','cgi-production-design','cgi-creative-lab','cgi-industry','cgi-quality-engine','reference-style','motion-design','keyframe-design','product-introduction','product-knowledge','product-fidelity','storytelling','cinematography','composition','lighting','editing','continuity','performance','sound','review']);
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
export function routeRules({scene='general', task='prompt', modelFamily='unknown', campaignType, visualApproach, auxiliaryScenes=[], extras=[], profile='full', referenceStyleRequired=false} = {}) {
  assertChoice(scene,SCENES,'scene');
  assertChoice(task,TASKS,'task');
  assertChoice(modelFamily,MODELS,'modelFamily');
  if(visualApproach!==undefined)assertChoice(visualApproach,VISUAL_APPROACHES,'visualApproach');
  if(campaignType!==undefined)assertChoice(campaignType,CAMPAIGN_TYPES,'campaignType');
  if(!Array.isArray(auxiliaryScenes) || !Array.isArray(extras)) throw new Error('辅助题材和附加知识必须是数组');
  for(const s of auxiliaryScenes) assertChoice(s,SCENES,'auxiliaryScenes');
  for(const x of extras) assertChoice(x,KNOWLEDGE,'extras');
  const scenes=[scene,...[...new Set(auxiliaryScenes)].filter(s=>s!==scene).slice(0,2)];
  assertChoice(profile,['focused','full'],'profile');
  if(typeof referenceStyleRequired!=='boolean')throw new Error('referenceStyleRequired 必须为布尔值');
  if(profile==='focused'){
    const product=scenes.some(s=>['commercial','product','food','agriculture'].includes(s))||['product_intro','product_ad','sales_video','brand_film','regional_brand'].includes(campaignType);
    const cgi=['cgi_tvc','hybrid_tvc','motion_graphics','surreal','food_sensory'].includes(visualApproach);
    const keys=new Set(['compact-director',...(product?['compact-product']:[]),...(cgi?['compact-cgi']:[]),...(referenceStyleRequired?['reference-style']:[])]);
    if(campaignType==='product_intro')keys.add('product-introduction');
    if(!product&&!cgi&&scenes.some(s=>['dialogue','documentary'].includes(s)))keys.add('performance');
    for(const x of [...new Set(extras)].slice(0,3))keys.add(x);
    return Object.freeze({scene,task,modelFamily,profile,...(campaignType?{campaignType}:{}),...(visualApproach?{visualApproach}:{}),modules:Object.freeze([...keys].map(k=>'knowledge/'+k+'.md').concat(scenes.map(s=>'strategies/'+s+'.md'),'adapters/seedance-common.md','adapters/'+modelFamily+'.md'))});
  }
  const required=new Set([...taskRules[task],...scenes.flatMap(s=>sceneRules[s]),...(campaignType==='product_intro'?['creative-engine','product-introduction','product-knowledge','product-fidelity','sound']:[])]);
  if(['cgi_tvc','hybrid_tvc','motion_graphics','surreal','food_sensory'].includes(visualApproach))for(const k of ['commercial-visual','cgi-effects','creative-engine','product-cgi-idea'])required.add(k);
  if(visualApproach==='cgi_tvc')for(const k of ['cgi-production-design','cgi-creative-lab','cgi-industry','cgi-quality-engine'])required.add(k);
  if(['cgi_tvc','motion_graphics'].includes(visualApproach)){required.add('motion-design');required.add('reference-style');}
  if(referenceStyleRequired)required.add('reference-style');
  const optional=[...new Set(extras)].filter(k=>!required.has(k));
  const keys=[...required,...optional.slice(0,3)];
  return Object.freeze({scene,task,modelFamily,...(campaignType?{campaignType}:{}),...(visualApproach?{visualApproach}:{}),modules:Object.freeze([
    ...keys.map(k=>'knowledge/'+k+'.md'),
    ...scenes.map(s=>'strategies/'+s+'.md'),
    'adapters/seedance-common.md','adapters/'+modelFamily+'.md'
  ])});
}
