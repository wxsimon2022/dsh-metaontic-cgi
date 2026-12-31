// The director judges meaning. These checks verify the written commitments,
// never infer novelty from a technique label or a self-reported score.
export const decisionLimits={anchor:40,payoff:90,swapLoss:100};
export const decisionHelp='每案补 anchor（特征原文中的短语）、payoff（含该短语的可见转折）、swapLoss（含特征短语，换品后哪个具体关系失效）。胜出 payoff 原样放入高潮 action。';
const generic=/^(商品|产品|主体|表面|外观|质感|纹理|细节|形状|轮廓|颜色|材质|光泽|真实|自然|product|texture|shape|surface)$/iu;
const stock=[
  /(?:水珠|水滴|露珠|露水|液滴).{0,18}(?:滑|滚|滴落|落下|弹)|(?:droplet|dew).{0,20}(?:roll|slid|fall)/iu,
  /滚(?:动|入|进|落|过|下|向|到)|滚.{0,6}(?:盘|碟)|滑入|落[入在].{0,6}(?:盘|碟)|\broll(?:s|ing)?\b/iu,
  /(?:缓慢|原地|悬浮|悬空|浮起|转台).{0,10}(?:旋转|自转|转动|转过|转一圈)/u,
  /(?:丝带|飘带|光带|光轨).{0,8}(?:绕|飘)/u,
  /(?:粒子|金砂|金沙|沙粒|金尘|光点).{0,14}(?:汇聚|聚合|环绕|盘旋|缠绕|螺旋上行|绕行)/u
];
const change=/化作|变成|转为|拼成|汇成|构成|接成|对齐|吻合|重合|展开|闭合|折叠|解锁|咬合|翻转|反转|反射出|折射出|原来是|竟是|变为|还原为|转化|凝成|transform|align|unfold|become/iu;
const key=v=>String(v??'').toLowerCase().replace(/[\s\p{P}]/gu,'');
export function hasDecision(selection){
  return selection?.candidates?.some(c=>Object.keys(decisionLimits).some(k=>c?.[k]!==undefined));
}
// Early advice only. Full candidate comparison remains part of compilation.
export function outlineAdvice({hook,development,ending},request){
  const text=[hook,development,ending].join('。');
  const brief=[request.goal,request.style,...(request.constraints??[])].join(' ');
  if(request.referenceStyleRequired||(request.visualApproach&&request.visualApproach!=='cgi_tvc')||
    change.test(text)||!stock.some(re=>re.test(text)&&!re.test(brief)))return {};
  return {creativeHint:'后续分镜让具体商品特征决定一次可见转折，说明换成同类商品会失去什么。滑落、旋转和光效只辅助，保留用户指定动作。'};
}
export function decideAds(story,request){
  const d=story.visualDesign,s=d.creativeSelection;
  const peak=story.shots.find(x=>x.id===d.climaxShotId);
  const limits=[request.goal,request.style,...(request.constraints??[])].join(' ').split(/[，。；,;！!]/u)
    .filter(t=>!/不要|禁止|避免|不想|不能|不得|without|\bno\b/iu.test(t));
  const constrained=request.referenceStyleRequired||d.motionDesign?.referenceTransfer;
  const rows=s.candidates.map(c=>{
    const {anchor='',payoff='',swapLoss='',concept=''}=c;
    const selected=c.route===s.selectedRoute;
    const problems=[];
    if(key(anchor).length<2||generic.test(anchor)||!c.feature?.statement?.includes(anchor)||!payoff.includes(anchor))
      problems.push('从事实原文取具体特征，让它出现在可见转折中');
    if(key(payoff).length<6||!swapLoss.includes(anchor)||key(swapLoss).length<7||key(swapLoss)===key(payoff)||
      /^(?:换品后?)?(?:不成立|无效|无法替换|不可替代|不再成立|没有区别|仍然成立)$/.test(key(swapLoss).replaceAll(key(anchor),'')))
      problems.push('写出转折后的画面和换品会破坏的具体关系');
    const action=selected?peak?.action:'';
    // A second, independent result must involve the actual feature. A camera
    // turn or a change to the backdrop cannot excuse a generic roll.
    const groundedChange=payoff.split(/[，,。；;]/u).some(part=>part.includes(anchor)&&change.test(part));
    const routine=!groundedChange&&[payoff,action,concept].some(text=>text&&stock.some(re=>re.test(text)&&!limits.some(t=>re.test(t))));
    if(!constrained&&routine)problems.push('滑落、旋转或装饰只能辅助，改成由特征驱动的新结果');
    if(selected&&!concept.includes(anchor))problems.push('选中候选 concept 和 campaign.concept 都须包含 anchor 原词「'+anchor+'」');
    if(selected&&action&&!action.includes(payoff))problems.push('高潮镜头 '+peak.id+' 的 action 须逐字包含 payoff「'+payoff+'」');
    return {route:c.route,selected,anchor,payoff,problems};
  });
  const winner=rows.find(r=>r.selected);
  const duplicate=['payoff','swapLoss'].some(field=>{
    const values=s.candidates.map(c=>key(c[field]));
    const stripped=values.map((v,i)=>v.replaceAll(key(s.candidates[i].anchor),''));
    return new Set(values).size<rows.length||new Set(stripped).size<rows.length;
  });
  return {rows,winner,duplicate,alternatives:rows.filter(r=>!r.selected&&!r.problems.length).map(r=>r.route)};
}
export function validateAds(story,request,add){
  const s=story.visualDesign.creativeSelection;
  if(!hasDecision(s))return;
  const {rows,winner,duplicate,alternatives}=decideAds(story,request);
  if(duplicate)add('CGI10_REPEAT','error','三案转折或换品理由重复。','分别构思不同因果、动作与结果，不能只替换特征名。');
  for(const r of rows)if(r.problems.length){
    const repair=r.selected&&alternatives.length?'优先复核 '+alternatives.join('、')+'，同步改写选案、分镜及特效。':decisionHelp;
    add('CGI10_DECISION',r.selected?'error':'warning',r.route+'：'+r.problems.join('。'),repair,r.selected?[story.visualDesign.climaxShotId]:[]);
  }
  return winner&&{version:10,anchor:winner.anchor,payoff:winner.payoff,alternatives};
}
