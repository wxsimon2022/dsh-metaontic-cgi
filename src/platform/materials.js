import {createHash} from 'node:crypto';
import {validAttachmentId} from '../businesses/video/material-reference.js';
import {PACK_MAX,PACK_NAME,parseMaterialPack} from '../assets/transport.js';
// Only host-admitted user-origin attachments in the current session.
// Pack-derived locators are plugin-generated and never passed to the host as
// attachment IDs, filenames or paths. They address a verified file ref + index.
const formats=new Set(['image/png','image/jpeg','image/webp']);
const MAX_BYTES=8*1024*1024,MAX_TOTAL=24*1024*1024,LIST_PACKS=3;
const PACK_LOCATOR=/^cgi-pack:([a-f0-9]{64}):([0-8])$/;
function usable(ref){
  return ref&&validAttachmentId(ref.attachmentId)&&formats.has(ref.mediaType)&&
    Number.isSafeInteger(ref.bytes)&&ref.bytes>0&&ref.bytes<=MAX_BYTES&&
    Number.isSafeInteger(ref.width)&&ref.width>0&&Number.isSafeInteger(ref.height)&&ref.height>0;
}
function usablePack(ref){
  return ref&&validAttachmentId(ref.attachmentId)&&typeof ref.name==='string'&&PACK_NAME.test(ref.name)&&Number.isSafeInteger(ref.bytes)&&ref.bytes>=13&&ref.bytes<=PACK_MAX;
}
const packKey=ref=>createHash('sha256').update(ref.attachmentId).digest('hex');
function metadata(ref){
  return {attachmentId:ref.attachmentId,mediaType:ref.mediaType,bytes:ref.bytes,width:ref.width,height:ref.height,
    ...(typeof ref.name==='string'?{name:ref.name.replace(/^.*[\\/]/,'').slice(0,120)}:{})};
}
function packMetadata(ref,key,index,pack,img){
  return {attachmentId:`cgi-pack:${key}:${index}`,mediaType:img.type,bytes:img.bytes,width:img.width,height:img.height,name:img.name,
    materialSource:'product_asset_pack',packName:ref.name,productName:pack.product.name,productOrigin:pack.product.origin,
    scope:img.scope,referenceScope:img.referenceScope,contentSha256:img.sha256,main:pack.product.mainImageId===img.id,visualAnalysis:false};
}
// Keep Base64 out of serialized metadata and frozen project records. Only
// encode on access, after the host has verified the selected original.
function resolvedImage(meta,data){
  return Object.defineProperty({...meta,data},'base64',{get:()=>data.toString('base64')});
}
export function createMaterials(getService){
  async function catalog(exec,selected){
    let service;
    try{service=getService(exec);}catch{return null;}
    const session=exec?.agent?.session;
    if((typeof service?.readImage!=='function'&&typeof service?.readFileStream!=='function')||typeof session?.readEvents!=='function')return null;
    let events;
    try{events=await session.readEvents();}catch{return null;}
    if(!Array.isArray(events))return null;
    const refs=new Map(),packs=new Map();
    for(const event of events){
      if(event?.type!=='user/message'||event.data?.source?.kind!=='user'||event.data?.role!=='user'||!Array.isArray(event.data.content))continue;
      for(const part of event.data.content){
        if(selected&&!selected.has(part?.attachment?.attachmentId))continue;
        if(part?.type==='image'&&usable(part.attachment)&&typeof service.readImage==='function')refs.set(part.attachment.attachmentId,part.attachment);
        if(part?.type==='file'&&usablePack(part.attachment)){const key=packKey(part.attachment);packs.delete(key);packs.set(key,part.attachment);}
      }
    }
    return {service,refs,packs};
  }
  async function readPack(c,key,exec){
    const ref=c.packs.get(key);
    if(!ref||typeof c.service.readFileStream!=='function'||typeof c.service.validateImage!=='function')throw Error('当前 DSH 宿主无法安全读取并验证商品素材包，请切换视觉模型使用原生图片');
    const data=Buffer.allocUnsafe(ref.bytes);let count=0;
    for await(const chunk of c.service.readFileStream(ref,exec?.signal)){
      if(exec?.signal?.aborted||!(chunk instanceof Uint8Array)||count+chunk.byteLength>ref.bytes)throw Error('商品素材包读取取消或字节长度越界');
      data.set(chunk,count);count+=chunk.byteLength;
    }
    if(exec?.signal?.aborted||count!==ref.bytes)throw Error('商品素材包实际字节长度不匹配');
    return {ref,pack:await parseMaterialPack(data,ref.name)};
  }
  async function packCatalog(c,exec,ids){
    const keys=ids===undefined?[...c.packs.keys()].slice(-LIST_PACKS):[...new Set(ids.map(id=>typeof id==='string'?PACK_LOCATOR.exec(id)?.[1]:null).filter(k=>k&&c.packs.has(k)))];
    const images=[],invalidPacks=[];
    for(const key of keys){
      try{const {ref,pack}=await readPack(c,key,exec);for(const [i,img] of pack.images.entries())images.push(packMetadata(ref,key,i,pack,img));}
      catch{invalidPacks.push({name:c.packs.get(key).name,reason:'当前宿主无法验证素材包或素材已损坏，请重新选择/上传，必要时切换视觉模型'});}
    }
    return {images,invalidPacks};
  }
  async function list(exec,uploadIds){
    const c=await catalog(exec,uploadIds?new Set(uploadIds):null);
    if(!c)return {status:'unavailable',images:[],notice:'当前宿主无法读取会话附件；可提供确切公网 HTTPS 图片，或仅设计文字方案。'};
    const p=await packCatalog(c,exec);
    return {status:'available',images:[...c.refs.values()].slice(-100).map(metadata).concat(p.images).slice(-100),...(p.invalidPacks.length?{invalidPacks:p.invalidPacks}:{}),
      notice:'仅列出本会话实际用户上传的 PNG/JPEG/WebP 或最近3个已校验商品素材包中的原图（单张不超过8 MiB）。素材包图片没有投递给对话模型，不代表已看图；按本条消息的素材包名称和真实用途绑定。未自动选用、上传至视频渠道或鉴定内容。'};
  }
  async function lookup(exec,ids){
    const c=await catalog(exec);if(!c)return ()=>null;
    const p=await packCatalog(c,exec,ids);
    const packRefs=new Map(p.images.map(i=>[i.attachmentId,i]));
    return id=>c.refs.has(id)?metadata(c.refs.get(id)):packRefs.get(id)??null;
  }
  async function resolve(ids,exec){
    if(!Array.isArray(ids)||ids.length>9)throw Error('单次最多读取9张实际图片');
    const c=await catalog(exec);
    if(!c)throw Error('当前 DSH 附件服务不可用；未发送图片或生成请求');
    const result=new Map(),loaded=new Map();let total=0;
    for(const id of new Set(ids)){
      if(exec?.signal?.aborted)throw Error('素材读取已取消');
      const ref=c.refs.get(id);
      if(!ref){
        const match=typeof id==='string'&&PACK_LOCATOR.exec(id);
        if(!match||!c.packs.has(match[1]))throw Error('附件不属于当前会话的用户上传图片或素材包，或格式/大小不支持');
        let value=loaded.get(match[1]);
        if(!value){value=await readPack(c,match[1],exec);loaded.set(match[1],value);}
        const index=Number(match[2]),img=value.pack.images[index];
        if(!img)throw Error('商品素材包中不存在所选图片');
        total+=img.bytes;if(total>MAX_TOTAL)throw Error('本次图片总大小超过24 MiB');
        const data=Buffer.from(img.data);
        // The existing official host decoder verifies the real raster; no
        // vision model call, provider request or image re-encoding is needed.
        try{await c.service.validateImage({data,mediaType:img.type,name:img.name});}catch{throw Error('商品素材包图片解码验证失败，请重新上传');}
        if(exec?.signal?.aborted)throw Error('素材读取已取消');
        result.set(id,resolvedImage(packMetadata(value.ref,match[1],index,value.pack,img),data));
        // Keep only packs that contain an image still to be resolved, not all
        // previous originals. The final result stays bounded by selected bytes.
        if(!ids.some(other=>other!==id&&!result.has(other)&&typeof other==='string'&&PACK_LOCATOR.exec(other)?.[1]===match[1]))loaded.delete(match[1]);
        continue;
      }
      total+=ref.bytes;if(total>MAX_TOTAL)throw Error('本次图片总大小超过24 MiB');
      let image;
      try{image=await c.service.readImage(ref,exec?.signal);}catch{throw Error('真实附件读取或完整性验证失败，请重新上传');}
      if(!image||!usable(image.ref)||image.ref.attachmentId!==id||['mediaType','bytes','width','height'].some(k=>image.ref[k]!==ref[k])||
        !(image.data instanceof Uint8Array)||image.data.byteLength!==ref.bytes)throw Error('附件数据与宿主记录不一致');
      const data=Buffer.from(image.data);
      const signature=ref.mediaType==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
        ref.mediaType==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:
        data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
      if(!signature)throw Error('附件实际图片格式不匹配');
      result.set(id,resolvedImage({...metadata(ref),contentSha256:createHash('sha256').update(data).digest('hex')},data));
    }
    return result;
  }
  // Bind real bytes, not just mutable locators or model-written hashes.
  // Drop the data immediately after hashing; prepare and submit re-read bytes.
  async function freeze(exec,ids){
    const images=await resolve(ids,exec),frozen=new Map();
    for(const [id,{data,...meta}] of images)frozen.set(id,{...meta,contentSha256:createHash('sha256').update(data).digest('hex')});
    return id=>frozen.get(id)??null;
  }
  return {list,lookup,resolve,freeze};
}
