// Pure, browser-safe form logic. Never expose the stored key in a view model.
import {DEFAULT_MODEL,providers,normalizeKey,validateModel} from './constants.js';
const capability=value=>value===true?'on':value===false?'off':'inherit';
export function viewOf(snapshot={}){
  snapshot=snapshot??{};
  const value=snapshot.value??{};
  const provider=providers.includes(value.provider)?value.provider:'metaontic';
  const storedKey=Boolean(snapshot.secrets?.apiKey||value.apiKey);
  return {provider,model:value.model||'',modelFamily:value.modelFamily||'',
    inlineImages:capability(value.inlineImages),referenceImages:capability(value.referenceImages),credentialProvider:value.credentialProvider||'',storedKey,revision:snapshot.revision};
}
export function draftOf(snapshot={}){
  const {provider,model,modelFamily,inlineImages,referenceImages,revision}=viewOf(snapshot);
  return {provider,model,modelFamily,inlineImages,referenceImages,key:'',clear:false,revision};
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
  validateModel(provider,model||(provider==='metaontic'?DEFAULT_MODEL:''),family);
  const key=normalizeKey(draft.key);
  if(draft.clear&&key)throw Error('不能同时清除和设置密钥');
  if(switched&&!key)throw Error('切换渠道时必须输入该渠道新的 API 密钥');
  const ops=[];
  const set=(field,value)=>ops.push({op:'set',path:[field],value});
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
export async function persistForm(form,draft){
  let before;
  try{before=form.getSnapshot();}catch{throw Error('无法读取宿主配置');}
  const ops=saveOps(before,draft);
  if(!ops.length)return false;
  if(typeof form.mutate!=='function')throw Error('当前 DSH 版本不支持安全的批量保存');
  let accepted;
  try {accepted=await form.mutate(ops,before.revision);}
  catch {throw Error('宿主保存失败，请重试');}
  if(!accepted)throw Error('宿主未接受配置，可能已发生冲突，请刷新后重试');
  return true;
}
