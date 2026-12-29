import {mkdir,open,rename,rm,stat} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {openPublicMedia} from './public-download.js';
import {validateHttps} from './spec.js';
const MAX_BYTES=512*1024*1024;
export async function downloadVideo(url,dest,{fetcher,signal,maxBytes=MAX_BYTES}={}){
  validateHttps(url);
  const timeout=AbortSignal.timeout(180000);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  // Signed result URL comes only from the saved provider query. No Authorization, no redirects.
  const response=fetcher?await fetcher(url,{method:'GET',signal:combined,redirect:'error'}):await openPublicMedia(url,{signal:combined});
  if(!response.ok||!response.body)throw Error('视频取件失败；请刷新原任务结果链接后重试，不重新生成');
  const type=response.headers.get('content-type')||'';
  if(type&&!/^video\/mp4(?:;|$)|^application\/octet-stream(?:;|$)/i.test(type)){response.body.destroy?.();await response.body.cancel?.().catch(()=>{});throw Error('返回内容不是受支持的 MP4 视频');}
  const length=Number(response.headers.get('content-length')||0);
  if(length>maxBytes){response.body.destroy?.();await response.body.cancel?.().catch(()=>{});throw Error('视频超过本地下载大小限制');}
  await mkdir(dirname(dest),{recursive:true,mode:0o700});
  const temp=dest+'.'+randomUUID()+'.part';
  let handle,bytes=0,head=Buffer.alloc(0);
  try{
    handle=await open(temp,'wx',0o600);
    for await(const chunk of response.body){
      if(combined.aborted)throw Error('下载已中止');
      const buffer=Buffer.from(chunk);bytes+=buffer.length;
      if(bytes>maxBytes)throw Error('视频超过本地下载大小限制');
      if(head.length<12)head=Buffer.concat([head,buffer.subarray(0,12-head.length)]);
      let offset=0;
      while(offset<buffer.length){const result=await handle.write(buffer,offset,buffer.length-offset);if(result.bytesWritten<=0)throw Error('视频文件写入失败');offset+=result.bytesWritten;}
    }
    // ISO BMFF / MP4 type; this does not prove decoding success.
    if(bytes<12||head.toString('ascii',4,8)!=='ftyp')throw Error('下载结果未通过 MP4 文件头检查');
    if(length>0&&length!==bytes)throw Error('下载长度与响应不符');
    await handle.sync();await handle.close();handle=null;await rename(temp,dest);
    const size=(await stat(dest)).size;if(size!==bytes)throw Error('视频文件写入校验失败');
    return {localPath:dest,bytes};
  }finally{response.body.destroy?.();if(handle)await handle.close().catch(()=>{});await rm(temp,{force:true}).catch(()=>{});}
}
