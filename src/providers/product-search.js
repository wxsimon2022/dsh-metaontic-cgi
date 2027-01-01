import {searchLabels,describeSearchFailure} from '../shared/search.js';

// The host may include private URLs, request bodies or credentials in the
// exception message. Only return classifications and numeric HTTP statuses.
export function searchDiagnosis(error,channel='host'){
  const code=error?.code;
  let httpStatus,reason;
  for(let e=error,i=0;e&&i<4;i++,e=e.cause){
    const message=typeof e.message==='string'?e.message.slice(0,512):'';
    const status=[e.status,e.statusCode,e.response?.status,Number(/\bHTTP(?:\/\d(?:\.\d)?)?\s*[:=]?\s*([45]\d\d)\b/i.exec(message)?.[1])].find(n=>Number.isInteger(n)&&n>=400&&n<=599);
    if(status){httpStatus=status;break;}
    if(e.name==='TimeoutError'||e.code==='ETIMEDOUT'||e.code==='WEB_SEARCH_TIMEOUT')reason='timeout';
    else if(/^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT)$/.test(e.code)||/fetch failed|network error/i.test(message))reason='network';
    else if(/invalid response body|no web_search_tool_result/i.test(message))reason='response';
  }
  if(httpStatus)reason=({401:'auth',402:'billing',403:'permission',404:'endpoint',405:'endpoint',429:'limit'})[httpStatus]??(httpStatus>=500?'upstream':'unknown');
  if(['WEB_PROVIDER_CREDENTIAL_MISSING','WEB_PROVIDER_MISCONFIGURED','DSH_WEB_NOT_READY'].includes(code))reason='credentials';
  if(['WEB_PROVIDER_UNAVAILABLE','WEB_PROVIDER_CONFIGURED_MISSING','WEB_PROVIDER_CONFIGURED_UNAVAILABLE','DSH_WEB_UNAVAILABLE'].includes(code))reason='unavailable';
  return {channel,reason:reason??'unknown',...(httpStatus?{httpStatus}:{})};
}
const option=v=>typeof v?.get==='function'?v.get():v;
export function searchSettings(config){
  const channel=option(config.searchChannel)||'host';
  return {channel:Object.hasOwn(searchLabels,channel)?channel:'host',fallback:option(config.searchFallback)??true};
}
const missing=()=>Object.assign(Error('搜索服务不可用'),{code:'DSH_WEB_UNAVAILABLE'});
// Explicit selection requires the actual registered provider; never spoof
// the chat route, change DSH defaults or send a key from another service.
export function resolveSearch(service,channel,llmProvider){
  if(!service)throw missing();
  if(channel==='host'){
    if(typeof service.search!=='function')throw missing();
    const selected=service.selectSearchProvider?.(llmProvider)?.id;
    return {id:Object.hasOwn(searchLabels,selected)?selected:'host',
      ready:()=>service.searchReady?.(llmProvider),search:(request,signal)=>service.search(request,signal)};
  }
  const provider=service.searchProviders?.get?.(channel);
  if(!Object.hasOwn(searchLabels,channel)||provider?.id!==channel||typeof provider?.search!=='function'||
    !service.listProviders?.()?.search?.some(p=>p.id===channel)||provider.available?.()!==true)throw missing();
  return {id:channel,ready:async()=>await provider.ready?.(llmProvider)===true,search:(request,signal)=>{
    if(service.searchProviders.get(channel)!==provider||!provider.available())throw missing();
    return provider.search(request,signal);
  }};
}
export function alternateSearch(id){
  if(id==='deepseek-search-api')return 'deepseek-official';
  if(id==='deepseek-official')return 'deepseek-search-api';
}
export function fallbackQuestion(diagnosis,alternate,query){
  return {id:'cgi_search_fallback',header:'备用商品检索',
    question:searchLabels[diagnosis.channel]+'未成功。'+describeSearchFailure(diagnosis)+'。是否向'+searchLabels[alternate]+'发送「'+query+'」搜索一次？可能另行计费，不会生成图片或视频。',
    approveLabel:'同意本次备用搜索',rejectLabel:'不使用备用搜索'};
}

// Each route has its own deadline. User confirmation is outside this budget.
async function bounded(parent,ms,work){
  const timeout=AbortSignal.timeout(ms);
  const signal=parent?AbortSignal.any([parent,timeout]):timeout;
  signal.throwIfAborted();
  let cancel;
  const stopped=new Promise((_,reject)=>{
    cancel=()=>reject(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
  });
  try{
    const result=await Promise.race([work(signal),stopped]);
    signal.throwIfAborted();
    return result;
  }finally{signal.removeEventListener('abort',cancel);}
}
// Read only local provider readiness. This cannot verify balance or run a query.
export async function inspectSearch(service,settings,exec){
  let provider;
  try{provider=exec?.agent?.session?.requestContext?.()?.provider;}catch{}
  async function inspect(channel){
    let id=channel;
    try{
      const route=resolveSearch(service,channel,provider);
      id=route.id;
      const ok=await bounded(exec?.signal,1500,()=>route.ready());
      return {channel:id,state:ok===true?'ready':ok===false?'not_ready':'unknown'};
    }catch(error){
      return {channel:id,state:'unavailable',diagnosis:searchDiagnosis(error,id)};
    }
  }
  const primary=await inspect(settings.channel);
  const alternate=settings.fallback&&alternateSearch(primary.channel);
  return {status:'checked',primary,...(alternate?{backup:await inspect(alternate)}:{}),
    notice:'仅检查本地配置，未发起搜索，无法确认余额或实际可用性。备用检索仍需单独弹窗授权。'};
}
const publicCodes=new Set(['DSH_WEB_UNAVAILABLE','DSH_WEB_NOT_READY','WEB_PROVIDER_ERROR','WEB_PROVIDER_UNAVAILABLE',
  'WEB_PROVIDER_MISCONFIGURED','WEB_PROVIDER_CREDENTIAL_MISSING','WEB_PROVIDER_CONFIGURED_MISSING','WEB_PROVIDER_CONFIGURED_UNAVAILABLE']);
export async function runSearch({service,request,settings,exec,ask,timeoutMs,primaryFailure}){
  const cancelled=()=>({status:'cancelled',code:'RESEARCH_CANCELLED'});
  async function attempt(channel,prior){
    let id=channel,stage='select';
    try{
      exec?.signal?.throwIfAborted();
      const route=resolveSearch(service,channel,request.llmProvider);
      id=route.id;
      stage='ready';
      if(await bounded(exec?.signal,Math.min(timeoutMs,2000),()=>route.ready())===false)
        throw Object.assign(Error('未就绪'),{code:'DSH_WEB_NOT_READY'});
      if(prior){
        stage='consent';
        const reply=await ask(exec,fallbackQuestion(prior,id,request.query));
        if(exec?.signal?.aborted)return cancelled();
        if(reply?.approved!==true)return {declined:true};
      }
      stage='search';
      const result=await bounded(exec?.signal,timeoutMs,signal=>route.search({...request},signal));
      if(!Array.isArray(result?.sources))return {status:'failed',code:'WEB_PROVIDER_ERROR',diagnosis:{channel:id,reason:'response'}};
      return {result,channel:id};
    }catch(error){
      if(exec?.signal?.aborted||error?.code==='WEB_ABORTED'||error?.name==='AbortError')return cancelled();
      if(stage==='consent')return {declined:true};
      const diagnosis=searchDiagnosis(error,id);
      const code=diagnosis.reason==='timeout'?'WEB_SEARCH_TIMEOUT':publicCodes.has(error?.code)?error.code:'DSH_WEB_SEARCH_FAILED';
      return {status:stage==='search'?'failed':'unavailable',code,diagnosis};
    }
  }
  const first=primaryFailure??await attempt(settings.channel);
  const other=alternateSearch(first.diagnosis?.channel);
  if(!other||!settings.fallback||!ask||exec?.signal?.aborted)return first;
  const second=await attempt(other,first.diagnosis);
  if(second.declined)return {...first,fallback:'declined'};
  if(second.status==='unavailable')return {...first,fallback:'unavailable',backupDiagnosis:second.diagnosis};
  return {...second,primaryFailure:first.diagnosis,fallback:'used'};
}
