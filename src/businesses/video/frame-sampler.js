import {assessLayoutSamples,assessProductSamples,width,height} from './layout-probe.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {createReadStream,constants} from 'node:fs';
import {lstat,mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
const run=promisify(execFile);
const MAX_VIDEO_BYTES=512*1024*1024;
export const MAX_REVIEW_FRAMES=12;
export const SAMPLER_VERSION='sampled-visual-v1';

export async function videoFingerprint(file,expectedBytes,signal){
  const before=await lstat(file);
  if(!before.isFile()||before.size!==expectedBytes||before.size<12||before.size>MAX_VIDEO_BYTES)throw Error('成片文件或大小与原取件记录不符');
  const hash=createHash('sha256');let count=0;
  const stream=createReadStream(file,{flags:constants.O_RDONLY|(constants.O_NOFOLLOW??0),signal});
  for await(const chunk of stream){count+=chunk.length;if(count>MAX_VIDEO_BYTES)throw Error('成片文件超出审查大小限制');hash.update(chunk);}
  const after=await lstat(file);
  if(!after.isFile()||count!==expectedBytes||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||before.ino!==after.ino)throw Error('审查期间成片文件发生变化');
  return hash.digest('hex');
}

// Target the first/last visible moments and planned shot midpoints, then
// fill the largest remaining temporal gaps. Targets are not claimed as PTS.
export function sampleTargets(durationMs,shots,limit=MAX_REVIEW_FRAMES,{proofShotId,climaxShotId,threePhase=false,climaxTurnMs}={}){
  if(!Number.isSafeInteger(durationMs)||durationMs<200||durationMs>60000||!Number.isSafeInteger(limit)||limit<2||limit>MAX_REVIEW_FRAMES)throw Error('当前仅审查0.2–60秒的独立生成段');
  const last=Math.max(0,durationMs-Math.min(200,Math.floor(durationMs/4)));
  const points=new Set([0,last]);
  const mids=shots.map(s=>Math.round((s.startMs+s.endMs)/2)).filter(t=>t>0&&t<last);
  // Dense shot lists must not grow decode/model payload unbounded.
  // For an actual product CGI plan, prioritize two separated moments of
  // the planned climax rather than spending every slot on generic cut points.
  // These are sampling targets only, not verified actual event times.
  const climax=shots.find(s=>climaxShotId&&s.id===climaxShotId);
  if(climax&&limit>=5){
    const from=Math.max(0,climax.startMs),to=Math.min(last,climax.endMs);
    const plannedTurn=Number.isSafeInteger(climaxTurnMs)&&climaxTurnMs>from&&climaxTurnMs<to?climaxTurnMs:null;
    const phases=threePhase&&limit>=6?(plannedTurn===null?[from+(to-from)*.15,from+(to-from)*.5,from+(to-from)*.85]:[from+(plannedTurn-from)*.35,plannedTurn,plannedTurn+(to-plannedTurn)*.65]):
      [from+(to-from)*.25,from+(to-from)*.75];
    if(to-from>=300)for(const t of phases.map(Math.round)){
      if(t>0&&t<last&&points.size<limit)points.add(t);
    }
  }
  const proof=shots.find(s=>proofShotId&&s.id===proofShotId);
  if(proof&&points.size<limit){
    const mid=Math.round((proof.startMs+proof.endMs)/2);
    if(mid>0&&mid<last)points.add(mid);
  }
  const capacity=limit-points.size;
  if(mids.length<=capacity)for(const t of mids)points.add(t);
  else for(let i=0;i<capacity;i++)points.add(mids[Math.floor((i+0.5)*mids.length/capacity)]);
  for(const t of shots.slice(1).flatMap(s=>[s.startMs-150,s.startMs+150])){
    if(points.size>=limit)break;
    if(t>0&&t<last&&!Array.from(points).some(x=>Math.abs(x-t)<100))points.add(t);
  }
  while(points.size<limit){
    const ordered=[...points].sort((a,b)=>a-b);
    const gaps=ordered.slice(1).map((b,i)=>({a:ordered[i],b})).sort((x,y)=>(y.b-y.a)-(x.b-x.a));
    if(!gaps.length||gaps[0].b-gaps[0].a<350)break;
    points.add(Math.round((gaps[0].a+gaps[0].b)/2));
  }
  return [...points].sort((a,b)=>a-b);
}
function configuredBinary(env=process.env){
  const path=env.METAONTIC_CGI_FFMPEG_PATH;
  if(path&&!isAbsolute(path))throw Error('METAONTIC_CGI_FFMPEG_PATH 必须是宿主配置的绝对可执行文件路径');
  return path||'ffmpeg';
}
export async function extractVideoFrames(file,targets,{signal,env=process.env}={}){
  if(!Array.isArray(targets)||!targets.length||targets.length>MAX_REVIEW_FRAMES||
    targets.some((v,i)=>!Number.isSafeInteger(v)||v<0||v>=60000||(i>0&&v<=targets[i-1])))throw Error('审查采样时点不合法');
  if(signal?.aborted)throw Error('成片审查已取消');
  const binary=configuredBinary(env);
  const temporary=await mkdtemp(join(tmpdir(),'metaontic-cgi-frames-'));
  try{
    // Sequential decode preserves decoded PTS. Selecting first frame after
    // each target is different from claiming an exact requested seek time.
    const seconds=targets.map(t=>(t/1000).toFixed(3));
    const crossings=seconds.slice(1).map(t=>'lt(prev_selected_t,'+t+')*gte(t,'+t+')').join('+')||'0';
    const select='if(isnan(prev_selected_t),gte(t,'+seconds[0]+'),'+crossings+')';
    const filter="setpts=PTS-STARTPTS,select='"+select+"',scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,showinfo";
    let stderr;
    try{
      ({stderr}=await run(binary,['-nostdin','-hide_banner','-loglevel','info','-xerror',
        '-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0','-threads','2','-t','60','-i',file,
        '-map','0:V:0','-an','-sn','-dn','-filter_threads','1','-vf',filter,
        '-fps_mode','passthrough','-frames:v',String(targets.length),'-c:v','mjpeg','-q:v','3','-threads','1','-start_number','1',join(temporary,'frame-%03d.jpg')],
        {signal,timeout:60000,maxBuffer:1024*1024,windowsHide:true,encoding:'utf8'}));
    }catch(error){
      if(signal?.aborted)throw Error('成片审查已取消');
      if(error?.code==='ENOENT')throw Error('宿主未安装 FFmpeg 或 DSH 进程找不到 ffmpeg；可配置 METAONTIC_CGI_FFMPEG_PATH，不自动安装');
      throw Error('无法可靠解码成片抽样画面（解码失败或超时），保留原视频');
    }
    const timestamps=[...stderr.matchAll(/\bn:\s*(\d+)\s+pts:\s*-?\d+\s+pts_time:\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi)];
    const frames=[];
    for(const match of timestamps){
      const index=Number(match[1]),timeMs=Math.round(Number(match[2])*1000);
      if(index!==frames.length||!Number.isSafeInteger(timeMs)||timeMs<0||timeMs>=60000||
        (frames.length&&timeMs<=frames.at(-1).timeMs)||frames.length>=targets.length)throw Error('无法可靠确定抽样帧时间戳');
      const path=join(temporary,'frame-'+String(index+1).padStart(3,'0')+'.jpg');
      const info=await stat(path);
      if(!info.isFile()||info.size<4||info.size>2*1024*1024)throw Error('抽样图片大小不合法');
      const data=await readFile(path);
      if(data[0]!==255||data[1]!==216||data[2]!==255||data.at(-2)!==255||data.at(-1)!==217)throw Error('抽样图片编码不合法');
      frames.push({timeMs,data});
    }
    if(frames.length<2)throw Error('有效抽样不足，不能可靠进行多帧审查');
    return frames;
  }finally{await rm(temporary,{recursive:true,force:true});}
}

// A low-resolution scene-change hint pass. Scores are only sampling hints,
// never exact cut labels or semantic motion evidence. Fall back to even sampling.
export async function referenceSceneHints(file,{signal,env=process.env}={}){
  try{
    const {stderr}=await run(configuredBinary(env),['-nostdin','-hide_banner','-loglevel','info','-xerror',
      '-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0','-threads','2','-t','60','-i',file,
      '-map','0:V:0','-an','-sn','-dn','-filter_threads','1','-vf',"setpts=PTS-STARTPTS,scale=320:-2,select='gt(scene,0.28)',showinfo",
      '-frames:v','32','-f','null','-'],{signal,timeout:12000,maxBuffer:512*1024,windowsHide:true,encoding:'utf8'});
    return [...stderr.matchAll(/\bpts_time:\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi)].map(m=>Math.round(Number(m[1])*1000)).filter(t=>Number.isSafeInteger(t)&&t>0&&t<60000);
  }catch{return [];}
}
export function referenceSampleTargets(durationMs,limit,hints=[]){
  if(!hints.length||limit<4)return sampleTargets(durationMs,[],limit);
  const base=sampleTargets(durationMs,[],limit),last=base.at(-1);
  const candidates=[...new Set(hints.filter(t=>Number.isSafeInteger(t)&&t>=300&&t<=last-300))].sort((a,b)=>a-b);
  const count=Math.min(candidates.length,Math.max(1,Math.floor((limit-2)/3)));
  const points=new Set([0,last]);
  for(let i=0;i<count;i++){
    const t=candidates[Math.floor((i+.5)*candidates.length/count)];
    points.add(t-150);points.add(t+150);
  }
  while(points.size<limit){
    const ordered=[...points].sort((a,b)=>a-b);
    const gap=ordered.slice(1).map((b,i)=>[ordered[i],b]).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
    if(!gap||gap[1]-gap[0]<350)break;
    points.add(Math.round((gap[0]+gap[1])/2));
  }
  return [...points].sort((a,b)=>a-b);
}

// Low-resolution motion candidates supplement hard scene-change hints.
// Scores are non-semantic and cannot prove a cut or a particular movement.
export async function referenceMotionHints(file,{signal,env=process.env}={}){
  try{
    const {stderr}=await run(configuredBinary(env),['-nostdin','-hide_banner','-loglevel','info','-xerror',
      '-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0','-threads','2','-t','60','-i',file,
      '-map','0:V:0','-an','-sn','-dn','-filter_threads','1','-vf',"setpts=PTS-STARTPTS,fps=8,scale=160:-2,select='gt(scene,0.10)',showinfo",
      '-frames:v','64','-f','null','-'],{signal,timeout:12000,maxBuffer:512*1024,windowsHide:true,encoding:'utf8'});
    return [...stderr.matchAll(/\bpts_time:\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi)].map(m=>Math.round(Number(m[1])*1000)).filter(t=>Number.isSafeInteger(t)&&t>0&&t<60000);
  }catch{return [];}
}
export function referenceEventTargets(durationMs,limit,scene=[],motion=[]){
  const base=sampleTargets(durationMs,[],limit),last=base.at(-1);
  if(limit<5)return base;
  // Prioritize hard change candidates and the largest temporal distance from
  // already selected candidates, not the first N changes in a long clip.
  const window= Math.max(80,Math.min(220,Math.round(durationMs/45)));
  const valid=v=>Number.isSafeInteger(v)&&v>=window&&v<=last-window;
  const hard=[...new Set(scene.filter(valid))],soft=[...new Set(motion.filter(valid))].filter(t=>!hard.some(h=>Math.abs(t-h)<window*2));
  const points=new Set([0,last]),clusters=[];
  const count=Math.min(Math.floor((limit-2)/3),hard.length+soft.length);
  for(let i=0;i<count;i++){
    const available=[...hard.map(t=>({t,priority:1})),...soft.map(t=>({t,priority:0}))].filter(x=>clusters.every(c=>Math.abs(x.t-c)>=window*3));
    if(!available.length)break;
    available.sort((a,b)=>b.priority-a.priority||Math.min(...[0,last,...clusters].map(t=>Math.abs(b.t-t)))-Math.min(...[0,last,...clusters].map(t=>Math.abs(a.t-t))));
    const t=available[0].t;clusters.push(t);points.add(t-window);points.add(t);points.add(t+window);
  }
  while(points.size<limit){
    const ordered=[...points].sort((a,b)=>a-b),gaps=ordered.slice(1).map((b,i)=>[ordered[i],b]).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
    if(!gaps.length||gaps[0][1]-gaps[0][0]<100)break;
    points.add(Math.round((gaps[0][0]+gaps[0][1])/2));
  }
  return [...points].sort((a,b)=>a-b);
}
export function sampledTemporalFingerprint(frames,durationMs){
  const times=frames.map(f=>f.timeMs).sort((a,b)=>a-b),gaps=times.slice(1).map((t,i)=>t-times[i]);
  return {sampleCount:times.length,sampledSpanMs:times.length?times.at(-1)-times[0]:0,
    maxUnobservedGapMs:Math.max(0,times[0]??durationMs,durationMs-(times.at(-1)??0),...gaps),
    relativePositions:times.map(t=>Math.round(t/durationMs*1000)/1000),
    nearbySamplePairs:gaps.filter(g=>g<=500).length,
    notice:'真实解码样本时间覆盖与近邻帧数；不是剪切点、运动速度、准确节拍或完整观察。'};
}

// Bounded local probe independent of the host vision route. No image bytes
// leave the process or enter the project. Decoder failure is not a pass.
export async function probeCommercialLayout(file,plan,options){
  return (await probeDelivery(file,plan,options)).layout;
}
export async function probeDelivery(file,plan,{signal,env=process.env,product=false}={}){
  const layout=plan?.version===9&&!plan.direction?.userLayout;
  if(!layout&&!product)return {};
  try{
    const {stdout}=await run(configuredBinary(env),['-nostdin','-hide_banner','-loglevel','error','-xerror',
      '-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0','-threads','2','-t','60','-i',file,
      '-map','0:V:0','-an','-sn','-dn','-filter_threads','1','-vf','fps=2,scale='+width+':'+height+':flags=area,format=gray',
      '-frames:v','120','-threads','1','-f','rawvideo','pipe:1'],
      {signal,timeout:12000,maxBuffer:width*height*120+4096,windowsHide:true,encoding:'buffer'});
    return {...(layout?{layout:assessLayoutSamples(stdout)}:{}),...(product?{productSamples:assessProductSamples(stdout)}:{})};
  }catch{return {...(layout?{layout:{status:'unavailable'}}:{}),...(product?{productSamples:{status:'unavailable'}}:{})};}
}
