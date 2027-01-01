// The director judges meaning. These checks verify the written commitments,
// never infer novelty from a technique label or a self-reported score.
export const decisionLimits={anchor:40,payoff:90,swapLoss:100};
export const decisionHelp='每案补 anchor（特征原文中的具体短语，优先 2–8 字）、payoff（含该短语的可见转折）、swapLoss（含特征短语，换品后哪个具体关系失效）。胜出 payoff 原样放入高潮 action。';
const generic=/^(商品|产品|主体|表面|外观|质感|纹理|细节|形状|轮廓|颜色|材质|光泽|真实|自然|product|texture|shape|surface)$/iu;
const stock=[
  /(?:水珠|水滴|露珠|露水|液滴).{0,18}(?:滑|滚|滴落|落下|弹)|(?:droplet|dew).{0,20}(?:roll|slid|fall)/iu,
  /滚(?:动|入|进|落|过|下|向|到)|滚.{0,6}(?:盘|碟)|滑入|落[入在].{0,6}(?:盘|碟)|\broll(?:s|ing)?\b/iu,
  /(?:缓慢|原地|悬浮|悬空|浮起|转台).{0,10}(?:旋转|自转|转动|转过|转一圈)/u,
  /(?:丝带|飘带|光带|光轨).{0,8}(?:绕|飘)/u,
  /(?:粒子|金砂|金沙|沙粒|金尘|光点).{0,14}(?:汇聚|聚合|环绕|盘旋|缠绕|螺旋上行|绕行)/u
];
const change=/化作|变成|转为|拼成|汇成|构成|接成|对齐|吻合|重合|展开|闭合|折叠|解锁|咬合|翻转|反转|反射出|折射出|原来是|竟是|变为|还原为|转化|凝成|transform|align|unfold|become/iu;
// Keep provenance literal. Recognise a short reference only inside the
// payoff, never to invent a product feature, claim or new evidence.
const featureNames=[
  /(?:纵向条纹|纵纹|竖纹|竖向条纹|紫纹|纹带)/u,
  /(?:棱线|棱边)/u,/(?:网纹|网状纹路)/u,/(?:接缝|拼缝)/u,/(?:卡扣|扣件)/u
];
const outcome=/形成|拼出|连成|合成|显出|显现|构成|对准|对上|正对|归正|接续|align/iu;
// Distinguish a static description from an actual change of state. A
// requested still composition remains valid even with no motion verb.
const staticOnly=/清晰可见|清楚可见|清晰可辨|清楚可辨|一览无余|静止不动|保持不变|静态展示|定格展示|保持静止|始终可见|清晰展示|清晰呈现/;
const revealAction=/露出|揭示|显露|拉伸|聚成|浮现|亮起|对焦|点亮|绽开|开启|打开|由暗到亮|从.{1,10}到/;
const scenery=/背景|布景|灯光|远山|天空|摄影机|镜头|background/iu;
function featureResult(payoff,anchor){
  const parts=payoff.split(/[，,。；;！!\n]/u).map(p=>p.trim());
  const names=featureNames.filter(re=>re.test(anchor));
  const mentions=part=>part.includes(anchor)||names.some(re=>re.test(part)&&
    [...part.matchAll(/([红黄蓝绿紫黑白])(?:色)?(?:纵向条纹|纵纹|竖纹|纹|棱线|棱边)/gu)].every(m=>anchor.includes(m[1])));
  const visible=part=>!scenery.test(part)&&!/没有|并未|无法|不能|不会|不再/.test(part)&&(change.test(part)||outcome.test(part));
  for(const [i,part] of parts.entries()){
    if(!mentions(part)||scenery.test(part)||/没有|并未|无法|不能|不会|不再|不使用/.test(part))continue;
    if(visible(part)&&change.test(part)&&part.includes(anchor))return 'direct';
    if(visible(part))return 'linked';
    const next=parts[i+1];
    if(next&&visible(next)&&(/^(?:由此|随之|进而|从而|并|再|最终|形成|接成|构成|显出|它们|这些|其)/u.test(next)||mentions(next)))return 'linked';
  }
}
const key=v=>String(v??'').toLowerCase().replace(/[\s\p{P}]/gu,'');
export function hasDecision(selection){
  return selection?.candidates?.some(c=>Object.keys(decisionLimits).some(k=>c?.[k]!==undefined));
}
// Early advice only. Full candidate comparison remains part of compilation.
// Advisory only: the text may omit a real tipping point or stylised setup.
// Pigmentation alone gives no evidence of a channel or capillary action.
export function unsupportedFlow(text,feature){
  const groove=/导流槽|引流槽|沟槽|凹槽|毛细管|导水槽/;
  if(feature?.basis==='known_feature'&&groove.test(feature.statement)&&!/没有|无凹槽|无沟槽|并非/.test(feature.statement))return false;
  return String(text).split(/[。；！!?\n]|但是?|而是/).some(line=>
    /纵纹|条纹|色纹|花纹|紫纹|纹路|色带/.test(line)&&
    (groove.test(line)||/(?:纵纹|条纹|色纹|花纹|紫纹|纹路).{0,10}(?:引导|引流|导流|输送|吸附|汇集|牵引).{0,5}(?:液体|露珠|水滴|水珠)/.test(line))&&
    !/(?:不是|没有|不形成|并非|禁止|不使用|不得|不作为|不变成).{0,8}(?:槽|导流|引流|毛细管)/.test(line));
}
const flowRepair='颜色纹路不能证明导流结构。保留果皮形态，用光影沿纹路移动，露珠只随重力和曲面运动。';
function positiveInstructions(request){
  return [request.goal,request.style,...(request.constraints??[])].join('。').split(/[，。；,;！!]|但是?|而是|改为/iu)
    .filter(t=>!/不要|禁止|避免|不想|不能|不得|不使用|不用|不允许|不需要|without|\bno\b/iu.test(t));
}
// Only explicit contradictions block. Unspecified support or an off-screen
// force remains reviewable, including stylised and reference-led briefs.
export function physicalConflicts(text,request={}){
  const result=new Set();
  const stylized=request.referenceStyleRequired||positiveInstructions(request).some(t=>/反重力|魔法|逆放|超现实物理/.test(t));
  // Keep causal fragments together but don't let an unrelated camera
  // instruction, negation or exterior detail cancel a preceding conflict.
  for(const line of String(text??'').split(/[。；;！？\n]|但是?|而是|改为|[，,](?=\s*(?:镜头|背景|外壁|瓶外|禁止|避免|不得|不允许|不会|不能|不要|并非|不出现|不让|不做|不使用))/)){
    if(/禁止|避免|不得|不允许|不会|不能|不要|并非|不出现|不让|不做|不使用/.test(line))continue;
    if(/(?:硬质玻璃|刚性金属|硬质陶瓷|陶瓷盘|玻璃瓶)(?:本身|整体|瓶身|边缘|表面|主体)?(?:受压后?|受力后?|被挤压后?|开始|突然|逐渐|如同|像|被|，)?(?:橡胶般|像软糖|柔软地|弹性拉伸|揉成一团)/.test(line)&&!/投影|倒影|影子|光影|软化|熔融|加热/.test(line))
      result.add('硬质材料与柔性变形矛盾。保持实体轮廓，用倒影或外部柔性介质表现变形。');
    if(/(?:密封完好|完全封闭|未开封|无孔且密封).{0,20}(?:内部|瓶内|罐内|内容物|果汁|饮料).{0,10}(?:流出|渗出|喷出|涌出)/.test(line)&&!/开盖|打开|破裂|撕开|外壁|投影/.test(line))
      result.add('密封状态无法解释内部液体流出。先交代开口，或改用外部水滴。');
    if(!stylized&&/(?:仅靠重力|只靠重力|重力驱动|重力作用下).{0,16}(?:上坡|向上加速|逆坡而上|向上流动|逆重力上升)/.test(line)&&!/惯性|反弹|回弹|毛细|虹吸|逆放|泵压|浮力/.test(line))
      result.add('重力方向与上升运动冲突。补充真实的初速度、支撑或外力，或调整运动方向。');
    if(!stylized&&/(?:完全静止|从静止开始|初速为零).{0,12}(?:无外力|不受力|没有任何外力).{0,12}(?:加速|自行滚动|突然飞起|开始旋转)/.test(line))
      result.add('静止物体缺少起动原因。交代支撑变化、接触力或驱动来源。');
  }
  return [...result];
}
export function physicalAdvice(text,request){
  if(request.referenceStyleRequired||positiveInstructions(request).some(t=>/拟人|魔法|反重力|违反物理|超现实物理/.test(t)))return;
  const causes=/(?:清露|悬露|露重|水珠|露珠|水滴|露水|液滴)[^。；]{0,25}(?:压得|压动|压倒|推动|推着|带动|撞得|触发|使|让)[^。；]{0,14}(?:整果|水果|果实|果身|人参果|苹果|重心)[^。；]{0,14}(?:倾|滚|越过|偏移|翻|移动|失衡)/u;
  if(causes.test(text)&&!/临界平衡|临界支点|已在失衡边缘/.test(text))
    return '单颗露珠通常不足以推动整果。交代支点和失衡条件，例如沙坡支撑塌落后果实受重力滚动，露珠只作视觉呼应。同步改动作和受力原因。';
}
export function outlineAdvice({hook,development,ending},request){
  const text=[hook,development,ending].join('。');
  const brief=[request.goal,request.style,...(request.constraints??[])].join(' ');
  if(request.referenceStyleRequired||(request.visualApproach&&request.visualApproach!=='cgi_tvc'))return {};
  const advice=[];
  if(!change.test(text)&&stock.some(re=>re.test(text)&&!re.test(brief)))
    advice.push('先让具体商品特征决定一次可见转折，说明换成同类商品会失去什么。滑落、旋转和光效只辅助，保留用户指定动作。');
  if(unsupportedFlow(text))advice.push(flowRepair);
  advice.push(...physicalConflicts(text,request));
  const physics=physicalAdvice(text,request);
  if(physics)advice.push(physics);
  return advice.length?{creativeHint:advice.join(''),revisionHint:'在继续分镜前用 treatment 局部修改初稿，保留用户明确要求。'}:{};
}
export function decideAds(story,request){
  const d=story.visualDesign,s=d.creativeSelection;
  const peak=story.shots.find(x=>x.id===d.climaxShotId);
  const limits=positiveInstructions(request);
  const constrained=request.referenceStyleRequired||d.motionDesign?.referenceTransfer;
  const stillRequested=limits.some(t=>!/尾镜|片尾|结尾|收尾|最后/.test(t)&&/静物|静态|静止|定格|固定画面|still life|freeze frame/iu.test(t));
  const rows=s.candidates.map(c=>{
    const {anchor='',payoff='',swapLoss='',concept=''}=c;
    const selected=c.route===s.selectedRoute;
    const problems=[],warnings=[];
    if([concept,payoff,selected?peak?.action:''].some(line=>unsupportedFlow(line,c.feature)))problems.push(flowRepair);
    problems.push(...physicalConflicts([concept,payoff,selected?peak?.action:''].join('。'),request));
    const result=anchor&&featureResult(payoff,anchor);
    if(key(anchor).length<2||generic.test(anchor)||!c.feature?.statement?.includes(anchor)||(!payoff.includes(anchor)&&!result))
      problems.push('从事实原文取具体特征，让它出现在可见转折中');
    if(key(payoff).length<6||!swapLoss.includes(anchor)||key(swapLoss).length<7||key(swapLoss)===key(payoff)||
      /^(?:换品后?)?(?:不成立|无效|无法替换|不可替代|不再成立|没有区别|仍然成立)$/.test(key(swapLoss).replaceAll(key(anchor),'')))
      problems.push('写出转折后的画面和换品会破坏的具体关系');
    const action=selected?peak?.action:'';
    // A second, independent result must involve the actual feature. A camera
    // turn or a change to the backdrop cannot excuse a generic roll.
    const groundedChange=Boolean(result);
    if(result==='linked')warnings.push('采用了特征简称或跨句转折，请复核画面中是否能辨认同一特征及变化。');
    const routine=!groundedChange&&[payoff,action,concept].some(text=>text&&stock.some(re=>re.test(text)&&!limits.some(t=>re.test(t))));
    if(!constrained&&!stillRequested&&!groundedChange&&!routine&&staticOnly.test(payoff)&&
      !revealAction.test(payoff)&&!stock.some(re=>re.test(payoff)&&limits.some(t=>re.test(t))))
      problems.push('仅描述了静态外观。写出商品特征如何从前一状态转为可辨认的新画面。');
    if(!constrained&&routine){
      const separated=anchor&&payoff.includes(anchor)&&change.test(payoff);
      problems.push(separated?
        'payoff 中特征和变化被标点隔开。选取特征原文里的短语作 anchor，在同一小句写明该短语如何产生可见结果，不能只改背景。同步 concept、swapLoss 和高潮 action。':
        '滑落、旋转或装饰只能辅助。用具体特征短语作 anchor，在 payoff 同一小句写出该特征如何形成新的可见结果。');
    }
    if(selected&&!concept.includes(anchor))problems.push('选中候选 concept 和 campaign.concept 都须包含 anchor 原词「'+anchor+'」');
    if(selected&&action&&!action.includes(payoff))problems.push('高潮镜头 '+peak.id+' 的 action 须逐字包含 payoff「'+payoff+'」');
    return {route:c.route,selected,anchor,payoff,problems,warnings};
  });
  const winner=rows.find(r=>r.selected);
  const duplicate=['payoff','swapLoss'].some(field=>{
    const values=s.candidates.map(c=>key(c[field]));
    const stripped=values.map((v,i)=>v.replaceAll(key(s.candidates[i].anchor),''));
    return new Set(values).size<rows.length||new Set(stripped).size<rows.length;
  });
  return {rows,winner,duplicate,alternatives:rows.filter(r=>!r.selected&&!r.problems.length).map(r=>r.route)};
}
// Rank written proposals only. Scores express the strength of the written
// commitments, never the quality of an unseen render. Preserve input order on ties.
export function rankAds(candidates,request){
  const rows=candidates.map(c=>{
    const {route,concept,payoff,anchor,swapLoss,feature}=c;
    const selection={candidates:[c],selectedRoute:route};
    const {winner}=decideAds({shots:[],visualDesign:{creativeSelection:selection}},request);
    const changeType=featureResult(payoff,anchor);
    const force=physicalAdvice(concept+'。'+payoff,request);
    const scores={
      evidence:feature.basis==='known_feature'?20:12,
      payoff:changeType==='direct'?25:changeType?20:revealAction.test(payoff)?15:0,
      specificity:/失去|失效|不再|无法|破坏|消失|缺少|不能|没有|断开/.test(swapLoss)?20:10,
      execution:force?0:payoff.length>65&&request.durationSeconds<=10?10:20,
      variety:stock.some(re=>re.test(concept+payoff)&&!re.test(request.goal??''))?5:15
    };
    return {route,eligible:!winner.problems.length,score:Object.values(scores).reduce((a,b)=>a+b,0),
      scores,...(winner.problems.length?{reasons:winner.problems}:{}),...(force?{warning:force}:{})};
  });
  const best=rows.filter(r=>r.eligible).sort((a,b)=>b.score-a.score)[0];
  return {recommendedRoute:best?.route??null,rows};
}
export function validateAds(story,request,add){
  const s=story.visualDesign.creativeSelection;
  if(!hasDecision(s))return;
  const {rows,winner,duplicate,alternatives}=decideAds(story,request);
  for(const shot of story.shots){
    const motion=story.visualDesign.motionDesign?.events?.find(event=>event.shotId===shot.id);
    const text=[shot.action,motion?.causality?.driver,motion?.causality?.response,motion?.trajectory].join('。');
    for(const issue of physicalConflicts(text,request))
      add('CGI10_PHYSICS','error',issue,'同步核对镜头动作、轨迹与受力原因。',[shot.id]);
    const force=physicalAdvice(text,request);
    if(force)add('CGI10_FORCE_REVIEW','warning',force,'核对受力条件。',[shot.id]);
  }
  const feature=s.candidates.find(c=>c.route===s.selectedRoute)?.feature;
  const unsupported=story.shots.filter(shot=>shot.id!==story.visualDesign.climaxShotId&&unsupportedFlow(shot.action,feature));
  if(unsupported.length)add('CGI10_FLOW_UNSUPPORTED','error','非高潮镜头将颜色纹路当作导流结构。',flowRepair,unsupported.map(shot=>shot.id));
  if(duplicate)add('CGI10_REPEAT','error','三案转折或换品理由重复。','分别构思不同因果、动作与结果，不能只替换特征名。');
  if(winner?.warnings.length&&!winner.problems.length)
    add('CGI10_FEATURE_REVIEW','warning',winner.warnings[0],'检查高潮镜头中具体特征的变化前后是否可见。',[story.visualDesign.climaxShotId]);
  for(const r of rows)if(r.problems.length){
    const repair=r.selected&&alternatives.length?'优先复核 '+alternatives.join('、')+'，同步改写选案、分镜及特效。':decisionHelp;
    add('CGI10_DECISION',r.selected?'error':'warning',r.route+'：'+r.problems.join('。'),repair,r.selected?[story.visualDesign.climaxShotId]:[]);
  }
  return winner&&{version:10,anchor:winner.anchor,payoff:winner.payoff,alternatives};
}
