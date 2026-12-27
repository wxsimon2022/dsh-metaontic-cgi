import {waitForAnswer} from './question-wait.js';
// The aspect-ratio question is a real user preference, not a fee approval.
// Missing, cancelled and malformed host answers never select a default.
const labels=Object.freeze({'16:9':'16:9 横屏','9:16':'9:16 竖屏'});
export async function askVideoRatio(ctx,exec,ratios){
  if(exec?.signal?.aborted)return {status:'cancelled'};
  if(!ratios.length)return {status:'unavailable'};
  try{
    const questions=ctx.get?.('userQuestions')??exec?.agent?.ctx?.get?.('userQuestions');
    const approval=ctx.get?.('approval')??exec?.agent?.ctx?.get?.('approval');
    const policy=approval?.overrideOf?.(exec?.agent?.session)??approval?.config?.policy;
    if(policy==='never'||typeof questions?.ask!=='function')return {status:'unavailable'};
    const options=ratios.map(r=>({label:labels[r]}));
    const result=await waitForAnswer(questions,{agent:exec.agent,signal:exec.signal,
      ...(exec.callId?{wait:{callId:exec.callId}}:{}),questions:[{
        id:'film_ratio',header:'选择画幅',question:'请选择视频比例。',
        multiSelect:false,options
      }]});
    if(result?.timedOut)return {status:'timed_out',notice:'画幅选择超时，请用文字确认横屏或竖屏。'};
    const answer=result?.answers?.find(a=>a.id==='film_ratio');
    if(exec?.signal?.aborted||!answer)return {status:'cancelled'};
    const selected=answer.selected;
    const custom=typeof answer.custom==='string'?answer.custom.trim():'';
    if(custom){
      if((selected===undefined||Array.isArray(selected)&&selected.length===0)&&ratios.includes(custom))return {status:'selected',ratio:custom};
      return {status:'unconfirmed'};
    }
    if(Array.isArray(selected)&&selected.length===1){
      const ratio=ratios.find(r=>labels[r]===selected[0]);
      if(ratio)return {status:'selected',ratio};
    }
    return {status:'unconfirmed'};
  }catch{return {status:'unavailable'};}
}
