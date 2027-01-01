export const PLUGIN_ID='metaontic-cgi';
export const PLUGIN_PACKAGE='dsh-metaontic-cgi';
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
export const MODEL_CHECK_PATH='/plugins/dsh-metaontic-cgi/check-model';
export const modelErrors={
  key:'请先填写视频 API 密钥，再校验模型。',
  config:'模型或渠道配置无效，请检查模型 ID、系列和密钥绑定。',
  auth:'渠道拒绝访问，请检查 API 密钥及模型查询权限。',
  missing:'当前渠道的模型列表中没有该 ID，请检查模型名称或访问权限。',
  unavailable:'暂时无法校验模型，请检查网络和渠道服务后重试。',
  host:'无法连接宿主模型校验服务，请重新加载插件。',
};
export const versionChannel='/metaontic-cgi/version-status';
