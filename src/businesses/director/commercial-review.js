// An editorial rubric on verified sample observations only. No points for
// unknowns and no total until the required evidence has actually been seen.
const rubric=[
  ['商品真实性',20,['appearance','identity'],'核对真实轮廓、材质及同一实物参考，先补图再修订。'],
  ['商品吸引力',20,['product_appeal'],'用能辨认材质的近景替代重复位移。'],
  ['创意独特性',15,['creative_execution'],'换品复述并重做与商品特征绑定的转折。'],
  ['卖点表达',15,['story'],'补拍能证明卖点的状态变化及收束。'],
  ['视觉冲击力',10,['cinematography'],'调整尺度反差、主光与焦点。'],
  ['镜头与节奏',10,['action','continuity'],'压缩重复跟拍和尾镜，检查相邻状态。'],
  ['特效合理性',5,['effect_relevance'],'移除无关装饰，明确特效消退后的商品结果。'],
  ['成片完整性',5,['artifacts'],'排查异常分屏、占位、变形与多余文字。']
];
export function commercialReview(reviews,missingShotIds,decision){
  const items=rubric.map(([label,weight,dimensions,fix])=>{
    const rows=reviews.filter(r=>dimensions.includes(r.dimension));
    const faulty=rows.filter(r=>r.status==='issue');
    const unsupported=decision&&dimensions.includes('creative_execution')&&rows.some(r=>
      r.status!=='issue'&&!r.observation.includes(decision.anchor));
    const points=unsupported?null:faulty.some(r=>r.severity==='major')?0:
      rows.length!==dimensions.length||rows.some(r=>r.status==='uncertain')?null:faulty.length?weight/2:weight;
    return {label,weight,points,...(faulty.length?{fix,shotIds:[...new Set(faulty.flatMap(r=>r.plannedShotIds))]}:{})};
  });
  const major=reviews.some(r=>r.status==='issue'&&r.severity==='major');
  const score=missingShotIds.length||items.some(i=>i.points===null)||reviews.some(r=>r.status==='uncertain')?
    null:items.reduce((n,i)=>n+i.points,0);
  const status=major||score!==null&&score<85?'rework':score===null?'insufficient':'manual_review';
  return {items,score,target:85,status,
    notice:'仅为当前生成段抽样编辑分，非客观测量。缺证据不出总分，重大问题单独拦截。达标仍需人工看听原片，建议不触发重拍或支付。'};
}
