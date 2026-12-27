export function validAttachmentId(id){
  return typeof id==='string'&&id.length>0&&id.length<=256&&!/[\u0000-\u0020\u007f]/.test(id);
}
