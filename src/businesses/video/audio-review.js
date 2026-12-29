import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {isAbsolute} from 'node:path';
const run=promisify(execFile);
// Silence analysis is a signal-level diagnostic only; cannot identify words,
// pronunciations, speech, music, synchronization or perceived quality.
export function parseSilence(stderr,durationMs){
  const events=[...String(stderr).matchAll(/silence_(start|end):\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi)];
  let start=null;const intervals=[];
  const bound=n=>Math.min(durationMs,Math.max(0,Math.round(n*1000)));
  for(const [,kind,raw] of events){
    const time=bound(Number(raw));if(!Number.isFinite(time))continue;
    if(kind==='start'){if(start===null)start=time;}
    else if(start!==null){if(time>start)intervals.push({startMs:start,endMs:time});start=null;}
  }
  if(start!==null&&durationMs>start)intervals.push({startMs:start,endMs:durationMs});
  return intervals.slice(0,120);
}
export async function inspectAudioSignal(file,{durationMs,signal,env=process.env}={}){
  const unavailable={status:'unavailable',notice:'无法核实本地音频信号；须用户实际听审，不宣称发音正确。'};
  if(!Number.isSafeInteger(durationMs)||durationMs<=0||durationMs>60000||signal?.aborted)return unavailable;
  const path=env.METAONTIC_CGI_FFMPEG_PATH;
  if(path&&!isAbsolute(path))return unavailable;
  try{
    const {stderr}=await run(path||'ffmpeg',['-nostdin','-hide_banner','-loglevel','info','-xerror','-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0',
      '-threads','2','-t',String(durationMs/1000),'-i',file,'-map','0:a:0','-vn','-sn','-dn','-af','silencedetect=noise=-45dB:d=0.5','-f','null','-'],
      {signal,timeout:15000,maxBuffer:512*1024,windowsHide:true,encoding:'utf8'});
    const intervals=parseSilence(stderr,durationMs);
    return {status:'signal_measured',thresholdDb:-45,minimumSilenceMs:500,intervals,
      notice:'仅检查第一条音轨低电平区间，不区分语音/音乐、不判断拼音或声画同步；有声不等于旁白正确。'};
  }catch{return unavailable;}
}
export function listeningChecklist(script,signal){
  return script.map(s=>{
    const duration=s.endMs-s.startMs;
    const quietMs=(signal?.intervals??[]).reduce((total,r)=>total+Math.max(0,Math.min(s.endMs,r.endMs)-Math.max(s.startMs,r.startMs)),0);
    return {shotId:s.shotId,startMs:s.startMs,endMs:s.endMs,spoken:s.spoken,pronunciations:s.pronunciations,
      signalHint:signal?.status!=='signal_measured'?'not_measured':duration>0&&quietMs/duration>=.85?'mostly_low_signal':'not_proof_of_speech',
      check:'实际播放，核对原文、商品名/地名、语速、吞字与声画配合'};
  });
}
