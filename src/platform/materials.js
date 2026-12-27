import {validAttachmentId} from '../businesses/video/material-reference.js';
// DSH durable attachments: only host-admitted, user-origin image blocks in
// the current session. A model-supplied ID is never a path or a storage ref.
const formats=new Set(['image/png','image/jpeg','image/webp']);
const MAX_BYTES=8*1024*1024;
function usable(ref){
  return ref&&validAttachmentId(ref.attachmentId)&&formats.has(ref.mediaType)&&
    Number.isSafeInteger(ref.bytes)&&ref.bytes>0&&ref.bytes<=MAX_BYTES&&
    Number.isSafeInteger(ref.width)&&ref.width>0&&Number.isSafeInteger(ref.height)&&ref.height>0;
}
function metadata(ref){
  // Names are display-only; never interpret them as paths.
  return {attachmentId:ref.attachmentId,mediaType:ref.mediaType,bytes:ref.bytes,width:ref.width,height:ref.height,
    ...(typeof ref.name==='string'?{name:ref.name.replace(/^.*[\\/]/,'').slice(0,120)}:{})};
}
export function createMaterials(getService){
  async function catalog(exec){
    let service;
    try{service=getService(exec);}catch{return null;}
    const session=exec?.agent?.session;
    if(typeof service?.readImage!=='function'||typeof session?.readEvents!=='function')return null;
    let events;
    try{events=await session.readEvents();}catch{return null;}
    if(!Array.isArray(events))return null;
    const refs=new Map();
    for(const event of events){
      if(event?.type!=='user/message'||event.data?.source?.kind!=='user'||event.data?.role!=='user'||!Array.isArray(event.data.content))continue;
      for(const part of event.data.content){
        if(part?.type==='image'&&usable(part.attachment))refs.set(part.attachment.attachmentId,part.attachment);
      }
    }
    return {service,refs};
  }
  async function list(exec){
    const c=await catalog(exec);
    if(!c)return {status:'unavailable',images:[],notice:'当前宿主无法读取会话附件；可提供确切公网 HTTPS 图片，或仅设计文字方案。'};
    return {status:'available',images:[...c.refs.values()].slice(-100).map(metadata),
      notice:'仅列出本会话用户上传的 PNG/JPEG/WebP（单张不超过8 MiB）。未自动选用、上传或鉴定内容；须按当前商品和实际可见范围选择。'};
  }
  async function lookup(exec){
    const c=await catalog(exec);
    return id=>c?.refs.has(id)?metadata(c.refs.get(id)):null;
  }
  async function resolve(ids,exec){
    if(!Array.isArray(ids)||ids.length>9)throw Error('单次最多读取9张实际图片');
    const c=await catalog(exec);
    if(!c)throw Error('当前 DSH 附件服务不可用；未发送图片或生成请求');
    const result=new Map();let total=0;
    for(const id of new Set(ids)){
      if(exec?.signal?.aborted)throw Error('素材读取已取消');
      const ref=c.refs.get(id);
      if(!ref)throw Error('附件不属于当前会话的用户上传图片，或格式/大小不支持');
      total+=ref.bytes;
      if(total>24*1024*1024)throw Error('本次图片总大小超过24 MiB');
      let image;
      try{image=await c.service.readImage(ref,exec?.signal);}catch{throw Error('真实附件读取或完整性验证失败，请重新上传');}
      if(!image||!usable(image.ref)||image.ref.attachmentId!==id||['mediaType','bytes','width','height'].some(k=>image.ref[k]!==ref[k])||
        !(image.data instanceof Uint8Array)||image.data.byteLength!==ref.bytes)throw Error('附件数据与宿主记录不一致');
      const data=Buffer.from(image.data);
      // The host verifies decoding and content identity, too. Restrict the
      // actual payload to these raster types, not HTML or arbitrary files.
      const signature=ref.mediaType==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
        ref.mediaType==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:
        data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
      if(!signature)throw Error('附件实际图片格式不匹配');
      result.set(id,{...metadata(ref),data});
    }
    return result;
  }
  return {list,lookup,resolve};
}
