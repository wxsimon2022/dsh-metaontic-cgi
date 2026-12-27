export const PLUGIN_ID='metaontic-film';
export const PLUGIN_PACKAGE='dsh-metaontic-film';
export const DEFAULT_MODEL='doubao-seedance-2-0-mini-260615';
export const families=['seedance-2.0','seedance-2.5'];
export const providers=['metaontic','ark'];
export const modelFamily=model=>/seedance[-_.]2[-_.]0(?:[-_.]|$)/i.test(model)?'seedance-2.0':/seedance[-_.]2[-_.]5(?:[-_.]|$)/i.test(model)?'seedance-2.5':null;
export function validateModel(provider,model,declared=''){
  if(!providers.includes(provider))throw Error('视频渠道配置无效');
  if(declared&&!families.includes(declared))throw Error('仅适配 Seedance 2.0/2.5');
  const detected=modelFamily(model);
  if(detected&&declared&&detected!==declared)throw Error('模型 ID 与系列配置不一致');
  const family=detected||(provider==='ark'&&model.startsWith('ep-')&&declared)||null;
  if(!model||!family||/\s/.test(model))throw Error('需要配置受支持的 Seedance 模型 ID；火山接入点 ID 还需明确系列');
  return family;
}
export function normalizeKey(key){
  const value=String(key??'').trim().replace(/^Bearer\s+/i,'');
  if(value&&/\s|^authorization:/i.test(value))throw Error('API 密钥格式无效');
  return value;
}
