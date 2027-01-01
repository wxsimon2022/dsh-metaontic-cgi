import z from '@deepseek-ai/schemastery';
export const Config=z.object({
  preferredResolution:z.union(['480p','720p']).default('480p').volatile().description('新视频默认清晰度，用户明确指定时优先采用指定值'),
  searchChannel:z.union(['host','deepseek-search-api','deepseek-official']).default('host').volatile().description('商品检索渠道，使用宿主独立的联网配置'),
  shareCreativeHistory:z.boolean().default(false).volatile().description('在当前插件实例内跨会话提示同商品近期创意'),
  searchFallback:z.boolean().default(true).volatile().description('搜索失败时弹窗询问是否使用另一已配置搜索渠道一次'),
  // Empty/undefined means environment fallback unless the UI has explicitly bound a credential.
  apiKey:z.string().default('').volatile().description('视频 API 密钥，请在插件设置页输入'),
  credentialProvider:z.union(['','metaontic','ark']).default('').volatile().description('密钥绑定渠道（由设置页维护）'),
  provider:z.union(['','metaontic','ark']).default('').volatile().description('视频渠道，空值继承环境或默认 MetaOntic AI'),
  model:z.string().default('').volatile().description('视频模型 ID，留空时使用渠道默认值或环境值'),
  modelFamily:z.union(['','seedance-2.0','seedance-2.5']).default('').volatile().description('火山 ep- 接入点的模型系列'),
  maxSeconds:z.number().min(4).max(30).step(1).volatile().description('可选：单段时长能力上限'),
  inlineImages:z.boolean().volatile().description('可选：当前渠道确认支持本地图片 Base64'),
  referenceImages:z.boolean().volatile().description('可选：明确启用图片全参考'),
  allowAudio:z.boolean().volatile().description('可选：原生音频能力'),
});
