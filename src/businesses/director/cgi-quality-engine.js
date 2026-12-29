import {commercialPlan,sensoryDirection} from './commercial-direction.js';
// CGI Director 3.0: explainable editorial budgets, not model capabilities or
// visual quality scores. Never silently change the user's time/ratio/product.
import {recommendCgiIndustry} from './cgi-industry.js';
const artProfiles=Object.freeze({
  produce:['有机雕塑与感官美学','以真实果皮原色为主、低反射背景与柔和轮廓对比','自然微纹理、可见高光克制；未知切面留白','用真实形态的接触、尺度与重力形成运动'],
  food:['感官美学','以食物真实颜色为主、少量互补色衬底','有依据的组织纹理与适度反射','用真实食物状态转变或取用动作推进'],
  beverage:['流体动力','以已知液体/包装颜色为主、透明度对比','真实液体光学、恰当接触阴影','根据已确认状态选择倾倒、流动或空间轨迹'],
  beauty:['轻奢雕塑','产品原色与少量精致反射色搭配','精确瓶体边光与真实质地，避免虚构功效','以包装结构或可核实取用节奏形成视觉事件'],
  jewelry:['轻奢雕塑','中性色空间与真实饰品颜色形成反差','精确反光边界、真实镶嵌和刻面','以可见尺度、轮廓和反射变化推进'],
  electronics:['精密几何','保持产品原色、克制的结构性色面','清晰的机身边光、接口与材质边界','真实结构或交互优先，未知内部不拆解'],
  automotive:['动势与雕塑','车型原色配合干净空间和层次','真实曲面反射及轮廓，结构不变','沿可读路径移动，镜头与主体运动协调'],
  sports:['动势与力量','原产品色与简洁动势空间','真实接触、弯折、表面与受力','一项主动作明确起势、转折、收束'],
  home:['生活空间雕塑','产品原色与自然层次','实际尺度、接触阴影及可信材质','空间揭示或已知的使用状态'],
  industrial:['精密结构','真实产品原色与中性空间','核实结构、真实运动边界、避免虚构内部','明确部件或实物轨迹，先后因果清楚'],
  general:['商品专属美术','真实商品原色优先、从商品形状提取色彩/空间关系','按已知表面和材质选择主补光','以一项可证实可见特征构建主要事件'],
});
export function recommendCgiQualityProfile(request,direction){
  if(direction?.approach!=='cgi_tvc'||!direction.commercialDesignRequired)return undefined;
  const industry=recommendCgiIndustry(request),[style,palette,material,motion]=artProfiles[industry.id]??artProfiles.general;
  return {version:'cgi-director-quality-v3',industry:industry.id,sensory:sensoryDirection(industry.id),artProfile:{style,palette,material,motion,
    space:'明确主体、辅助物、前中后景；各镜头沿统一视觉母题组织不同构图',light:'锁定主光方向、补光反差与高光规则；不同机位保持合理反射关系'},
    rhythm:{hook:'尽早让当前商品可辨或建立与商品直接相关的视觉悬念',proof:'安排实际可见证据，不用装饰替代卖点',climax:'一项主动态事件有可读的起势、关键变化、结果',hero:'收束到同一商品，避免末镜重新爆发复杂变化'},
    executionPriority:['商品身份及用户硬约束','可见状态与动态因果','构图/主运镜/统一光色','辅助图形与环境'],
    notice:'行业美术倾向和节奏是创意建议，可按用户选择修改；不指定颜色、真实材质、固定镜头数或切点，不替代真实商品证据。'};
}
const heavyEvents=new Set(['structure','assembly','flow','scale','gravity']);
const dynamicEffects=new Set(['controlled_disassembly','ordered_assembly','fluid','scale_transition','gravity_motion','suspension','surface_travel','geometric_motion','graphic_motion','particles']);
const activeCamera=new Set(['orbit','crane','handheld','follow','aerial','track']);
const normalize=s=>String(s??'').trim().replace(/\s+/gu,' ');
export function assessCgiQualityEngine(story,brief,add,v9=true){
  const profile=recommendCgiQualityProfile(brief.request,brief.visualDirection);
  const d=story.visualDesign;
  if(!profile||!d?.productIdea||!d.productionDesign||!d.creativeSelection||!d.motionDesign)return null;
  const shots=story.shots,subjectId=d.productIdea.subjectId,events=new Map(d.motionDesign.events.map(e=>[e.shotId,e])),
    effects=new Map(d.effects.map(e=>[e.shotId,e]));
  const duration=shots.at(-1).endMs,short=duration<=15000&&story.groups.length===1;
  const focal={opening:shots[0].id,proof:d.productIdea.proofShotId,climax:d.climaxShotId,hero:d.heroShotId};
  const role=s=>Object.entries(focal).filter(([,id])=>id===s.id).map(([r])=>r);
  const rows=shots.map(s=>{
    const e=events.get(s.id),effect=effects.get(s.id),ms=s.endMs-s.startMs,roles=role(s);
    // Structural indicators only. Effect and event may describe the same
    // mechanism; don't count them as two different simultaneous acts.
    const mainDynamic=Boolean(e&&e.kind!=='hold'&&(heavyEvents.has(e.kind)||effect&&dynamicEffects.has(effect.technique)));
    const movingCamera=activeCamera.has(s.camera.movement),multiSubject=s.subjectIds.length>1;
    const cautions=[];
    if(short&&mainDynamic&&movingCamera&&ms<2400){cautions.push('complex_motion_short');
      add('CGI2_COMPLEX_MOTION_SHORT','warning','复杂主事件与空间移动机位集中在较短镜头，商品状态可能来不及读清。','保留主事件；优先稳定摄影机或简化辅助效果，必要时重分配原时长，不新增生成段。',[s.id]);}
    if(short&&mainDynamic&&multiSubject&&ms<1800){cautions.push('multiple_subjects_short');
      add('CGI2_MULTIPLE_SUBJECTS_SHORT','warning','短动态镜头内有多个主体，核对核心商品焦点与可见变化。','确认其他主体确有服务功能；减少非必要干扰，不自动删除用户指定主体。',[s.id]);}
    if(roles.includes('hero')&&e?.kind!=='hold'&&ms-d.heroHoldMs<750){cautions.push('hero_transition_budget');
      add('CGI2_HERO_TRANSITION_BUDGET','warning','主视觉之前的运动时间较短；留停与复杂动作可能争夺时间。','末镜简化为可辨状态或有目的减速，保留已规划的留停。',[s.id]);}
    return {shotId:s.id,durationMs:ms,roles,productVisible:s.subjectIds.includes(subjectId),mainEvent:e?.kind??null,carrier:e?.carrier??null,
      mainEffect:effect?.technique??null,camera:s.camera.movement,mainDynamic,movingCamera,cautions};
  });
  // A planned visible subject is not necessarily recognisable: extreme
  // crops and very wide shots cannot alone establish a product silhouette.
  const readableSizes=new Set(['full','medium','medium_close','close']);
  const recognisable=shots.filter(s=>s.subjectIds.includes(subjectId)&&readableSizes.has(s.camera.size));
  const firstReadable=recognisable[0];
  const hero=shots.find(s=>s.id===focal.hero);
  const suspendedMs=rows.filter(r=>r.mainEffect==='suspension').reduce((n,r)=>n+r.durationMs,0);
  const intentional=/慢节奏|极简|一镜到底|长镜头|slow.paced|minimal|single.take/iu.test([brief.request.style,...brief.request.constraints].filter(Boolean).join('；'));
  if(short&&!intentional&&(!firstReadable||firstReadable.startMs>2000))
    add('CGI3_EARLY_PRODUCT_READABILITY',story.editorial?.openingReason?'warning':'error','前2秒缺少可读完整轮廓倾向的核心商品景别。','确保开场能辨认当前商品轮廓、颜色及关键外观；若有必要延迟揭示，给出具体开场理由。微距不能独自承担身份展示。',firstReadable?[firstReadable.id]:[shots[0].id]);
  if(short&&hero&&!readableSizes.has(hero.camera.size))
    add('CGI3_HERO_FRAMING','warning','末镜景别偏向极端裁切或遥远环境，可能无法记住完整商品。','主视觉应以商品清晰轮廓、自然材质及无遮挡关键特征收束；根据画幅安排中近景或完整景别。',[hero.id]);
  const scaleCount=new Set(shots.map(s=>s.camera.size)).size;
  const hasInternalScale=rows.some(r=>r.mainEvent==='scale'||r.mainEffect==='scale_transition');
  if(short&&duration>=8000&&shots.length>=3&&!intentional&&!brief.request.referenceStyleRequired&&scaleCount===1&&!hasInternalScale)
    add('CGI4_FLAT_SHOWCASE','warning','全段计划景别一致且缺少尺度推进，可能退化为同背景商品运动演示。','用真实细节与完整轮廓的景别、焦点或空间层次揭示新信息；参考片或用户明确固定景别时按其意图设计，不为切镜而切镜。',shots.map(s=>s.id));
  if(short&&!intentional&&suspendedMs>duration*.4)
    add('CGI3_SUSPENSION_DOMINATES','warning','悬浮效果占用超过40%计划时间，可能挤占真实商品信息与高潮。','保留有因果的起势、转折和落位；用真实特征揭示替代重复悬浮，不增加生成段。',rows.filter(r=>r.mainEffect==='suspension').map(r=>r.shotId));
  const productMs=rows.filter(x=>x.productVisible).reduce((n,x)=>n+x.durationMs,0);
  const actionMs=rows.filter(x=>x.productVisible&&x.mainDynamic&&['product','feature','medium','use'].includes(x.carrier)).reduce((n,x)=>n+x.durationMs,0);
  const primary=rows.filter(x=>x.roles.includes('climax')||x.roles.includes('proof'));
  if(short&&primary.some(x=>x.mainDynamic&&x.durationMs<1400))
    add('CGI2_PRODUCT_EVENT_READABILITY','warning','商品证据或高潮的复杂变化不足约1.4秒，可能难以辨认。','让一项可见商品变化成为每镜唯一主要事件；时长保持用户要求。',primary.filter(x=>x.mainDynamic&&x.durationMs<1400).map(x=>x.shotId));
  const lock=d.creativeSelection.artLock,art=d.productionDesign.art;
  const pairs=[['光线',lock.lightHierarchy,art.lighting],['空间',lock.depthPlan,art.space],['材质',lock.materialContrast,art.surface]];
  return {version:profile.version,commercial:commercialPlan(story,brief,profile.industry,add,v9),artProfile:profile.artProfile,selectedRoute:d.creativeSelection.selectedRoute,
    frozenArt:{palette:lock.paletteRule,motif:lock.formMotif,light:lock.lightHierarchy,space:lock.depthPlan,material:lock.materialContrast},
    artChecks:pairs.map(([facet,a,b])=>({facet,global:normalize(a),production:normalize(b),requiresSemanticReview:normalize(a)!==normalize(b)})),
    identityReadability:{firstReadableShotId:firstReadable?.id??null,firstReadablePlannedMs:firstReadable?.startMs??null,heroReadableFraming:hero?readableSizes.has(hero.camera.size):null,suspendedPlannedMs:suspendedMs,notice:'由计划景别和主体判断，不是视频像素覆盖率或商品识别结果。'},
    timeline:{durationMs:duration,shotCount:shots.length,productVisiblePlannedMs:productMs,productComplexEventPlannedMs:actionMs,heroHoldMs:d.heroHoldMs,focal,shots:rows},
    priority:profile.executionPriority,notice:'时长和风险来自计划结构，不是实际视频测量、模型限制或质量评分；不同文字不构成美术矛盾，需人工判断。'};
}
// Put fidelity before creative directions. Keep every shot line and exact
// user wording; only identical whole generated global lines are deduplicated.
export function prioritizedCgiLines(front,art,identity,shots){
  const safeGlobal=[...new Set([...front,...identity,...art])];
  return [safeGlobal[0],'执行优先级：先遵守明确商品身份、真实参考范围及用户硬约束，再实现当前镜头主事件、状态与物理因果；主运镜和统一美术为其服务，辅助图形不抢主体。不得省略指定台词或真实商品证据，不新增事件。',...safeGlobal.slice(1),...shots];
}
export function compiledPromptDiagnostics(segments){
  return segments.map(s=>({segmentId:s.id,characters:s.prompt.length,plannedMs:s.endMs-s.startMs,
    nearBudget:s.prompt.length>12000,notice:s.prompt.length>12000?'接近现有编译长度上限；精简重复的导演自拟描述，不截断用户事实、动作、参考编号、状态和台词。':'按实际编译字符数记录，非模型 token 或模型质量评分。'}));
}
