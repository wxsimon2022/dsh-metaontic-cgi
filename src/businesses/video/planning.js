export const VIDEO_SECONDS=15;
export const durationNotice='当前仅支持单段 15 秒视频。请使用支持该时长的渠道，按 15 秒重新规划。';
export function assertVideoDuration(seconds,route,segments=1){
  if(seconds!==VIDEO_SECONDS||segments!==1||route?.minSeconds>VIDEO_SECONDS||route?.maxSeconds<VIDEO_SECONDS)
    throw Error(durationNotice);
}

// Minimum request count first; prefer user/storyboard cut points; remaining ties favor earlier long segments.
export function planDurations(totalSeconds,{minSeconds=4,maxSeconds,preferredCutsSeconds=[]}={}){
  if(!Number.isInteger(totalSeconds)||totalSeconds<minSeconds||totalSeconds>300)throw Error('目标时长需为4–300整秒');
  if(!Number.isInteger(minSeconds)||!Number.isInteger(maxSeconds)||minSeconds<=0||maxSeconds<minSeconds)throw Error('渠道时长范围无效');
  if(!Array.isArray(preferredCutsSeconds)||preferredCutsSeconds.some(n=>!Number.isInteger(n)||n<=0||n>=totalSeconds))throw Error('建议切点必须是目标片长内的整秒');
  const cuts=new Set(preferredCutsSeconds),best=Array(totalSeconds+1).fill(null);
  best[0]={count:0,match:0,lengths:[]};
  const better=(a,b)=>{
    if(!b)return true;
    if(a.count!==b.count)return a.count<b.count;
    if(a.match!==b.match)return a.match>b.match;
    for(let i=0;i<a.lengths.length;i++)if(a.lengths[i]!==b.lengths[i])return a.lengths[i]>b.lengths[i];
    return false;
  };
  for(let end=minSeconds;end<=totalSeconds;end++){
    for(let duration=maxSeconds;duration>=minSeconds;duration--){
      const prior=end-duration;
      if(prior<0||!best[prior])continue;
      const candidate={count:best[prior].count+1,match:best[prior].match+(end<totalSeconds&&cuts.has(end)?1:0),lengths:[...best[prior].lengths,duration]};
      if(better(candidate,best[end]))best[end]=candidate;
    }
  }
  if(!best[totalSeconds])throw Error('当前渠道最短/最长时长限制无法精确覆盖目标；需调整时长或人工裁剪方案');
  let cursor=0;
  const windows=best[totalSeconds].lengths.map((duration,index)=>{
    const start=cursor;cursor+=duration;
    return {segmentId:'seg'+(index+1),startMs:start*1000,endMs:cursor*1000,durationSeconds:duration};
  });
  return {totalSeconds,requestCount:windows.length,windows,notice:'生成段不等于叙事镜头；每段需独立提示词。当前多段独立生成，不自动续拍或合成。'};
}
