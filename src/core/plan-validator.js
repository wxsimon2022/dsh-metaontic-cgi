import {getPlanningProfile} from '../adapters/seedance.js';
import {MODELS} from './manifest.js';
const integer = n => Number.isSafeInteger(n);
const nonempty = s => typeof s==='string' && s.trim().length>0;
export function validatePlan(plan={}) {
  const errors=[], warnings=[];
  if(!plan || typeof plan!=='object' || Array.isArray(plan)) return {valid:false,errors:['方案必须为对象'],warnings};
  const {totalDurationMs,modelFamily='unknown',shots,segments,references=[]}=plan;
  if(!integer(totalDurationMs)||totalDurationMs<=0) errors.push('totalDurationMs 必须为正整数毫秒');
  if(!MODELS.includes(modelFamily)) errors.push('未知 modelFamily');
  const profile=getPlanningProfile(modelFamily);
  if(!profile) warnings.push('未确定模型系列，不能校验生成段时长范围');
  else warnings.push('仅按官方系列参考范围校验，实际渠道能力仍需核对');
  const refIds=new Set();
  if(!Array.isArray(references)) errors.push('references 必须为数组');
  else for(const r of references){
    if(!r||!nonempty(r.id)||!['image','video','audio'].includes(r.kind)||!nonempty(r.role)){errors.push('素材需提供唯一 id、有效 kind 与 role');continue;}
    if(refIds.has(r.id)) errors.push('重复素材 ID：'+r.id);
    refIds.add(r.id);
  }
  function timeline(items, label) {
    if(!Array.isArray(items)||items.length===0){errors.push(label+' 不得为空');return;}
    let end=0; const ids=new Set();
    for(const [i,item] of items.entries()){
      if(!item||typeof item!=='object'){errors.push(label+' #'+(i+1)+' 无效');continue;}
      const name=label+' '+(item.id??('#'+(i+1)));
      if(!nonempty(item.id)||ids.has(item.id)) errors.push(name+' ID缺失或重复');
      ids.add(item.id);
      if(!integer(item.startMs)||!integer(item.endMs)||item.startMs<0||item.endMs<=item.startMs){errors.push(name+' 时间无效');continue;}
      if(item.startMs!==end) errors.push(name+' 时间轴存在空隙、重叠或乱序');
      end=item.endMs;
      if(label==='镜头' && !nonempty(item.purpose)) errors.push(name+' 缺少叙事目的');
      if(label==='生成段'){
        if(!nonempty(item.prompt)) errors.push(name+' 缺少提示词');
        const duration=item.endMs-item.startMs;
        if(profile && (duration%1000!==0 || duration/1000<profile.minSeconds || duration/1000>profile.maxSeconds)) errors.push(name+' 超出系列参考时长或不是整数秒');
        if(!Array.isArray(item.referenceIds)) errors.push(name+' referenceIds 必须为数组（无参考传空数组）');
        else {
          const uniqueRefs=new Set();
          for(const id of item.referenceIds){
            if(!refIds.has(id)) errors.push(name+' 引用了未登记素材：'+id);
            if(uniqueRefs.has(id)) errors.push(name+' 重复引用素材：'+id);
            uniqueRefs.add(id);
          }
        }
      }
    }
    if(end!==totalDurationMs) errors.push(label+' 总时长与目标不一致');
  }
  timeline(shots,'镜头');
  timeline(segments,'生成段');
  // 允许生成段边界落在连续镜头内，但需显式规划接续，作为提示而非误拒。
  if(Array.isArray(shots)&&Array.isArray(segments)) {
    const shotEnds=new Set(shots.filter(Boolean).map(x=>x.endMs));
    for(const s of segments.slice(0,-1)) if(s && !shotEnds.has(s.endMs)) warnings.push('生成段 '+s.id+' 在连续镜头内结束，需要设计接续状态');
  }
  return {valid:errors.length===0,errors,warnings};
}
