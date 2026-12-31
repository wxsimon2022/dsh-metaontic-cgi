// Creative event graph for the single director. The graph is a planning
// contract, not a simulation or a guarantee of video-model execution.
export const MOTION_KINDS=Object.freeze(['reveal','scale','structure','material','flow','assembly','use','graphic','pose','hold','gravity']);
export const MOTION_TEMPOS=Object.freeze(['accelerate','burst_release','decelerate','steady','hold']);
export const MOTION_CARRIERS=Object.freeze(['product','feature','medium','use','graphic','environment']);
export const MOTION_LINKS=Object.freeze(['shape','texture','direction','occlusion','cause','space','independent_cut']);
const obj=(v,keys)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error('motionDesign 字段格式无效');};
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
const generic=/^(?:高级感|大片感|自然转场|流畅衔接|动态特效|商品展示|产品展示|视觉冲击|悬浮旋转|光效|高级背景|保持一致)$/u;
const concrete=v=>compact(v).length>=6&&!generic.test(compact(v));
const namedElement=v=>concrete(v)||(/^[\p{Script=Han}]{2,5}$/u.test(compact(v))&&!generic.test(compact(v))&&
  !/^(?:商品|产品|主体|元素|物体|粒子|特效|光线|背景|镜头|画面|动态|变化|运动|效果|待定|占位符)$/u.test(compact(v)));
const text=(v,max=300)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/(?:@\s*)?(?:图片|视频|音频)\s*\d+|https?:\/\/|Bearer\s+/iu.test(v))throw Error('motionDesign 文本无效');return v;};
const choice=(v,values)=>{if(!values.includes(v))throw Error('motionDesign 枚举无效');return v;};
const str={type:'string',maxLength:300},en=values=>({type:'string',enum:values}),schema=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
export const motionDesignSchema=schema({
  art:schema({motif:str,graphicSpace:str,depth:str,typographyZone:str}),
  events:{type:'array',minItems:1,maxItems:120,items:schema({
    shotId:str,kind:en(MOTION_KINDS),carrier:en(MOTION_CARRIERS),element:str,trajectory:str,tempo:en(MOTION_TEMPOS),midState:str,turnMs:{type:'integer',description:'全片毫秒，非留停事件的明确关键转折时点，必须严格位于本镜内。'},causality:schema({driver:{...str,maxLength:180},response:{...str,maxLength:180}}),
    handoff:schema({via:en(MOTION_LINKS),connection:str})
  },['shotId','kind','carrier','element','trajectory','tempo','midState'])},
  typographyPlan:{type:'array',maxItems:6,items:schema({shotId:str,copy:{...str,maxLength:80},hierarchy:en(['brand','product','support']),placement:str,motion:str})},
  referenceTransfer:schema({profileId:str,adaptations:{type:'array',minItems:1,maxItems:8,items:schema({techniqueId:{...str,maxLength:40},shotIds:{type:'array',minItems:1,maxItems:120,items:str},originalDesign:str})}})
},['art','events']);
export function handoffIssue(event,opening){
  const id=event.shotId;
  if(opening){
    if(event.handoff!==undefined)return 'motionEvent '+id+' 是首镜，禁止 handoff。请对该 entryId 写入 {"path":"handoff","empty":true} 删除，并核对后续镜头是否承接上一镜。';
  }else if(!event.handoff?.via||!event.handoff?.connection){
    return 'motionEvent '+id+' 缺少完整入镜衔接。请填写 handoff.via 和 handoff.connection，描述上一镜如何进入本镜。';
  }
}
export function normalizeMotionDesign(v,shots){
  if(v===undefined)return;
  obj(v,['art','events','typographyPlan','referenceTransfer']);obj(v.art,['motif','graphicSpace','depth','typographyZone']);
  const art=Object.fromEntries(Object.keys(motionDesignSchema.properties.art.properties).map(k=>[k,text(v.art[k])]));
  if(!Array.isArray(v.events)||v.events.length!==shots.length)throw Error('motionDesign.events 必须逐镜对应原时间轴');
  const events=v.events.map((e,i)=>{
    obj(e,['shotId','kind','carrier','element','trajectory','tempo','midState','handoff','turnMs','causality']);
    if(e.shotId!==shots[i].id)throw Error('motionDesign.events 镜头 ID 必须按顺序与 shots 一致');
    const issue=handoffIssue(e,i===0);
    if(issue)throw Error(issue);
    let handoff;
    if(e.handoff!==undefined){obj(e.handoff,['via','connection']);handoff={via:choice(e.handoff.via,MOTION_LINKS),connection:text(e.handoff.connection)};}
    let timing;
    if(e.turnMs!==undefined){
      if(!Number.isSafeInteger(e.turnMs)||e.turnMs<=shots[i].startMs||e.turnMs>=shots[i].endMs||e.kind==='hold')throw Error('motionDesign.turnMs 必须是非留停镜头内的全片毫秒');
      timing=e.turnMs;
    }
    let causality;
    if(e.causality!==undefined){obj(e.causality,['driver','response']);causality={driver:text(e.causality.driver,180),response:text(e.causality.response,180)};}
    return {shotId:e.shotId,kind:choice(e.kind,MOTION_KINDS),carrier:choice(e.carrier,MOTION_CARRIERS),element:text(e.element),trajectory:text(e.trajectory),tempo:choice(e.tempo,MOTION_TEMPOS),midState:text(e.midState),...(timing!==undefined?{turnMs:timing}:{}),...(causality?{causality}:{}),...(handoff?{handoff}:{})};
  });
  let typographyPlan;
  if(v.typographyPlan!==undefined){
    if(!Array.isArray(v.typographyPlan)||v.typographyPlan.length>6)throw Error('motionDesign.typographyPlan 最多6项');
    typographyPlan=v.typographyPlan.map(t=>{obj(t,['shotId','copy','hierarchy','placement','motion']);if(!shots.some(s=>s.id===t.shotId))throw Error('文字规划引用不存在镜头');return {shotId:t.shotId,copy:text(t.copy,80),hierarchy:choice(t.hierarchy,['brand','product','support']),placement:text(t.placement),motion:text(t.motion)};});
  }
  let referenceTransfer;
  if(v.referenceTransfer!==undefined){
    const r=v.referenceTransfer;obj(r,['profileId','adaptations']);
    if(typeof r.profileId!=='string'||!/^[a-f0-9]{64}$/.test(r.profileId)||!Array.isArray(r.adaptations)||!r.adaptations.length||r.adaptations.length>8)throw Error('参考片设计迁移凭据无效');
    const adaptations=r.adaptations.map(a=>{obj(a,['techniqueId','shotIds','originalDesign']);if(!Array.isArray(a.shotIds)||!a.shotIds.length||new Set(a.shotIds).size!==a.shotIds.length||a.shotIds.some(id=>!shots.some(x=>x.id===id)))throw Error('参考迁移必须绑定实际镜头');return {techniqueId:text(a.techniqueId,40),shotIds:[...a.shotIds],originalDesign:text(a.originalDesign)};});
    if(new Set(adaptations.map(a=>a.techniqueId)).size!==adaptations.length)throw Error('参考片设计迁移重复');
    referenceTransfer={profileId:r.profileId,adaptations};
  }
  return {art,events,...(typographyPlan?{typographyPlan}:{}),...(referenceTransfer?{referenceTransfer}:{})};
}
export const stableHeroKind=kind=>['hold','assembly','reveal','pose'].includes(kind);
export const activeMotions=events=>events.filter(e=>!['hold','pose','material'].includes(e.kind));
export const flatRhythm=active=>new Set(active.map(e=>e.kind)).size<2||new Set(active.map(e=>e.tempo)).size<2;
export function assessMotionDesign(story,brief,add,referenceProfile){
  const d=story.visualDesign,m=d?.motionDesign;
  const required=brief.visualDirection.commercialDesignRequired&&['cgi_tvc','motion_graphics'].includes(brief.visualDirection.approach)&&story.visualBible.subjects.some(s=>s.kind==='product');
  if(!m){if(required)add('CGI_MOTION_GRAPH_MISSING','error','缺少商品动态事件链，普通摄影/静态特效不能替代 CGI Motion Design。','为每镜安排 motionDesign.events：变化对象、中间状态、速度、轨迹、前镜交接；定义动态品牌空间与图形。');return required?{designed:false}:null;}
  const {events,art}=m,shots=story.shots,hero=d.heroShotId;
  if(!Object.values(art).every(concrete))add('MOTION_ART_GENERIC','error','品牌动态空间描述过于通用。','用商品特征设计图形母题、前中后景、运动图形和留字区域；不复制参考片品牌。');
  const active=activeMotions(events);
  const product=active.filter(e=>e.kind!=='graphic'&&['product','feature','medium','use'].includes(e.carrier));
  if(required&&(!product.length||!product.some(e=>e.shotId===d.climaxShotId)&&d.productIdea?.climaxType!=='context_metaphor'))
    add('MOTION_PRODUCT_EVENT_MISSING','error','缺少以商品本身或真实特征为载体的动态高潮。','以真实轮廓、材料、结构或用途驱动动态事件。未知内部不可拆解。',[d.climaxShotId]);
  if(required&&d.approach==='cgi_tvc'&&d.productIdea?.climaxType!=='context_metaphor'){
    const duration=shots.at(-1).endMs,heavy=events.filter(e=>['product','feature','medium','use'].includes(e.carrier)&&!['hold','pose','graphic'].includes(e.kind));
    const productMs=heavy.reduce((n,e)=>{const s=shots.find(x=>x.id===e.shotId);return n+s.endMs-s.startMs;},0);
    const deliberate=/慢节奏|极简|一镜到底|长镜头|slow.paced|minimal|single.take/iu.test([brief.request.style,...brief.request.constraints].filter(Boolean).join('；'));
    if(!deliberate&&duration>=8000&&duration<=15000&&productMs<duration*.4)
      add('CGI_PRODUCT_EVENT_BUDGET','error','真实商品/特征的动态时间少于全片40%，背景图形或静态留停占据过多。','缩短环境装饰，设计可读的商品进入、真实表面或使用揭示、主体高潮及简洁收束；不强加水花或切面。');
  }
  if(required&&shots.length>=3&&flatRhythm(active))
    add('MOTION_RHYTHM_FLAT','error','动态事件或运动节奏重复。','仅统计排除 hold、pose、material 的 motionEvent。当前 '+active.map(e=>e.shotId+'='+e.kind+'/'+e.tempo).join('、')+'。至少两种 kind 和两种 tempo，按实际动作调整，勿只改留停镜头。');
  for(let i=0;i<events.length;i++){
    const e=events[i],s=shots[i],prev=events[i-1];
    const missing=[];
    if(!namedElement(e.element))missing.push('元素名称（写明具体物体）');
    if(!concrete(e.trajectory))missing.push('运动轨迹（至少六字）');
    if(!concrete(e.midState))missing.push('中间状态（至少六字）');
    if(e.handoff&&!concrete(e.handoff.connection))missing.push('跨镜连接（至少六字）');
    if(missing.length)add('MOTION_EVENT_GENERIC','error','动态事件缺少具体描述。','请补充'+missing.join('、')+'。',[s.id]);
    if((e.kind==='hold')!==(e.tempo==='hold'))add('MOTION_TEMPO_CONFLICT','error','停留事件和运动速度标记冲突。','留停时 motionEvent 的 kind 和 tempo 均填 hold，清除 turnMs；运动时 tempo 选 accelerate、burst_release、decelerate 或 steady。',[s.id]);
    if(e.kind!=='hold'&&compact(s.entryState)===compact(s.exitState)&&compact(e.midState)===compact(s.entryState))add('MOTION_STATE_FLAT','error','事件没有可见的前、中、后变化。','给出真实中间状态与新的视觉信息。',[s.id]);
    if(prev&&e.kind!=='hold'&&prev.kind===e.kind&&compact(e.trajectory)===compact(prev.trajectory))add('MOTION_REPEATED','error','连续事件重复同一运动。','用商品语义变化或不同尺度组织下一镜。',[shots[i-1].id,s.id]);
    if(required&&['product','feature','medium','use'].includes(e.carrier)&&!s.subjectIds.some(id=>story.visualBible.subjects.some(x=>x.id===id&&x.kind==='product')))
      add('MOTION_CARRIER_NOT_VISIBLE','error','商品动态事件未绑定本镜可见商品。','把实际商品绑定到镜头或改变事件载体。',[s.id]);
    if(required&&e.kind==='structure'&&['product','feature','medium'].includes(e.carrier)&&!['interior','usage','exterior'].includes(d.productIdea?.feature?.aspect))
      add('MOTION_STRUCTURE_UNGROUNDED','error','商品结构事件没有可核对的结构相关商品特征。','仅按已知结构设计分解/展开；未知切面或内部改用外部几何图形。',[s.id]);
    if(e.handoff?.via==='independent_cut'&&s.transitionIn==='continuous')add('MOTION_HANDOFF_CONFLICT','error','连续镜头不能是独立切镜。','修正交接类型或镜头切点。',[s.id]);
    if(e.handoff?.via==='independent_cut'&&s.transitionIn==='match_cut')add('MOTION_HANDOFF_CONFLICT','error','匹配剪辑需要实际视觉连接。','明确形状、材质、方向、因果或空间交接。',[s.id]);
  }
  if(required&&shots.length>=3&&events.slice(1).filter(e=>e.handoff.via!=='independent_cut').length<Math.ceil((shots.length-1)/2))add('MOTION_HANDOFFS_WEAK','error','连续视觉链缺少足够交接。','用商品形状、材质、动作方向或因果连接大多数相邻镜头。');
  if(required&&events.at(-1).shotId===hero&&!stableHeroKind(events.at(-1).kind))add('MOTION_HERO_UNSTABLE','error','末镜未安排可稳定辨认的商品状态。','结尾减速并按原 heroHoldMs 留停。',[hero]);
  if(m.typographyPlan?.length&&(d.typography!=='post_production'||m.typographyPlan.some(t=>!concrete(t.placement)||!concrete(t.motion))))add('MOTION_TYPE_PLAN_INVALID','error','精确文字仅可规划后期排版，且须明确位置与运动。','保留真实商品名/用户文案；文字不进入 Seedance 生成，不声称已后期合成。');
  if(m.referenceTransfer){
    const t=m.referenceTransfer,ids=new Set(referenceProfile?.techniques?.map(x=>x.techniqueId)??[]);
    if(referenceProfile?.profileId!==t.profileId||t.adaptations.some(a=>!ids.has(a.techniqueId)||!concrete(a.originalDesign)))add('MOTION_REFERENCE_UNVERIFIED','error','参考片迁移未关联本会话真实分析报告或引用了不存在的手法。','重新读取实际参考片并报告，选择真实 techniqueId；设计当前商品原创对应动作。');
  }
  return {designed:true,eventCount:events.length,productEventCount:product.length,linkedTransitions:events.slice(1).filter(e=>e.handoff.via!=='independent_cut').length,referenceProfileId:referenceProfile?.profileId??null,notice:'结构检查不证明实际画面或创意质量；动态图形使用无字原创形状，精确文字仍需后期。'};
}
const carrierLabels={product:'商品本体',feature:'商品可见特征',medium:'已验证商品内容物/材质',use:'已知使用过程',graphic:'原创图形',environment:'创意环境'};
const linkLabels={shape:'形状匹配',texture:'材质匹配',direction:'运动方向',occlusion:'遮挡揭示',cause:'因果',space:'空间延续',independent_cut:'独立切镜'};
const tempoLabels={accelerate:'由慢加速',burst_release:'快速爆发后释放',decelerate:'减速收束',steady:'匀速可读',hold:'稳定留停'};
export function motionEventLines(story,shot,base,{first=false}={}){
  const d=story.visualDesign,m=d?.motionDesign,e=m?.events.find(x=>x.shotId===shot.id);
  if(!e)return [];
  const mid=shot.id===d.climaxShotId&&d.productionDesign?d.productionDesign.peak.turn:e.midState;
  const turn=((e.turnMs??((shot.startMs+shot.endMs)/2))-base)/1000;
  const adaptations=m.referenceTransfer?.adaptations.filter(a=>a.shotIds.includes(shot.id))??[];
  return ['动态事件：'+e.element+'；载体 '+carrierLabels[e.carrier]+'；轨迹 '+e.trajectory+'；速度 '+tempoLabels[e.tempo]+'。'+(e.kind==='hold'?'稳定保持末镜商品辨识。':d.creativeSelection&&shot.id===d.climaxShotId&&d.productionDesign?'转折按下方高潮三阶段执行。':'约 '+turn+' 秒达到中间可见状态：'+mid+'；随后按本镜结束状态完成。'),
    ...(e.causality?['动作因果：'+(d.creativeSelection&&e.causality.driver===shot.action?'由本镜主动作触发':e.causality.driver)+'；可见反馈：'+(d.creativeSelection&&e.causality.response===shot.exitState?'落实本镜结束状态':e.causality.response)+'。']:[]),
    ...(e.handoff&&!first?['视觉交接（'+linkLabels[e.handoff.via]+'）：'+e.handoff.connection+'。']:e.handoff?['独立生成段从本镜入镜状态开始，不自动续接前段。']:[]),...adaptations.map(a=>'本镜原创视觉迁移（不增加新动作、不复制原片品牌/内容）：'+a.originalDesign+'。')];
}
// A static design anchor at the turning point communicates the event shape,
// not only its already-completed end. Legacy projects retain their old anchor.
export function anchorState(story,shot,role){
  const d=story.visualDesign,e=d?.motionDesign?.events.find(x=>x.shotId===shot.id);
  if(e&&role==='climax')return {timeMs:e.turnMs??Math.floor((shot.startMs+shot.endMs)/2),state:d.productionDesign?.peak.turn??e.midState};
  return {timeMs:shot.endMs-1,state:role==='climax'?d?.productionDesign?.peak?.end??shot.exitState:shot.exitState};
}
