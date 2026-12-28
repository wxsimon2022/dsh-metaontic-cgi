// Replayable tool-owned delivery metadata. No provider URLs, bearer tokens or
// arbitrary browser paths. The host re-verifies the project when serving bytes.
export const VIDEO_PLAYBACK_PATH='/plugins/dsh-metaontic-cgi/video';
export const VIDEO_RESULT_KIND='metaontic-cgi-video-result';
export const VIDEO_MAX_BYTES=512*1024*1024;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const segment=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
export const validVideoCoordinates=({projectId,segmentId,owner}={})=>hex(projectId)&&segment(segmentId)&&hex(owner);
export function validLocalVideoPath(path,projectId,segmentId){
  return typeof path==='string'&&path.length<=4096&&!/[\u0000-\u001f\u007f]/.test(path)&&
    /^(?:\/(?!\/)|[A-Za-z]:[\\/])/.test(path)&&!path.split(/[\\/]/).some(p=>p==='..'||p==='.')&&
    path.replace(/\\/g,'/').endsWith('/outputs/'+projectId+'/'+segmentId+'.mp4');
}
export function deliveryMetadata(value){
  if(!value||value.version!==1||!validVideoCoordinates(value)||
    !validLocalVideoPath(value.localPath,value.projectId,value.segmentId)||
    !Number.isSafeInteger(value.bytes)||value.bytes<12||value.bytes>VIDEO_MAX_BYTES||
    !Number.isSafeInteger(value.durationMs)||value.durationMs<=0||
    !Number.isSafeInteger(value.segmentCount)||value.segmentCount<1||
    !Number.isSafeInteger(value.segmentIndex)||value.segmentIndex<1||value.segmentIndex>value.segmentCount||
    !['16:9','9:16'].includes(value.ratio)||!['480p','720p'].includes(value.resolution))return null;
  return {version:1,projectId:value.projectId,segmentId:value.segmentId,owner:value.owner,
    localPath:value.localPath,bytes:value.bytes,durationMs:value.durationMs,segmentCount:value.segmentCount,segmentIndex:value.segmentIndex,
    ratio:value.ratio,resolution:value.resolution,
    ...(typeof value.subject==='string'&&value.subject.trim()?{subject:value.subject.slice(0,120)}:{}),
    ...(Number.isSafeInteger(value.actualDurationMs)&&value.actualDurationMs>0?{actualDurationMs:value.actualDurationMs}:{}),
    ...(['match','mismatch','inconclusive'].includes(value.technicalStatus)?{technicalStatus:value.technicalStatus}:{}),
    title:typeof value.title==='string'?value.title.slice(0,120):'视频'};
}
function baseUrl(base){
  try{const url=new URL(base);return ['https:','http:'].includes(url.protocol)||url.protocol==='dsh-app:'&&url.host==='app'?url:null;}catch{return null;}
}
export function playbackUrl(base,value,{download=false,native=false}={}){
  const d=deliveryMetadata(value),url=baseUrl(base);
  if(!d||!url)return null;
  // Keep the host mount prefix (including Desktop's dsh-app://app/).
  if(native)return new URL('api/file?path='+encodeURIComponent(d.localPath),url).href;
  const path=new URL(VIDEO_PLAYBACK_PATH.slice(1),url);
  path.search=new URLSearchParams({projectId:d.projectId,segmentId:d.segmentId,owner:d.owner,...(download?{download:'1'}:{})}).toString();
  return path.href;
}
