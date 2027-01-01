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

// The authored turn is project-relative. The downloaded file starts at zero.
export function soundReview(plan,segment,signal,spoken){
  const {startMs,endMs}=segment;
  const prompts=[];
  if(plan.score)prompts.push('试听配乐（'+plan.style+'）：层次是否随画面变化，是否平淡或突兀？');
  if(plan.effects)prompts.push('核对拟音与实际材质、接触和空间是否相符。');
  if(spoken&&(plan.effects||plan.score))prompts.push('台词是否清楚，配乐或拟音有没有盖住人声？');
  if(plan.score&&plan.heroMs>=startMs&&plan.heroMs<endMs)prompts.push(plan.quietEnd?'尾镜是否按要求留白？':'尾镜是否呼应开场音色并自然结束？');
  if(plan.score&&!plan.quietEnd&&plan.heroMs>=startMs&&plan.heroMs<endMs&&signal?.status==='signal_measured'){
    const tail=endMs-plan.heroMs;
    const quiet=signal.intervals.find(i=>i.endMs>=endMs-startMs-100&&endMs-startMs-Math.max(i.startMs,plan.heroMs-startMs)>=Math.max(1000,tail*.75));
    if(quiet)prompts.push('尾镜大部分时间音量很低，请回听本段 '+(quiet.startMs/1000).toFixed(1)+' 秒附近，确认配乐是否过早结束。');
  }
  const turn=plan.turnMs;
  if((plan.effects||plan.score)&&turn!=null&&turn>=startMs&&turn<endMs){
    const local=turn-startMs;
    prompts.push('在本段 '+local/1000+' 秒附近听辨转折是否与画面同步。');
    if(signal?.intervals?.some(i=>i.startMs<=local&&local<i.endMs))
      prompts.push('计划转折落在低电平区间，核对是否为有意留白。');
  }
  if(signal?.status!=='signal_measured')prompts.push('未取得信号检测结果，请播放原片听辨。');
  else if(signal.intervals.some(i=>i.endMs-i.startMs>=(endMs-startMs)*.4))
    prompts.push('存在连续低电平超过或达到段长四成的区间，请试听是否意外缺声。');
  return prompts;
}
