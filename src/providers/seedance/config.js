import {createHash} from 'node:crypto';
import {DEFAULT_MODEL,modelFamily,validateModel,normalizeKey} from '../../settings/constants.js';
const CHANNELS=Object.freeze({
  metaontic:Object.freeze({origin:'https://ai.bileego.com',path:'/doubao/api/v3/contents/generations/tasks',defaultModel:DEFAULT_MODEL}),
  ark:Object.freeze({origin:'https://ark.cn-beijing.volces.com',path:'/api/v3/contents/generations/tasks'}),
});
const defaultModel=CHANNELS.metaontic.defaultModel;
function configured(value){ if(value&&typeof value.get==='function')return value.get();if(value&&typeof value==='object'&&'value' in value)return value.value;return value; }
const present=value=>value!==undefined&&value!==null&&value!=='';
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])]));
  return value;
}
export const digest=value=>hash(JSON.stringify(canonical(value)));
export {modelFamily};
function bool(v,fallback){if(v==null||v==='')return fallback;if(v===true||v==='true'||v==='1')return true;if(v===false||v==='false'||v==='0')return false;throw Error('能力开关必须为布尔值');}
export function resolveConfig(host={},env=process.env){
  const hostValue=key=>configured(host[key]);
  const read=(key,variable,fallback,inherit=true)=>present(hostValue(key))?hostValue(key):inherit&&present(env[variable])?env[variable]:fallback;
  const envProvider=String(env.METAONTIC_CGI_PROVIDER||'metaontic').trim();
  const provider=String(read('provider','METAONTIC_CGI_PROVIDER','metaontic')).trim();
  if(!Object.hasOwn(CHANNELS,provider))throw Error('视频渠道配置无效');
  const bound=hostValue('credentialProvider');
  if(present(bound)&&bound!==provider)throw Error('密钥绑定渠道不一致，请在插件设置中重新配置');
  const channel=CHANNELS[provider];
  // A route chosen in the UI must not inherit a different provider's model or credential.
  const sameProvider=provider===envProvider;
  const model=String(read('model','METAONTIC_CGI_MODEL',channel.defaultModel||'',sameProvider)).trim();
  const declared=read('modelFamily','METAONTIC_CGI_MODEL_FAMILY','',sameProvider);
  const family=validateModel(provider,model,declared);
  const defaultMax=family==='seedance-2.0'?15:30;
  const max=Number(read('maxSeconds','METAONTIC_CGI_MAX_SECONDS',defaultMax));
  if(!Number.isInteger(max)||max<4||max>defaultMax)throw Error('单段时长能力值超出系列参考范围');
  // Explicit UI clearing is authoritative. Legacy host configs and env remain supported.
  const rawKey=present(bound)?hostValue('apiKey'):(present(hostValue('apiKey'))?hostValue('apiKey'):
    provider==='ark'?(sameProvider&&env.METAONTIC_CGI_API_KEY||env.ARK_API_KEY||''):
    sameProvider?env.METAONTIC_CGI_API_KEY||'':'');
  const apiKey=normalizeKey(rawKey);
  const route={provider,model,family,origin:channel.origin,path:channel.path,minSeconds:4,maxSeconds:max,
    // Conservative defaults; multimedia extensions must be configured intentionally.
    referenceImages:bool(read('referenceImages','METAONTIC_CGI_REFERENCE_IMAGES',false,sameProvider),false),
    ...(bool(read('inlineImages','METAONTIC_CGI_INLINE_IMAGES',false,sameProvider),false)?{inlineImages:true}:{}),
    allowAudio:bool(read('allowAudio','METAONTIC_CGI_ALLOW_AUDIO',true),true),
    ratios:['16:9','9:16'],resolutions:['480p','720p']};
  return {route,apiKey,binding:apiKey?hash('metaontic-cgi-credential-v1:'+apiKey):null,configured:!!apiKey};
}
export function publicConfig(config){
  return {configured:config.configured,provider:config.route.provider,model:config.route.model,modelFamily:config.route.family,
    minSeconds:config.route.minSeconds,maxSeconds:config.route.maxSeconds,ratios:config.route.ratios,resolutions:config.route.resolutions,
    referenceImages:config.route.referenceImages,inlineImages:config.route.inlineImages===true,referenceVideoInput:false,referenceVideoNotice:'本插件目前只向视频接口传文本和图片；参考视频仅用于已观察手法转译。渠道直接视频参考需另行核实，未自动探活或收费。',allowAudio:config.route.allowAudio,
    costEstimate:null,costNotice:'尚无可靠的渠道报价接口，生成按渠道实际计费；需单独确认。'};
}
export function assertConfig(config,project){
  if(!config.configured)throw Error('尚未配置视频 API 密钥，未调用渠道');
  if(project&&(digest(config.route)!==digest(project.route)||config.binding!==project.binding))throw Error('渠道、模型、能力配置或密钥已经变化；恢复原配置后继续原项目，禁止换渠道重发');
}
export {defaultModel};

// Observed in local outputs. Keep this tied to the exact model, not a moving default.
export function observedEncoding(route,expected,metadata){
  return route?.provider==='metaontic'&&route.model==='doubao-seedance-2-0-mini-260615'&&
    expected.resolution==='480p'&&expected.ratio==='16:9'&&
    metadata.encodedWidth===864&&metadata.encodedHeight===496&&
    metadata.displayWidth===864&&metadata.displayHeight===496;
}
