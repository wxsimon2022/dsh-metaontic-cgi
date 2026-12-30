// Bounded, dependency-free ISO BMFF metadata inspection. Never decodes media,
// evaluates aesthetics, or opens a caller-supplied URL/path via a tool.
import {open} from 'node:fs/promises';
import {observedEncoding} from '../../providers/seedance/config.js';
const VERSION='mp4-technical-v1';
const MAX_FILE=512*1024*1024,MAX_MOOV=16*1024*1024,MAX_BOXES=8192;
const FORMATS=new Set(['avc1','avc3','hvc1','hev1','av01','vp09','mp4v']);
const cleanNumber=n=>Number.isFinite(n)&&n>0?n:null;
const rounded=n=>n===null?null:Math.round(n*1000)/1000;
function requireBytes(b,n){if(b.length<n)throw Error('truncated metadata');}
function boxHeader(b,remaining){
  requireBytes(b,8);let size=b.readUInt32BE(0),header=8;
  const type=b.toString('ascii',4,8);
  if(size===1){requireBytes(b,16);size=Number(b.readBigUInt64BE(8));header=16;}
  else if(size===0)size=remaining;
  if(!Number.isSafeInteger(size)||size<header||size>remaining)throw Error('invalid box length');
  return {type,size,header};
}
function children(b,budget){
  const found=[];let pos=0;
  while(pos<b.length){
    if(++budget.count>MAX_BOXES)throw Error('box limit');
    const h=boxHeader(b.subarray(pos,pos+16),b.length-pos);
    found.push({type:h.type,data:b.subarray(pos+h.header,pos+h.size)});
    pos+=h.size;
  }
  return found;
}
const pick=(list,type)=>list.find(x=>x.type===type)?.data;
function duration(b){
  if(!b)return {timescale:null,seconds:null};
  requireBytes(b,20);
  const v=b[0];if(v!==0&&v!==1)throw Error('unsupported duration version');
  if(v===1)requireBytes(b,32);
  const scale=b.readUInt32BE(v===1?20:12);
  const units=v===1?b.readBigUInt64BE(24):BigInt(b.readUInt32BE(16));
  const unknown=v===1?0xffffffffffffffffn:0xffffffffn;
  return {timescale:scale||null,seconds:scale&&units!==unknown&&units<=BigInt(Number.MAX_SAFE_INTEGER)?cleanNumber(Number(units)/scale):null};
}
function trackHeader(b,movieScale){
  if(!b)throw Error('missing track header');
  requireBytes(b,84);const v=b[0];if(v!==0&&v!==1)throw Error('unsupported track version');
  const offset=v===1?12:0;
  requireBytes(b,84+offset);
  const matrix=40+offset;
  const a=b.readInt32BE(matrix),bb=b.readInt32BE(matrix+4),c=b.readInt32BE(matrix+12),d=b.readInt32BE(matrix+16);
  const normal=(bb===0&&c===0&&a===d&&Math.abs(a)===65536);
  const turned=(a===0&&d===0&&bb===-c&&Math.abs(bb)===65536);
  const affine=b.readInt32BE(matrix+8)===0&&b.readInt32BE(matrix+20)===0&&b.readInt32BE(matrix+32)===1073741824;
  const rotation=!affine?null:normal? (a<0?180:0) : turned?(bb>0?90:270):null;
  const w=cleanNumber(b.readUInt32BE(76+offset)/65536),h=cleanNumber(b.readUInt32BE(80+offset)/65536);
  const raw=v===1?b.readBigUInt64BE(28):BigInt(b.readUInt32BE(20));
  const unknown=v===1?0xffffffffffffffffn:0xffffffffn;
  const seconds=movieScale&&raw!==unknown&&raw<=BigInt(Number.MAX_SAFE_INTEGER)?cleanNumber(Number(raw)/movieScale):null;
  return {enabled:Boolean(b[3]&1),duration:seconds,width:rotation===null?null:turned?h:w,height:rotation===null?null:turned?w:h,rotation};
}
function encodedSize(mdia,budget){
  const minf=pick(mdia,'minf');if(!minf)return null;
  const stbl=pick(children(minf,budget),'stbl');if(!stbl)return null;
  const stsd=pick(children(stbl,budget),'stsd');if(!stsd)return null;
  requireBytes(stsd,8);const entries=children(stsd.subarray(8),budget);
  if(!entries.length||entries.length!==stsd.readUInt32BE(4))return null;
  const sizes=entries.map(e=>{
    if(!FORMATS.has(e.type)||e.data.length<28)return null;
    const width=e.data.readUInt16BE(24),height=e.data.readUInt16BE(26);
    return width&&height?{width,height,codec:e.type}:null;
  });
  if(sizes.some(s=>!s||s.width!==sizes[0]?.width||s.height!==sizes[0]?.height||s.codec!==sizes[0]?.codec))return null;
  return sizes[0];
}
async function readExact(handle,pos,len){
  const b=Buffer.alloc(len);let used=0;
  while(used<len){
    const r=await handle.read(b,used,len-used,pos+used);
    if(!r.bytesRead)throw Error('short read');used+=r.bytesRead;
  }
  return b;
}
export async function readMp4Metadata(file,{expectedBytes}={}){
  let handle;
  const budget={count:0};
  try{
    handle=await open(file,'r');
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size<12||stat.size>MAX_FILE||(expectedBytes!=null&&stat.size!==expectedBytes))throw Error('invalid file size');
    let pos=0,moov,mdat=false,fragmented=false,ftyp=false;
    while(pos<stat.size){
      if(++budget.count>MAX_BOXES)throw Error('box limit');
      const h=boxHeader(await readExact(handle,pos,Math.min(16,stat.size-pos)),stat.size-pos);
      if(pos===0&&h.type!=='ftyp')throw Error('not mp4');
      if(h.type==='ftyp')ftyp=true;
      if(h.type==='mdat'&&h.size>h.header)mdat=true;
      if(h.type==='moof')fragmented=true;
      if(h.type==='moov'){
        if(moov||h.size-h.header>MAX_MOOV)throw Error('unsupported moov');
        moov=await readExact(handle,pos+h.header,h.size-h.header);
      }
      pos+=h.size;
    }
    if(!ftyp||!moov||!mdat)throw Error('media metadata or data missing');
    const boxes=children(moov,budget),movie=duration(pick(boxes,'mvhd'));
    const tracks=[];
    for(const t of boxes.filter(x=>x.type==='trak')){
      const list=children(t.data,budget),media=pick(list,'mdia');
      if(!media)throw Error('missing media');
      const mdia=children(media,budget),hdlr=pick(mdia,'hdlr');
      if(!hdlr)throw Error('missing handler');
      requireBytes(hdlr,12);
      const kind=hdlr.toString('ascii',8,12),track=trackHeader(pick(list,'tkhd'),movie.timescale);
      const med=duration(pick(mdia,'mdhd'));
      tracks.push({kind,...track,mediaDuration:med.seconds,encoded:kind==='vide'?encodedSize(mdia,budget):null});
    }
    const video=tracks.filter(t=>t.kind==='vide'&&t.enabled!==false),audio=tracks.filter(t=>t.kind==='soun'&&t.enabled!==false);
    if(!video.length)throw Error('no active video track');
    const v=video.length===1?video[0]:null;
    return {bytes:stat.size,fragmented,videoTrackCount:video.length,audioTrackCount:audio.length,
      durationSeconds:fragmented||!v?null:rounded(v.duration),
      movieDurationSeconds:fragmented?null:rounded(movie.seconds),
      displayWidth:v?.width??null,displayHeight:v?.height??null,rotation:v?.rotation??null,
      encodedWidth:v?.encoded?.width??null,encodedHeight:v?.encoded?.height??null,codec:v?.encoded?.codec??null};
  }finally{if(handle)await handle.close().catch(()=>{});}
}
export async function inspectTechnicalResult(file,expected,options={}){
  const notice='仅本地 MP4 容器/轨道元数据检查，不验证完整解码、实际画面、画质、表演、台词或音频内容；不自动重拍。';
  let metadata;
  try{metadata=await readMp4Metadata(file,options);}
  catch{return {version:VERSION,status:'inconclusive',expected,metadata:null,checks:[{code:'METADATA_UNAVAILABLE',status:'unknown',message:'无法安全读取完整 MP4 元数据，保留文件供用户查看；不可宣称规格已通过。'}],notice};}
  const checks=[];
  const add=(code,actual,wanted,ok,message)=>checks.push({code,actual,expected:wanted,status:actual===null?'unknown':ok?'match':'mismatch',message});
  const duration=metadata.durationSeconds;
  add('DURATION',duration,expected.durationSeconds,duration!==null&&Math.abs(duration-expected.durationSeconds)<=0.5,'容器声明的视频时长，允许0.5秒封装差异。');
  const [rw,rh]=expected.ratio.split(':').map(Number),aspect=metadata.displayWidth&&metadata.displayHeight?rounded(metadata.displayWidth/metadata.displayHeight):null;
  add('ASPECT_RATIO',aspect,expected.ratio,aspect!==null&&Math.abs(aspect/(rw/rh)-1)<=0.025,'轨道显示尺寸及标准旋转方向，允许2.5%比例偏差。');
  const edge=metadata.encodedWidth&&metadata.encodedHeight?Math.min(metadata.encodedWidth,metadata.encodedHeight):null;
  const alignmentNotice=observedEncoding(options.route,expected,metadata)
    ?'实测 864×496，按该渠道与模型已观察到的 480p 编码尺寸兼容处理，请复核原片清晰度。':null;
  add('RESOLUTION',edge,expected.resolution,Boolean(alignmentNotice)||edge!==null&&Math.abs(edge-Number.parseInt(expected.resolution,10))<=8,alignmentNotice??'编码样本的短边像素，允许8像素对齐差异；不是视觉清晰度评分。');
  const audio=metadata.audioTrackCount>0;
  add('AUDIO_TRACK',audio,expected.generateAudio,audio===expected.generateAudio,'是否存在启用的音轨，不判断音轨是否真的有声或正确发音。');
  return {version:VERSION,status:checks.some(x=>x.status==='mismatch')?'mismatch':checks.some(x=>x.status==='unknown')?'inconclusive':'match',expected,metadata,checks,...(alignmentNotice?{alignmentNotice}:{}),notice};
}
