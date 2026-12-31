import {createHash} from 'node:crypto';
import {CGI_ROUTES} from '../businesses/director/cgi-creative-lab.js';

const motifs=[
  ['沙粒环绕',/(?:金沙|流沙|沙粒|沙砾).{0,20}(?:绕|旋|卷|环)/u],
  ['水滴滑落',/(?:水滴|水珠|露珠).{0,16}(?:滚|滑|落)/u],
  ['悬浮旋转',/(?:悬浮|悬空|浮起).{0,16}(?:转|旋)/u],
  ['光带环绕',/(?:光带|光轨|光丝).{0,16}(?:环|绕|缠)/u]
];
const keyOf=r=>createHash('sha256').update(JSON.stringify([r.subject.trim(),r.origin?.trim()])).digest('hex');

// Plugin-local and opt-in. Only retain labels from a fixed vocabulary.
export function createCreativeHistory(config){
  const entries=new Map();
  function enabled(){
    const option=config.shareCreativeHistory;
    if((typeof option?.get==='function'?option.get():option)===true)return true;
    entries.clear();
    return false;
  }
  function remember(request,chosen,shots){
    if(!enabled()||!request.subject||!Object.hasOwn(CGI_ROUTES,chosen.route)||
      !CGI_ROUTES[chosen.route].techniques.includes(chosen.technique))return;
    const key=keyOf(request),texts=[chosen.concept,...shots.map(s=>s.action)];
    const item={route:chosen.route,technique:chosen.technique,
      motifs:motifs.filter(([,pattern])=>texts.some(t=>pattern.test(t))).map(([label])=>label)};
    const recent=(entries.get(key)??[]).filter(x=>x.route!==item.route||x.technique!==item.technique);
    entries.delete(key);
    if(entries.size>=48)entries.delete(entries.keys().next().value);
    entries.set(key,[item,...recent.slice(0,2)]);
  }
  function suggest(request){
    if(!enabled()||!request.subject||request.referenceStyleRequired||
      /沿用|延续|保持原|复刻/.test([request.goal,request.style,...(request.constraints??[])].join(' ')))return;
    const recent=entries.get(keyOf(request));
    if(recent)return {recent:structuredClone(recent),notice:'用户指定内容优先。其余尽量更换动作起因、高潮和揭示方式，不复用旧素材或依据。'};
  }
  return {remember,suggest,clear:()=>entries.clear()};
}
