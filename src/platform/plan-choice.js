import {resolveImageConfig} from '../providers/seedream/config.js';
import {recommendBrief} from '../businesses/director/brief.js';
import {currentTurn} from './director-intent.js';
import {sessionOwner} from '../businesses/video/store.js';

export function availablePreview(preview,resolved,imageConfigSource){
  if(!preview)return;
  let enabled=false;
  try{enabled=resolved?.configured&&(imageConfigSource?.()??resolveImageConfig(resolved)).configured===true;}catch{}
  return enabled?preview:{...preview,options:preview.options.filter(o=>o.id==='quick'),
    suggestedMode:'quick',reason:'图片或视频渠道未配置完整，暂不提供付费主视觉选项。'};
}

// Only negative state is shared between calls. Never cache an approval.
export function createConfirmationGuard(ask){
  const stopped=new Map(),active=new Set();
  async function guarded(exec,question){
    const owner=sessionOwner(exec),turn=await currentTurn(exec);
    if(active.has(owner)||turn!==null&&stopped.get(owner)===turn)return {approved:false,paused:true};
    active.add(owner);
    try{
      const result=await ask(exec,question);
      if(turn!==null&&!result.approved&&!result.choice){
        if(stopped.size>=64)stopped.delete(stopped.keys().next().value);
        stopped.set(owner,turn);
      }
      return result;
    }finally{active.delete(owner);}
  }
  guarded.paused=async exec=>{
    const owner=sessionOwner(exec),turn=await currentTurn(exec);
    return active.has(owner)||turn!==null&&stopped.get(owner)===turn;
  };
  return guarded;
}

export async function choosePlan(ask,exec,spec,config,imageConfigSource){
  const preview=availablePreview(recommendBrief(spec.creative.request,config.route).visualPreview,config,imageConfigSource);
  const options=preview?.options??[{id:'quick',label:'进入视频审核'}];
  const choices=options.map(o=>({id:o.id,label:'确认方案 · '+o.label,...(o.id===preview?.suggestedMode?{description:'推荐模式'}:{})}));
  const result=await ask(exec,{id:'cgi_plan_mode',header:'确认方案与制作模式',choices,
    question:spec.title+'｜'+spec.plan.totalDurationMs/1000+' 秒 · '+spec.ratio+' · '+spec.resolution+
      '。确认后保存当前分镜。此处不生成、不扣费，图片和视频费用另行确认。',rejectLabel:'暂不确认，保留草稿'});
  if(!result.choice||exec?.signal?.aborted)return {status:'paused',pendingConfirmation:'plan',stopRetry:true,
    ...(result.feedback?{feedback:result.feedback}:{}),
    reason:(result.timedOut?'确认超时。':'未确认方案与模式。')+'保留当前草稿，本轮停止，不再弹窗或进入审核。'};
  return {productionMode:result.choice};
}
