import {digest,hash} from '../seedance/config.js';
import {normalizeKey} from '../../settings/constants.js';
// From dsh-metaontic-media's shared model registry and image SDK contract;
// model listing/adapter contract does not prove the user's paid entitlement.
export const SEEDREAM_MODEL='doubao-seedream-5-5-261028';
export const IMAGE_SIZES=Object.freeze({'16:9':'1424x800','9:16':'800x1424'});
export const IMAGE_ROUTE=Object.freeze({provider:'metaontic',origin:'https://ai.bileego.com',path:'/v1/tasks',model:SEEDREAM_MODEL,quality:'1K',maxReferences:4});
export function resolveImageConfig(videoConfig,env=process.env){
  // Only inherit a credential from the same MetaOntic provider. An Ark video
  // key must never cross the boundary. An explicit image key takes priority.
  const dedicated=env.METAONTIC_CGI_IMAGE_API_KEY;
  const apiKey=normalizeKey(dedicated??(videoConfig?.route?.provider==='metaontic'?videoConfig.apiKey:''));
  return {route:IMAGE_ROUTE,apiKey,configured:Boolean(apiKey),binding:apiKey?hash('metaontic-cgi-image-credential-v1:'+apiKey):null};
}
export function publicImageConfig(config){
  return {provider:config.route.provider,model:config.route.model,configured:config.configured,quality:'1K',sizes:IMAGE_SIZES,
    maxReferences:4,asyncTasks:true,costEstimate:null,notice:'MetaOntic 图片接口与视频费用独立；模型权限和价格未实测。'};
}
export function assertImageConfig(config,board){
  if(!config?.configured||!config.apiKey)throw Error('未配置 MetaOntic 图片密钥：MetaOntic 视频密钥可复用，Ark 渠道请单独配置 METAONTIC_CGI_IMAGE_API_KEY');
  if(board&&(board.binding!==config.binding||digest(board.route)!==digest(config.route)))throw Error('图片账户或渠道已变化，不能继续旧任务；新设计须重新规划及授权');
}
