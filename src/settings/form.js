import {searchLabels} from '../shared/search.js';
// Pure, browser-safe form logic. Never expose the stored key in a view model.
import {MODEL_CHECK_PATH,modelErrors,providers,normalizeKey,validateModel} from './constants.js';
const capability=value=>value===true?'on':value===false?'off':'inherit';
export function viewOf(snapshot={}){
  snapshot=snapshot??{};
  const value=snapshot.value??{};
  const provider=providers.includes(value.provider)?value.provider:'metaontic';
  const storedKey=Boolean(snapshot.secrets?.apiKey||value.apiKey);
  return {provider,preferredResolution:value.preferredResolution==='720p'?'720p':'480p',searchChannel:Object.hasOwn(searchLabels,value.searchChannel)?value.searchChannel:'host',searchFallback:value.searchFallback!==false,shareCreativeHistory:value.shareCreativeHistory===true,model:value.model||'',modelFamily:value.modelFamily||'',
    inlineImages:capability(value.inlineImages),referenceImages:capability(value.referenceImages),credentialProvider:value.credentialProvider||'',storedKey,revision:snapshot.revision};
}
export function draftOf(snapshot={}){
  const {provider,preferredResolution,searchChannel,searchFallback,shareCreativeHistory,model,modelFamily,inlineImages,referenceImages,revision}=viewOf(snapshot);
  return {provider,preferredResolution,searchChannel,searchFallback,shareCreativeHistory,model,modelFamily,inlineImages,referenceImages,key:'',clear:false,revision};
}
export function editProvider(draft,provider){
  if(!providers.includes(provider))throw Error('视频渠道配置无效');
  if(provider===draft.provider)return draft;
  return {...draft,provider,model:'',modelFamily:'',inlineImages:'off',referenceImages:'off',key:'',clear:false};
}
export function saveOps(snapshot,draft){
  if(snapshot?.status!=='ready'||snapshot.writable===false||snapshot.revision==null)throw Error('宿主配置暂不可写');
  if(draft.revision!==snapshot.revision)throw Error('配置已在其他位置修改，请刷新后重试');
  const old=viewOf(snapshot), provider=draft.provider;
  const switched=provider!==old.provider;
  const model=String(draft.model??'').trim();
  const family=String(draft.modelFamily??'').trim();
  if(!['480p','720p'].includes(draft.preferredResolution))throw Error('视频清晰度无效');
  const preferencesOnly=(draft.preferredResolution!==old.preferredResolution||draft.searchChannel!==old.searchChannel||draft.searchFallback!==old.searchFallback||draft.shareCreativeHistory!==old.shareCreativeHistory)&&
    !switched&&!draft.key&&!draft.clear&&model===old.model&&family===old.modelFamily&&
    draft.inlineImages===old.inlineImages&&draft.referenceImages===old.referenceImages;
  if(!preferencesOnly&&(model||provider==='ark'))validateModel(provider,model,family);
  else if(!providers.includes(provider))throw Error('视频渠道配置无效');
  const key=normalizeKey(draft.key);
  if(draft.clear&&key)throw Error('不能同时清除和设置密钥');
  if(switched&&!key)throw Error('切换渠道时必须输入该渠道新的 API 密钥');
  const ops=[];
  const set=(field,value)=>ops.push({op:'set',path:[field],value});
  if(typeof draft.shareCreativeHistory!=='boolean')throw Error('创意避重设置无效');
  if(!Object.hasOwn(searchLabels,draft.searchChannel)||typeof draft.searchFallback!=='boolean')throw Error('商品搜索配置无效');
  for(const name of ['preferredResolution','searchChannel','searchFallback','shareCreativeHistory'])if(draft[name]!==old[name])set(name,draft[name]);
  // Do not overwrite inherited env model, or touch unchanged credentials on a normal save.
  if(switched||key||draft.clear||model!==old.model||family!==old.modelFamily){
    set('provider',provider);
    set('model',model);
    set('modelFamily',family);
  }
  for(const field of ['inlineImages','referenceImages']){
    const next=draft[field]??old[field];
    if(!['inherit','on','off'].includes(next))throw Error('图片能力设置无效');
    if(next!==old[field]){
      if(next==='inherit')throw Error('请通过宿主配置管理恢复环境继承');
      set(field,next==='on');
    }
  }
  if(key||draft.clear){
    set('apiKey',key);
    set('credentialProvider',provider);
  }
  return ops;
}
async function verifyDraft(ops,request,old){
  const values=Object.fromEntries(ops.map(op=>[op.path[0],op.value]));
  let result;
  try{
    const response=await request(MODEL_CHECK_PATH,{
      method:'POST',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({provider:values.provider??old.provider,model:values.model??old.model,modelFamily:values.modelFamily??old.modelFamily,key:values.apiKey||''}),
    });
    if(response.ok)result=(await response.json()).result;
  }catch{throw Error(modelErrors.host);}
  if(result!=='ok')throw Error(Object.hasOwn(modelErrors,result)?modelErrors[result]:modelErrors.host);
}
export async function persistForm(form,draft,request=globalThis.fetch){
  let before;
  try{before=form.getSnapshot();}catch{throw Error('无法读取宿主配置');}
  const ops=saveOps(before,draft);
  if(!ops.length)return false;
  if(typeof form.mutate!=='function')throw Error('当前 DSH 版本不支持安全的批量保存');
  const old=viewOf(before);
  const clearOnly=draft.clear&&draft.provider===old.provider&&draft.model.trim()===old.model&&draft.modelFamily===old.modelFamily;
  if(draft.clear&&!clearOnly)throw Error('请单独清除密钥，不能同时更改模型。');
  const videoOps=ops.filter(op=>!['preferredResolution','searchChannel','searchFallback','shareCreativeHistory'].includes(op.path[0]));
  if(!clearOnly&&videoOps.length)await verifyDraft(videoOps,request,old);
  const latest=form.getSnapshot();
  if(latest?.revision!==before.revision||latest.status!=='ready'||latest.writable===false)
    throw Error('配置已在其他位置修改，请刷新后重试');
  let accepted;
  try {accepted=await form.mutate(ops,before.revision);}
  catch {throw Error('宿主保存失败，请重试');}
  if(!accepted)throw Error('宿主未接受配置，可能已发生冲突，请刷新后重试');
  return true;
}
