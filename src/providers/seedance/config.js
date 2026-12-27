import {createHash} from 'node:crypto';
const CHANNELS=Object.freeze({
  metaontic:Object.freeze({origin:'https://ai.bileego.com',path:'/doubao/api/v3/contents/generations/tasks',defaultModel:'doubao-seedance-2-0-mini-260615'}),
  ark:Object.freeze({origin:'https://ark.cn-beijing.volces.com',path:'/api/v3/contents/generations/tasks'}),
});
const defaultModel=CHANNELS.metaontic.defaultModel;
function configured(value){ if(value&&typeof value==='object'&&'value' in value)return value.value;return value; }
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])]));
  return value;
}
export const digest=value=>hash(JSON.stringify(canonical(value)));
export const modelFamily=model=>/seedance[-_.]2[-_.]0(?:[-_.]|$)/i.test(model)?'seedance-2.0':/seedance[-_.]2[-_.]5(?:[-_.]|$)/i.test(model)?'seedance-2.5':null;
function bool(v,fallback){if(v==null||v==='')return fallback;if(v===true||v==='true'||v==='1')return true;if(v===false||v==='false'||v==='0')return false;throw Error('能力开关必须为布尔值');}
export function resolveConfig(host={},env=process.env){
  const read=(key,variable,fallback)=>configured(host[key])??env[variable]??fallback;
  const provider=String(read('provider','METAONTIC_FILM_PROVIDER','metaontic')).trim();
  if(!Object.hasOwn(CHANNELS,provider))throw Error('视频渠道配置无效');
  const channel=CHANNELS[provider];
  const model=String(read('model','METAONTIC_FILM_MODEL',channel.defaultModel||'')).trim();
  const declared=read('modelFamily','METAONTIC_FILM_MODEL_FAMILY','');
  const detected=modelFamily(model);
  if(declared && !['seedance-2.0','seedance-2.5'].includes(declared))throw Error('仅适配 Seedance 2.0/2.5');
  if(detected && declared && detected!==declared)throw Error('模型 ID 与系列配置不一致');
  const family=detected || (model.startsWith('ep-')&&declared)||null;
  if(!model||!family)throw Error('需要配置受支持的 Seedance 模型 ID；火山接入点 ID 还需明确系列');
  const defaultMax=family==='seedance-2.0'?15:30;
  const max=Number(read('maxSeconds','METAONTIC_FILM_MAX_SECONDS',defaultMax));
  if(!Number.isInteger(max)||max<4||max>defaultMax)throw Error('单段时长能力值超出系列参考范围');
  const rawKey=String(read('apiKey','METAONTIC_FILM_API_KEY',provider==='ark'?env.ARK_API_KEY||'':'')).trim();
  const apiKey=rawKey.replace(/^Bearer\s+/i,'');
  if(apiKey&&/\s|^authorization:/i.test(apiKey))throw Error('API 密钥格式无效');
  const route={provider,model,family,origin:channel.origin,path:channel.path,minSeconds:4,maxSeconds:max,
    // Conservative defaults; multimedia extensions must be configured intentionally.
    referenceImages:bool(read('referenceImages','METAONTIC_FILM_REFERENCE_IMAGES',false),false),
    allowAudio:bool(read('allowAudio','METAONTIC_FILM_ALLOW_AUDIO',true),true),
    ratios:['16:9','9:16'],resolutions:['480p','720p']};
  return {route,apiKey,binding:apiKey?hash('metaontic-film-credential-v1:'+apiKey):null,configured:!!apiKey};
}
export function publicConfig(config){
  return {configured:config.configured,provider:config.route.provider,model:config.route.model,modelFamily:config.route.family,
    minSeconds:config.route.minSeconds,maxSeconds:config.route.maxSeconds,ratios:config.route.ratios,resolutions:config.route.resolutions,
    referenceImages:config.route.referenceImages,allowAudio:config.route.allowAudio,
    costEstimate:null,costNotice:'尚无可靠的渠道报价接口，生成按渠道实际计费；需单独确认。'};
}
export function assertConfig(config,project){
  if(!config.configured)throw Error('尚未配置视频 API 密钥，未调用渠道');
  if(project&&(digest(config.route)!==digest(project.route)||config.binding!==project.binding))throw Error('渠道、模型、能力配置或密钥已经变化；恢复原配置后继续原项目，禁止换渠道重发');
}
export {defaultModel};
