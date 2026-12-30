// Only fixed codes and public messages may be persisted or returned to the host.
const messages=new Map([
  ['ARTIFACT_PENDING','原任务已完成，图片尚未就绪'],
  ['QUERY_FAILED','图片任务查询暂时失败'],
  ['IMAGE_DOWNLOAD','原图下载暂时失败'],
  ['IMAGE_ACCESS','图片渠道拒绝访问，请核实账户权限'],
  ['IMAGE_RESPONSE','图片渠道返回格式异常，请核对原任务'],
  ['IMAGE_AMBIGUOUS','原任务返回多张图片，无法唯一确定原图'],
  ['IMAGE_URL','原图地址为非公网或不符合 HTTPS 限制'],
  ['IMAGE_DNS','原图域名解析到非公网地址，请检查代理或 DNS 后重取原图'],
  ['IMAGE_REDIRECT','原图下载地址发生跳转，已停止下载并保留原任务'],
  ['IMAGE_SIZE','原图超过大小限制'],
  ['IMAGE_INVALID','图片格式或完整性校验失败'],
  ['IMAGE_CHANGED','取回的图片与已保存摘要不一致'],
  ['IMAGE_SAVE','原图保存失败，请检查本地存储'],
  ['IMAGE_REQUEST','图片渠道拒绝请求，请核对原任务']
]);
export class ImageReadError extends Error{
  constructor(code){
    super(messages.get(code));
    this.code=code;
  }
}
export const imageIssue=code=>messages.get(code);
export const transientImageIssue=code=>['ARTIFACT_PENDING','QUERY_FAILED','IMAGE_DOWNLOAD'].includes(code);
