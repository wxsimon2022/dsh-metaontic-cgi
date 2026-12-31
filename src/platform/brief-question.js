import {waitForAnswer} from './question-wait.js';
const labels=Object.freeze({'16:9':'16:9 横屏','9:16':'9:16 竖屏'});
const durationLabel=n=>n+' 秒';
const idFor={ratio:'cgi_ratio',durationSeconds:'cgi_duration'};
const replies=(fields,status)=>Object.fromEntries(fields.map(k=>[k,{status}]));
function parseCustomDuration(s){
  const matched=/^(\d+)\s*(?:秒(?:钟)?|s|seconds?)?$/iu.exec(s.normalize('NFKC').trim());
  if(!matched)return null;
  const n=Number(matched[1]);return Number.isSafeInteger(n)?n:null;
}
export async function askVideoSpecs(ctx,exec,{fields,ratioOptions,durationOptions,durationSupported,startPopup}){
  if(exec?.signal?.aborted)return replies(fields,'cancelled');
  const promptFields=fields.filter(k=>(k==='ratio'?ratioOptions:durationOptions).length);
  if(!promptFields.length)return replies(fields,'unavailable');
  try{
    const questions=ctx.get?.('userQuestions')??exec?.agent?.ctx?.get?.('userQuestions');
    const approval=ctx.get?.('approval')??exec?.agent?.ctx?.get?.('approval');
    const policy=approval?.overrideOf?.(exec?.agent?.session)??approval?.config?.policy;
    if(policy==='never'||typeof questions?.ask!=='function')return replies(fields,'unavailable');
    const stop=startPopup?.();
    const result=await waitForAnswer(questions,{agent:exec.agent,signal:exec.signal,
      ...(exec.callId?{wait:{callId:exec.callId}}:{}),questions:promptFields.map(k=>k==='ratio'?{
        id:idFor[k],header:'选择画幅',question:'请选择视频比例。',multiSelect:false,options:ratioOptions.map(r=>({label:labels[r]}))
      }:{
        id:idFor[k],header:'选择时长',question:'请选择视频时长。也可输入其他支持的整秒数。',multiSelect:false,options:durationOptions.map(n=>({label:durationLabel(n)}))
      })}).finally(()=>stop?.());
    if(result?.timedOut)return replies(fields,'timed_out');
    if(exec?.signal?.aborted)return replies(fields,'cancelled');
    return Object.fromEntries(fields.map(k=>{
      if(!promptFields.includes(k))return [k,{status:'unavailable'}];
      const matches=result?.answers?.filter(a=>a.id===idFor[k])??[];
      if(matches.length!==1)return [k,{status:matches.length?'unconfirmed':'cancelled'}];
      const {selected,custom}=matches[0];let value;
      if(typeof custom==='string'&&custom.trim()){
        if(selected!==undefined&&(!Array.isArray(selected)||selected.length))return [k,{status:'unconfirmed'}];
        value=k==='ratio'?custom.trim():parseCustomDuration(custom);
        if(k==='ratio'&&!ratioOptions.includes(value))return [k,{status:'unconfirmed'}];
      }else if(Array.isArray(selected)&&selected.length===1){
        value=k==='ratio'?ratioOptions.find(r=>labels[r]===selected[0]):durationOptions.find(n=>durationLabel(n)===selected[0]);
      }
      if(value===null||value===undefined)return [k,{status:'unconfirmed'}];
      return [k,{status:k==='durationSeconds'&&!durationSupported(value)?'unsupported':'selected',[k]:value}];
    }));
  }catch{return replies(fields,'unavailable');}
}
