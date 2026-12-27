import {mkdir,open,readFile,link,lstat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {MAX_IMAGE_BYTES} from '../../providers/seedream/artifact.js';
const sum=data=>createHash('sha256').update(data).digest('hex');
const PNG=Buffer.from([137,80,78,71,13,10,26,10]);
const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
function jpegSize(b){
  let i=2,size=[];
  while(i+4<=b.length){
    if(b[i]!==255)break;
    while(b[i]===255)i++;
    const m=b[i++];if(m===0xda)return size;if(m===0xd9)break;
    if(m===0x01||(m>=0xd0&&m<=0xd7))continue;
    if(i+2>b.length)break;
    const n=b.readUInt16BE(i);if(n<2||i+n>b.length)break;
    if(sof.has(m)&&n>=8)size=[b.readUInt16BE(i+5),b.readUInt16BE(i+3)];
    i+=n;
  }
  return [];
}
function webpSize(b){
  // Only a still image; animation is outside the still keyframe contract.
  if(b.readUInt32LE(4)+8!==b.length)return [];
  const type=b.toString('ascii',12,16);
  if(type==='VP8X'&&b.length>=30&&!(b[20]&2))return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
  if(type==='VP8 '&&b.length>=30&&b.subarray(23,26).equals(Buffer.from([0x9d,0x01,0x2a])))return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  if(type==='VP8L'&&b.length>=25&&b[20]===0x2f){const v=b.readUInt32LE(21);return [1+(v&0x3fff),1+((v>>>14)&0x3fff)];}
  return [];
}
function stillPng(b){
  let offset=8,idat=false,chunks=0;
  while(offset+12<=b.length&&++chunks<=10000){
    const n=b.readUInt32BE(offset),t=b.toString('ascii',offset+4,offset+8),next=offset+12+n;
    if(next>b.length||t==='acTL'||t==='fcTL'||t==='fdAT')return false;
    if(t==='IDAT'&&n>0)idat=true;
    if(t==='IEND')return idat&&n===0&&next===b.length;
    offset=next;
  }
  return false;
}
export function inspectImageBytes(b){
  if(!Buffer.isBuffer(b)||b.length<24||b.length>MAX_IMAGE_BYTES)throw Error('图片文件大小不合法');
  let mediaType,width,height;
  if(b.subarray(0,8).equals(PNG)&&b.length>=33&&b.readUInt32BE(8)===13&&b.toString('ascii',12,16)==='IHDR'&&stillPng(b)){
    mediaType='image/png';width=b.readUInt32BE(16);height=b.readUInt32BE(20);
  }else if(b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217){
    mediaType='image/jpeg';[width,height]=jpegSize(b);
  }else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
    mediaType='image/webp';[width,height]=webpSize(b);
  }
  if(!mediaType||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||width>4096||height>4096||width*height>16777216)throw Error('图片文件头或像素尺寸不合法');
  return {mediaType,width,height,bytes:b.length,sha256:sum(b)};
}
const validId=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const extension=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
export function createKeyframeFiles(root){
  function path(boardId,frameId,meta){
    if(!validId(boardId)||!/^kf_(opening|proof|climax|hero)$/.test(frameId)||!validId(meta.sha256)||!Object.hasOwn(extension,meta.mediaType))throw Error('关键帧素材 ID 无效');
    return join(root,'images',boardId,frameId+'-'+meta.sha256+'.'+extension[meta.mediaType]);
  }
  async function read(boardId,frameId,meta){
    const file=path(boardId,frameId,meta),stat=await lstat(file);
    if(!stat.isFile()||stat.size!==meta.bytes||stat.size>MAX_IMAGE_BYTES)throw Error('关键帧文件与记录不符');
    const data=await readFile(file),actual=inspectImageBytes(data);
    if(Object.keys(actual).some(k=>actual[k]!==meta[k]))throw Error('关键帧原图摘要不匹配');
    return {data,localPath:file,...actual};
  }
  async function save(boardId,frameId,data){
    const meta=inspectImageBytes(data),file=path(boardId,frameId,meta),dir=join(root,'images',boardId);
    await mkdir(dir,{recursive:true,mode:0o700});
    const temp=file+'.'+randomUUID()+'.part';let handle;
    try{
      handle=await open(temp,'wx',0o600);await handle.writeFile(data);await handle.sync();await handle.close();handle=null;
      try{await link(temp,file);}catch(e){if(e.code!=='EEXIST')throw e;}
      const saved=await read(boardId,frameId,meta);
      return {localPath:saved.localPath,...meta};
    }finally{if(handle)await handle.close().catch(()=>{});await rm(temp,{force:true}).catch(()=>{});}
  }
  return {save,read};
}
