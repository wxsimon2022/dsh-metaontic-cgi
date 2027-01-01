import {createHash} from 'node:crypto';
import {CGI_ROUTES} from '../businesses/director/cgi-creative-lab.js';

const motifs=[
  ['沙粒环绕',/(?:金沙|金砂|流沙|沙粒|沙砾).{0,20}(?:绕|旋|卷|环)/u],
  ['水滴滑落',/(?:水滴|水珠|露珠|清露).{0,16}(?:滚|滑|落)/u],
  ['陶盘滚动',/(?:滚|滑).{0,20}(?:陶盘|瓷盘|盘心|盘沿)|(?:陶盘|瓷盘|盘沿).{0,24}(?:滚|滑)/u],
  ['沙丘滚落',/(?:滚|滑).{0,9}(?:沙丘|沙坡)|(?:沙丘|沙坡).{0,15}(?:滚|滑)/u],
  ['镜面涟漪',/(?:镜面|倒影).{0,16}(?:涟漪|水纹)|涟漪.{0,12}倒影/u],
  ['悬浮旋转',/(?:悬浮|悬空|浮起).{0,16}(?:转|旋)/u],
  ['光带环绕',/(?:光带|光轨|光丝).{0,16}(?:环|绕|缠)/u]
];
const keyOf=r=>createHash('sha256').update(JSON.stringify([r.subject.trim(),r.origin?.trim()])).digest('hex');

// Draft labels stay local to a session unless cross-session sharing is enabled.
export function createCreativeHistory(config){
  const entries=new Map(),drafts=new Map(),sharedDrafts=new Map();
  function clear(){entries.clear();drafts.clear();sharedDrafts.clear();}
  function enabled(){
    const option=config.shareCreativeHistory;
    if((typeof option?.get==='function'?option.get():option)===true)return true;
    entries.clear();sharedDrafts.clear();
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
  const marker=id=>createHash('sha256').update(String(id)).digest('hex');
  const localKey=(owner,request)=>createHash('sha256').update(JSON.stringify([owner,keyOf(request)])).digest('hex');
  function rememberOutline(owner,id,request,outline){
    if(!id||!request.subject)return;
    const labels=motifs.filter(([,re])=>[outline.hook,outline.development,outline.ending].some(part=>re.test(part))).map(([name])=>name);
    if(!labels.length)return;
    const recent=suggest(request,owner,id);
    const previous=new Set([...(recent?.draftMotifs??[]),...(recent?.recent??[]).flatMap(r=>r.motifs)]);
    const repeated=labels.filter(label=>previous.has(label));
    function save(map,key){
      const recent=(map.get(key)??[]).filter(row=>row.id!==marker(id));
      map.delete(key);
      if(map.size>=48)map.delete(map.keys().next().value);
      map.set(key,[{id:marker(id),labels},...recent.slice(0,2)]);
    }
    save(drafts,localKey(owner,request));
    if(enabled())save(sharedDrafts,keyOf(request));
    if(repeated.length)return '近期同商品已使用'+repeated.join('、')+'。除非用户指定，优先更换触发动作和揭示方式。';
  }
  function suggest(request,owner,id){
    const shared=enabled();
    if(!request.subject||request.referenceStyleRequired||
      /沿用|延续|保持原|复刻/.test([request.goal,request.style,...(request.constraints??[])].join(' ')))return;
    const recent=entries.get(keyOf(request))??[];
    const rows=[...(drafts.get(localKey(owner,request))??[]),...(shared?sharedDrafts.get(keyOf(request))??[]:[])];
    const draftMotifs=[...new Set(rows.filter(row=>row.id!==marker(id)).flatMap(row=>row.labels))];
    if(recent.length||draftMotifs.length)return {recent:structuredClone(recent),...(draftMotifs.length?{draftMotifs}:{}),notice:'用户指定内容优先。其余尽量更换动作起因、高潮和揭示方式，不复用旧素材或依据。'};
  }
  return {remember,rememberOutline,suggest,clear};
}
