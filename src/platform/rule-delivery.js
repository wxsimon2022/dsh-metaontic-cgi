import {routeRules} from '../core/manifest.js';
import {renderRoutedRules} from '../core/prompt-loader.js';
import {sessionOwner} from '../businesses/video/store.js';
import {currentTurn} from './director-intent.js';
import {digest} from '../providers/seedance/config.js';

// This tracks only what the tool has returned, never an assertion that the
// model retained it, and never stores user facts or raw conversation history.
// With a real turn marker, reset on the next turn (context may be compacted).
// Older hosts without turn events get a bounded same-session burst cache.
const CACHE_LIMIT=48, LEGACY_WINDOW_MS=120_000, TURN_WINDOW_MS=15*60_000;
const reasons=new Set(['result_missing','context_compacted']);
const oneReply={status:'already_loaded',modules:[],instructions:'',notice:'本轮所需规则已返回；继续当前创作，不要重复调用。'};
const separatorLength='\n\n---\n\n'.length;
export function createRuleDelivery({now=Date.now,capacity=CACHE_LIMIT,legacyWindowMs=LEGACY_WINDOW_MS,turnWindowMs=TURN_WINDOW_MS}={}){
  if(!Number.isSafeInteger(capacity)||capacity<1||!Number.isFinite(legacyWindowMs)||legacyWindowMs<=0||!Number.isFinite(turnWindowMs)||turnWindowMs<=0)throw Error('规则缓存配置无效');
  const sessions=new Map();
  function remember(owner,entry){
    sessions.delete(owner);while(sessions.size>=capacity)sessions.delete(sessions.keys().next().value);sessions.set(owner,entry);
  }
  const fresh=(turn,time,briefDigest)=>({turn,created:time,briefDigest,delivered:new Map(),recovered:new Set()});
  function check(input){
    const {recoveryModules,recoveryReason,...request}=input??{};
    if(recoveryModules!==undefined||recoveryReason!==undefined){
      if(!Array.isArray(recoveryModules)||recoveryModules.length<1||recoveryModules.length>2||
        recoveryModules.some(m=>typeof m!=='string')||new Set(recoveryModules).size!==recoveryModules.length||!reasons.has(recoveryReason))
        throw Error('规则恢复只允许指定1–2个缺失模块及真实原因');
    }
    // Normalize the observed legacy name before strict manifest validation.
    if(Array.isArray(request.extras))request.extras=request.extras.map(x=>x==='product-cognition'?'product-knowledge':x);
    const routed=routeRules({...request,profile:request.profile??'focused'});
    if(recoveryModules?.some(m=>!routed.modules.includes(m)))throw Error('恢复模块必须属于当前已选规则路径');
    return {routed,recoveryModules:recoveryModules??[]};
  }
  function prune(time){
    for(const [owner,entry] of sessions)if(time-entry.created>=(entry.turn===null?legacyWindowMs:turnWindowMs))sessions.delete(owner);
  }
  function send(checked,owner,turn,signal){
    const {routed,recoveryModules}=checked;
    if(signal?.aborted)throw Error('规则读取已取消');
    // An unidentified session must not reuse another caller's state.
    if(!owner)return {status:'loaded',...renderRoutedRules(routed),reusedCount:0,suppressedInstructionCharacters:0};
    const time=now();prune(time);
    let entry=sessions.get(owner);
    if(!entry||entry.turn!==turn){
      entry=fresh(turn,time);
    }
    // Exact module identity is the key; module ordering, task changes and
    // overlapping routes do not cause already returned text to be sent again.
    const requestedRecovery=new Set(recoveryModules);
    const selected=new Set(routed.modules.filter(path=>!entry.delivered.has(path)||
      requestedRecovery.has(path)&&!entry.recovered.has(path)));
    const reused=routed.modules.filter(path=>!selected.has(path));
    const suppressedInstructionCharacters=reused.reduce((n,path)=>n+entry.delivered.get(path),0)+Math.max(0,reused.length-1)*separatorLength;
    const lengths=new Map();let result;
    if(!selected.size)result={...oneReply,reusedCount:reused.length,suppressedInstructionCharacters};
    else{
      const rendered=renderRoutedRules(routed,path=>selected.has(path),(path,length)=>lengths.set(path,length));
      result={status:reused.length?'delta':'loaded',...rendered,reusedCount:reused.length,suppressedInstructionCharacters,
        ...(reused.length?{notice:'仅补充本轮新增或指定恢复的模块；已返回规则继续有效，不要重读。'}:{})};
    }
    // A failed/cancelled read must never mark a module returned. The model may
    // request bounded recovery if its host dropped/compacted the result.
    if(signal?.aborted)throw Error('规则读取已取消');
    for(const path of selected){
      if(entry.delivered.has(path)){entry.recovered.add(path);continue;}
      entry.delivered.set(path,lengths.get(path));
    }
    remember(owner,entry);
    return result;
  }
  function deliver(input,exec){
    let owner;try{owner=sessionOwner(exec);}catch{}
    prune(now());
    const entry=sessions.get(owner);
    const defaults=entry?.defaults;
    const inherit=defaults&&defaults.scene===input?.scene;
    const checked=check(inherit?{
      ...defaults,...input,
      modelFamily:input.modelFamily===undefined||input.modelFamily==='unknown'?defaults.modelFamily:input.modelFamily,
      referenceStyleRequired:defaults.referenceStyleRequired||input.referenceStyleRequired
    }:input);
    function deliverTurn(turn){
      // The host may switch turns or replace the brief while reading events.
      const current=entry?.turn===turn&&sessions.get(owner)===entry&&entry?.defaults===defaults;
      return send(inherit&&!current?check(input):checked,owner,turn,exec?.signal);
    }
    if(owner&&typeof exec?.agent?.session?.readEvents==='function')return currentTurn(exec).then(deliverTurn);
    return deliverTurn(null);
  }
  function brief(exec,turn,request,briefResult){
    let owner;try{owner=sessionOwner(exec);}catch{return;}
    const time=now(),fingerprint=digest(request);
    prune(time);
    let entry=sessions.get(owner);
    if(!entry||entry.turn!==turn||turn===null&&entry.briefDigest!==fingerprint)
      entry=fresh(turn,time,fingerprint);
    // Keep routing labels only, never the request or the returned brief.
    entry.defaults=briefResult?{
      scene:request.scene,modelFamily:briefResult.modelFamily,campaignType:briefResult.creativeDirection?.type,
      visualApproach:briefResult.visualDirection?.approach,referenceStyleRequired:request.referenceStyleRequired===true
    }:null;
    remember(owner,entry);
  }
  return {deliver,brief,clear:()=>sessions.clear()};
}
