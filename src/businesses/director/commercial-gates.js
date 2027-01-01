// Editorial signals only. All times are proposed shot spans, never measured
// screen time. Overlapping roles are reported separately, never summed.
const sensoryCues={
  beauty:/膏体|粉体|妆效|质地|瓶身|反光|包装|刷头|涂抹|texture|bottle|applicator/iu,
  electronics:/按键|接口|屏幕|铰链|倒角|接缝|机身|反馈|触控|结构|功能|display|hinge|button|port/iu,
  automotive:/车身|轮胎|轮毂|车灯|接地|悬架|曲面|轮廓|乘舱|内饰|wheel|tire|bodywork/iu,
  beverage:/介质|液面|折射|杯壁|瓶身|包装|流动|水珠|光泽|liquid|glass|bottle/iu
};
const splitScreen=/分屏|分栏|拼屏|左右分割|split[- ]?screen/iu;
const placeholder=/模糊(?:色块|占位|边栏|填充)|(?:半屏|[左右]侧大面积|渐变|纯色|[0-9]+[%％]).{0,24}(?:空白|留白|色块)|(?:模糊|独立|硬边|分割).{0,8}(?:空白|留白)|[左右]侧.{0,24}(?:色块|占位|空白)|blurred (?:panel|sidebar)/iu;
const negative=/(?:禁止|不得|不要|避免|不使用|不设置|不允许|不可|不能|不做|无须|无需|不留|不分(?:屏|栏)|不想|不需要|不采用|不展示|不显示|不呈现|未露出|没有|without|\b(?:no|not|avoid)\b)/iu;
function positiveClauses(text){
  return String(text??'').split(/[，,。；;！!\n]|但是?|而是|改为|同时要求|\bbut\b/iu).filter(c=>!negative.test(c));
}
function affirmative(text,pattern){
  return positiveClauses(text).some(c=>pattern.test(c));
}
function invalidLayout(text){
  return affirmative(text,splitScreen)||affirmative(text,placeholder);
}
export function layoutRequested(request){
  return [request.goal,request.style,...(request.constraints??[])].some(t=>affirmative(t,splitScreen));
}
const motion=/滚动|滚过|滚下|滚落|滑行|滑过|旋转|自转|漂浮|悬浮|飞过|环绕|绕圈|平移|roll(?:s|ing)?\b|spinning/iu;
const reveal=/揭示|露出|显露|显现|呈现|展现|看清|看见|清晰|清楚可辨|清楚可见|分明可辨|可清楚辨认|对焦|换焦|微距|展开|显出|分开|剖开|切开|折射|渗出|reveal|focus|unfold/iu;
const feedback=/(?:纵纹|条纹|紫纹|纹带|纹路|果皮|棱线|曲面).{0,22}(?:进入光束|由暗到亮|依次亮起|从暗处转出|反向扫回|正对主光|旋回正向|对齐)|按下|亮起|回弹|弹起|咬合|闭合|打开|点亮|变亮|浮现|流出|涂开|铺展|贴合|转向镜头|扫过|映出|凸显|观察|特写|press|light up|spring back/iu;
const texture=/纹路|纵纹|纹理|表皮|果皮|果肉|切面|纤维|微孔|脉络|条纹|紫纹|质地|质感|肌理|组织|颗粒|光泽|起伏|汁液|细节|色差|绒毛|毛孔|texture|skin|pulp|grain/iu;
const ornament=/飘带|丝带|光带|光环|光轨|粒子|烟花|彩带|ribbon|halo|particles/iu;
const clean=t=>String(t??'').toLowerCase().replace(/未知[^，,。；;]*/gu,'').replace(/测试用户描述|用户描述|商品|产品|主体|真实|自然|完整|镜头|画面|展示|可见|实际|外观|轮廓|特征|表面|运动|移动|旋转|悬浮|滚动|背景|颜色|形状|材质|通过|进行|逐渐|结构|the |product|with /gu,' ');
function anchors(statement,subject){
  const tokens=clean(statement).replaceAll(subject.toLowerCase(),' ').match(/[\p{Script=Han}]{2,}|[a-z]{4,}|\d+[a-z]+/gu)??[];
  return [...new Set(tokens.flatMap(t=>/^[a-z0-9]/.test(t)?[t]:Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2))))];
}
// A combined reveal and hero shot only settles after the product changes.
export function heroRetreatMs(hero,d,event){
  const reveal=hero.id===d.climaxShotId&&event?.kind==='reveal'&&['product','feature'].includes(event.carrier)&&
    event.causality?.driver&&event.causality.response&&hero.entryState!==hero.exitState&&
    event.turnMs>hero.startMs&&event.turnMs<hero.endMs-d.heroHoldMs;
  return reveal?d.heroHoldMs:hero.endMs-hero.startMs;
}
function evidenceFor(statement,request,industry){
  // A focus label or an event carrier alone cannot establish what changes on screen.
  const featureTerms=anchors(statement,request.subject);
  const cue=sensoryCues[industry];
  function productEvidence(action,terms=featureTerms){
    return positiveClauses(action).filter(c=>{
      const detail=texture.test(c)||cue?.test(c)||terms.some(term=>c.includes(term));
      if(!detail)return false;
      if(/(?:背景|远景|沙丘|远山|天空|布景|background)(?:的|上|中|\s)*(?:纹理|条纹|光泽|质感|肌理|细节|texture)/iu.test(c))return false;
      const scenery=/背景|远景|沙丘|远山|天空|布景|background/iu.test(c);
      return !scenery||c.includes(request.subject)||/商品|主体|果皮|果肉|瓶身|车身|机身/.test(c);
    });
  }
  return productEvidence;
}
export function travelOnly(action,statement,request,industry){
  return motion.test(action)&&!evidenceFor(statement,request,industry)(action).some(c=>reveal.test(c)||feedback.test(c));
}
export function assessCommercialGates(story,brief,industry,add){
  const {shots,visualDesign:d}=story,idea=d.productIdea,request=brief.request;
  const duration=shots.at(-1).endMs,events=new Map(d.motionDesign.events.map(e=>[e.shotId,e]));
  const userLayout=layoutRequested(request);
  const slow=request.referenceStyleRequired||d.motionDesign.referenceTransfer||
    [request.goal,request.style,...(request.constraints??[])].some(t=>affirmative(t,/(?:定格|停留|留停|静止)\s*[0-9一二三四五六七八九十]+\s*(?:秒|s)|慢节奏|慢镜头|静物|极简|一镜到底|长镜头|慢放|slow.motion|minimal|single.take/iu));
  const paced=duration>=8000&&duration<=15000&&!slow;
  const reject=(code,message,fix,ids)=>add('CGI9_'+code,'error',message,fix,ids);
  const proof=shots.find(s=>s.id===idea.proofShotId),peak=shots.find(s=>s.id===d.climaxShotId);
  const hero=shots.find(s=>s.id===d.heroShotId);
  if(!userLayout&&[d.motionDesign.art.graphicSpace,d.motionDesign.art.depth,d.productionDesign.art.space].some(invalidLayout))
    reject('PLACEHOLDER','美术空间包含未经要求的画面分割。','清除分栏与占位指令，采用连续光景。',[d.heroShotId]);
  const cue=sensoryCues[industry];
  const productEvidence=evidenceFor(idea.feature.statement,request,industry);
  // Some shots describe an optical change in the beat and the product
  // surface in the action. Require a shared visible detail in both.
  const terms=anchors(idea.feature.statement,request.subject);
  const textureWords=new RegExp(texture.source,'giu');
  const response=/(?:依次|逐[个根道条]|渐渐|逐渐).{0,16}(?:离面|浮起|亮|转出|展开|舒展|拉开|露出|显出)/u;
  function linkedChange(shot,evidence){
    const change=shot.beat?.visibleChange;
    if(!evidence.length||!change||negative.test(change))return false;
    const changes=productEvidence(change);
    return evidence.some(clause=>{
      const shared=[...terms.filter(t=>clause.includes(t)),...(clause.match(textureWords)??[])];
      return changes.some(c=>{
        if(!shared.some(t=>c.includes(t)))return false;
        if(reveal.test(c)||feedback.test(c)||response.test(c))return true;
        // A response may precede the detail it acts on in the same sentence.
        return /(?:接住|迎向|掠过|反射|映出).{0,6}(?:光|亮)/u.test(clause)&&
          change.split(/[。；;！!\n]/u).some(sentence=>sentence.includes(c)&&
            !/背景|布景|远景|background/iu.test(sentence)&&response.test(sentence));
      });
    });
  }
  const candidates=d.creativeSelection.candidates.map(c=>{
    const terms=anchors(c.feature.statement,request.subject);
    const selected=c.route===d.creativeSelection.selectedRoute;
    const design=selected?[c.concept,idea.mechanism,idea.climaxResult].join('，'):c.concept;
    const evidence=productEvidence(design,terms);
    const normalized=clean(evidence.join('，'));
    const matched=terms.filter(t=>normalized.includes(t)).slice(0,4);
    const interchangeable=!matched.length&&(motion.test(design)||ornament.test(design))&&
      !evidence.some(c=>reveal.test(c)||feedback.test(c));
    return {route:c.route,selected,matched,swapTest:interchangeable?'replaceable':matched.length?'linked':'review'};
  });
  if(candidates.some(c=>c.selected&&c.swapTest==='replaceable'))
    reject('SWAPPABLE','选中创意仅有通用运动，没有连接已知商品特征。','换一种商品复述创意，若仍成立，改用当前商品特有形态或使用反馈推动转折。',[d.climaxShotId]);
  const metrics={travelMs:0,featureMs:0,textureMs:0,proofMs:0,climaxMs:0};
  let run=[];
  for(const s of shots){
    const e=events.get(s.id),ms=s.endMs-s.startMs;
    const evidence=productEvidence(s.action);
    const feature=evidence.some(c=>reveal.test(c)||feedback.test(c))||linkedChange(s,evidence);
    const travel=motion.test(s.action)&&!feature;
    const visible=s.subjectIds.includes(idea.subjectId)&&!travel;
    const detail=visible&&evidence.some(c=>texture.test(c));
    if(travel)metrics.travelMs+=ms;
    if(visible&&feature)metrics.featureMs+=ms;
    if(detail&&!['wide','extreme_wide'].includes(s.camera.size))metrics.textureMs+=ms;
    if(visible&&s===proof&&feature)metrics.proofMs+=ms;
    if(visible&&s===peak&&e?.turnMs!=null&&e.kind!=='hold')metrics.climaxMs+=ms;
    if(!travel)run=[];
    else if(paced){
      run.push(s);
      if(s.endMs-run[0].startMs>duration*.35&&s.startMs-run[0].startMs<=duration*.35)
        reject('TRAVEL_ONLY','连续位移超过 35% 片长，缺少新信息。','用近景揭示实物细节或使用结果，不能靠拆镜重复同一动作。',run.map(x=>x.id));
    }
    if(!userLayout&&[s.camera.composition,s.action,s.exitState,s===hero?d.productionDesign.heroComposition:''].some(invalidLayout))
      reject('PLACEHOLDER','计划包含未经要求的分屏或占位。','保持场景满幅连续，排版区只交给后期。',[s.id]);
  }
  if(proof&&!metrics.proofMs)
    reject('NO_PROOF','证据镜头没有可辨认的商品变化或特征。','给出具体可见细节和对应动作，单纯位移不能证明卖点。',[proof.id]);
  if(proof&&['produce','food'].includes(industry)&&(!metrics.textureMs||
    (['wide','extreme_wide','full'].includes(proof.camera.size)&&!reveal.test(proof.action))))
    reject('FOOD_DETAIL','缺少可读的食品质感。','用近景呈现有依据的表皮、组织或质地，未知切面时只拍完整外观。',[proof.id]);
  if(cue&&proof&&!cue.test([proof.action,proof.camera.focus,proof.exitState,idea.feature.statement].join(' ')))
    add('CGI9_INDUSTRY_CUE','warning','证据镜头缺少常见行业感官线索。','核对具体商品的结构、表面或可见使用反馈，不补造未经确认的属性。',[proof.id]);
  const effects=d.effects.map(f=>{
    const e=events.get(f.shotId);
    const result=[f.endState,e?.causality?.response].join(' ');
    const decorative=ornament.test(f.element+' '+f.motion)&&
      !reveal.test(result)&&!texture.test(result)&&!/(商品|产品|主体|果实|瓶身|机身|车身)/.test(f.endState);
    if(f.startState===f.endState&&e?.kind!=='hold'&&!e?.causality?.response)
      reject('EFFECT_NO_CHANGE','特效没有可读结果。','交代效果起因和商品可见变化。',[f.shotId]);
    if(decorative)reject('EFFECT_ORPHAN','装饰效果结束后只剩特效本身。','写清来源、作用对象与消退后可见的商品变化。',[f.shotId]);
    return {shotId:f.shotId,causal:Boolean(e?.causality?.driver&&e.causality.response&&!decorative)};
  });
  if(peak&&(!metrics.climaxMs||(['environment','graphic','space','camera'].includes(events.get(peak.id)?.carrier)&&
    !reveal.test(peak.action)&&!texture.test(peak.action))))
    reject('EMPTY_PEAK','高潮只改变装饰或位置。','让核心商品在转折前后呈现可核对的新信息。',[peak.id]);
  if(paced&&proof&&metrics.proofMs>0&&metrics.proofMs<Math.min(1000,duration*.08))
    reject('BRIEF_PROOF','卖点镜头过短，商品细节可能无法辨认。','从重复运动中分配时间给证据镜头。',[proof.id]);
  if(paced&&hero&&(d.heroHoldMs>duration*.22||((events.get(hero.id)?.kind==='hold'||hero.camera.movement==='pull_out')&&heroRetreatMs(hero,d,events.get(hero.id))>duration*.25)))
    reject('LONG_END','静态或后撤尾镜占比过大。','留停不超过 '+Math.floor(duration*.22)+' 毫秒，纯静止或后撤镜头不超过 '+Math.floor(duration*.25)+' 毫秒。',[hero.id]);
  if(paced&&(events.get(shots[0].id)?.turnMs??shots[0].endMs)>Math.min(2000,duration*.25)&&!story.editorial?.openingReason)
    reject('LATE_HOOK','开场没有及时建立商品悬念。','前两秒安排与特征有关的第一个可见转折。',[shots[0].id]);
  return {candidates,metrics,effects,userLayout,paced};
}
