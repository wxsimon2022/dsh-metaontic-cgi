import {open,lstat,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve} from 'node:path';
import {Readable} from 'node:stream';
import {VIDEO_MAX_BYTES,VIDEO_PLAYBACK_PATH,deliveryMetadata,validVideoCoordinates} from '../shared/video-delivery.js';

function failure(status,headers={}){
  return new Response(null,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
}
export function videoByteRange(value,size){
  if(value===null)return {start:0,end:size-1,partial:false};
  const match=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!match||!match[1]&&!match[2])return null;
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
  const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start||
    match[1]&&match[2]&&!Number.isSafeInteger(Number(match[2]))||!match[1]&&!Number.isSafeInteger(Number(match[2])))return null;
  return {start,end,partial:true};
}

// The route is registered through DSH's authenticated connection.fetch.
// No arbitrary file path accepted: only an exact current project/owner/segment
// and the pre-existing, successfully downloaded MP4 at its fixed store path.
export async function serveVideoPlayback(request,store){
  if(!['GET','HEAD'].includes(request.method))return failure(405,{Allow:'GET, HEAD'});
  let handle;
  try{
    const params=new URL(request.url).searchParams;
    const ids={projectId:params.get('projectId'),segmentId:params.get('segmentId'),owner:params.get('owner')};
    if(!validVideoCoordinates(ids)||Object.keys(ids).some(key=>params.getAll(key).length!==1))return failure(404);
    const project=await store.read(ids.projectId,ids.owner);
    const job=project?.jobs&&Object.hasOwn(project.jobs,ids.segmentId)?project.jobs[ids.segmentId]:null;
    const file=store.outputPath(ids.projectId,ids.segmentId);
    if(!job||job.state!=='succeeded'||!job.videoUrl||job.localPath!==file||
      !Number.isSafeInteger(job.bytes)||job.bytes<12||job.bytes>VIDEO_MAX_BYTES)return failure(404);
    // Refuse symlinks, including redirected output directories, and verify
    // the opened file's size and MP4 header instead of trusting the URL.
    if(!(await lstat(file)).isFile()||await realpath(file)!==resolve(await realpath(store.root),'outputs',ids.projectId,ids.segmentId+'.mp4'))return failure(404);
    request.signal.throwIfAborted();
    handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    const stat=await handle.stat(),head=Buffer.alloc(12);
    if(!stat.isFile()||stat.size!==job.bytes||(await handle.read(head,0,12,0)).bytesRead!==12||head.toString('ascii',4,8)!=='ftyp')return failure(404);
    const range=videoByteRange(request.headers.get('range'),stat.size);
    if(!range)return failure(416,{'Content-Range':'bytes */'+stat.size,'Accept-Ranges':'bytes'});
    const headers={'Content-Type':'video/mp4','Content-Length':String(range.end-range.start+1),'Accept-Ranges':'bytes',
      'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
      'Content-Disposition':(params.get('download')==='1'?'attachment':'inline')+'; filename="'+ids.segmentId+'.mp4"'};
    if(range.partial)headers['Content-Range']=`bytes ${range.start}-${range.end}/${stat.size}`;
    const status=range.partial?206:200;
    if(request.method==='HEAD')return new Response(null,{status,headers});
    const stream=handle.createReadStream({start:range.start,end:range.end,autoClose:true,signal:request.signal});
    handle=null; // the stream now owns the open descriptor
    return new Response(Readable.toWeb(stream),{status,headers});
  }catch{return failure(404);}
  finally{if(handle)await handle.close().catch(()=>{});}
}
export function registerVideoPlayback(ctx,store){
  // Older hosts without this seam retain the built-in /api/file fallback.
  return ctx.inject(['connection'],scope=>{
    if(typeof scope.connection?.fetch?.register!=='function')return;
    return scope.connection.fetch.register({path:VIDEO_PLAYBACK_PATH,methods:['GET','HEAD'],requestBody:'buffered',
      fetch:request=>serveVideoPlayback(request,store)});
  });
}

export const videoDeliveryOutput={schema:{type:'object'},render(_args,value){
  if(!value?.delivery)return [{type:'text',text:JSON.stringify(value)}];
  // The ownership fingerprint is private presentation metadata, never sent
  // to the conversation model. It is not a provider secret.
  const {owner:_owner,...delivery}=value.delivery;
  return [{type:'text',text:JSON.stringify({...value,delivery})}];
},presentationMeta(args,value){
  const delivery=deliveryMetadata(value?.delivery);
  if(!delivery||value.deliveryError||args?.projectId!==delivery.projectId||args?.segmentId!==delivery.segmentId)return {};
  return {metaonticCgiVideo:delivery};
}};
