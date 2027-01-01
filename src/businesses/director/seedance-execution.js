import {soundPlan,segmentSound,sceneSound} from './sound-direction.js';
import {layoutRequested} from './commercial-gates.js';
import {executionProfile,currentCompiler} from './compiler-versions.js';
import {sensoryDirection,soundAllowed} from './commercial-direction.js';
// Execution compiler for modern commercial CGI. The normalized director
// storyboard remains the source of truth. No NLP truncation, model calls, or
// provider-specific token claims. Only exact repeated authored values are
// collapsed within a visual block; user facts, reference scopes and speech
// are retained independently. Legacy non-CGI projects keep their old compiler.
import {SHOT_SIZES,ANGLES,MOVEMENTS,TRANSITIONS} from './storyboard-schema.js';
import {selectedCreative,CGI_ROUTES} from './cgi-creative-lab.js';
import {referenceArtLines,referenceTiming} from './reference-style.js';
import {voicePromptLines} from './voice-design.js';

const sec=ms=>String(ms/1000);
const unique=values=>[...new Set(values.filter(Boolean))];
const join=values=>unique(values).join('；');
const labels={accelerate:'加速',burst_release:'爆发后释放',decelerate:'减速',steady:'匀速',hold:'稳定'};
const carriers={product:'商品',feature:'商品特征',medium:'介质',graphic:'图形',space:'空间',camera:'摄影机',use:'使用行为',environment:'环境',subject:'主体'};
const handoffs={shape:'形状匹配',texture:'材质匹配',direction:'运动方向',occlusion:'遮挡揭示',cause:'因果',space:'空间延续',independent_cut:'独立切镜'};

function commercialShot({s,d,e,idea,effect,story,p,i,base,sensory,commonGuard,part,details,used}){
  const isPeak=s.id===d.climaxShotId,proof=s.id===idea.proofShotId,hero=s.id===d.heroShotId;
  if(s.id===story.shots[0].id)details.push(part('母题初现：',p.openingImage));
  if(proof)details.push(part('材质：',sensory.material),part('证据：',idea.feature.statement));
  if(e){
    details.push(join([carriers[e.carrier]??e.carrier,e.element,e.trajectory,labels[e.tempo]??e.tempo])+'。');
    if(!isPeak&&e.kind!=='hold'){
      const at=sec((e.turnMs??Math.round((s.startMs+s.endMs)/2))-base);
      details.push(at+'秒：'+(used.has(e.midState)?'达到上述状态':e.midState)+'。');
      used.add(e.midState);
    }
    if(e.causality){
      const driver=used.has(e.causality.driver)?'主动作':e.causality.driver;
      const response=e.causality.response===s.exitState?'本镜终态':e.causality.response;
      details.push('动作因果：'+driver+'→'+response+'。');
    }
    if(i&&e.handoff)details.push(part(handoffs[e.handoff.via]+'：',e.handoff.connection));
  }
  if(effect)details.push(part('效果：',effect.element),part('起：',effect.startState),part('动：',effect.motion),
    part('落：',effect.endState),part('限制：',effect.guard));
  if(isPeak){
    const time=sec((e?.turnMs??Math.round((s.startMs+s.endMs)/2))-base);
    details.push(part('机制：',idea.mechanism),'高潮三阶段：'+sec(s.startMs-base)+'秒入镜'+(used.has(p.peak.start)?'':p.peak.start)+'；'+time+'秒关键转折：'+p.peak.turn+'；'+sec(s.endMs-base)+'秒前揭示完成：'+p.peak.end+'。');
    used.add(p.peak.end);
    details.push(part('显现：',idea.climaxResult));
  }
  if(hero)details.push(part('母题回收：',p.heroComposition),part('记忆点：',idea.heroResult),'留停'+sec(d.heroHoldMs)+'秒。');
  if(s.beat)details.push(part('变化：',s.beat.visibleChange),part('边界：',commonGuard?null:s.beat.physicalGuard));
}

// Keep the entire identity block from the compatibility compiler, including
// local reference ordinals, exact user wording, scene provenance and guards.
export function compileSeedanceExecution({profile,story,brief,treatment,group,identityLines,referenceLockLines,version=currentCompiler.version}){
  const d=story.visualDesign,m=d.motionDesign,p=d.productionDesign,a=d.creativeSelection.artLock,chosen=selectedCreative(story);
  const byId=new Map(story.shots.map(s=>[s.id,s])),subjects=new Map(story.visualBible.subjects.map(s=>[s.id,s])),locations=new Map(story.visualBible.locations.map(l=>[l.id,l]));
  const shots=group.shotIds.map(id=>byId.get(id)),base=shots[0].startMs,end=shots.at(-1).endMs;
  const commonGuard=shots.length>1&&shots[0].beat?.physicalGuard&&shots.every(s=>s.beat?.physicalGuard===shots[0].beat.physicalGuard)?shots[0].beat.physicalGuard:null;
  // Remove only a complete, exact guidance value already embedded in a
  // more specific authored art lock. No fuzzy similarity or content loss.
  const {commercial,timed,layered,fullFrame,soundDirection}=executionProfile(version);
  const mix=soundDirection?soundPlan(brief,story,treatment):null;
  const sensory=commercial?sensoryDirection(brief.qualityProfile?.industry):null;
  if(fullFrame&&sensory)sensory.material+='。'+sensory.camera;
  const artValues=new Set(Object.values(a));
  const additionalArt=values=>values.filter(v=>v&&(timed?![...artValues].some(lock=>lock===v||lock.startsWith(v+'，')):layered?!artValues.has(v):!Object.values(a).some(locked=>locked.includes(v))));
  const audio=[];
  const lines=[
    '原创 CGI 商业广告｜'+brief.request.subject+'｜本段'+sec(end-base)+'秒；按时序执行。',
    commercial?'执行优先级：实物与硬约束优先。每镜一事，未标切换则延续场景与主体。':timed?'执行优先级：实物与硬约束优先；每镜一个主动作，未标注切换则延续主体与场景。':layered?'执行优先级：硬约束/实物参考 > 动作因果 > 美术摄影。每镜一个主动作。':'执行优先级：用户硬约束、真实商品和参考图 > 可见动作与物理因果 > 美术和摄影。一个主创意，每镜一个主要动作，不新增动作、商品、文字或商标。',
    ...(layered?['【商品与已确认参考 SUBJECT】']:[]),...identityLines,...referenceLockLines,
    ...(layered?['【统一商业美术 ART】']:[]),
    ...(fullFrame&&chosen?.payoff&&group.shotIds.includes(d.climaxShotId)?
      ['视觉主线：按分镜兑现「'+chosen.anchor+'」的转折，保留变化结果，辅助特效不得遮挡。']:[]),
    '选定 CGI 创意路线：'+(chosen?CGI_ROUTES[chosen.route].label+'；'+chosen.concept:'待修正')+'。',
    '全片美术锁定：'+join([a.paletteRule,a.formMotif,a.lightHierarchy,a.depthPlan,a.materialContrast])+'。',
    ...(treatment.coreMessage!==chosen?.concept?['核心表达（不增加画面）：'+treatment.coreMessage+'。']:[]),
    '视觉风格：'+join(additionalArt([story.visualBible.style.mood,story.visualBible.style.palette,story.visualBible.style.lighting,story.visualBible.style.texture]))+'。',
    '执行美术（商品优先）：'+join(additionalArt([p?.art.surface,p?.art.lighting,p?.art.space,p?.art.props]))+'。',
    ...referenceArtLines(story),
    ...(timed?referenceTiming(profile,story,group):[]),
    ...(commonGuard?['全段真实状态约束：'+commonGuard+'。']:[]),
    '动态品牌美术：'+join([m.art.motif,m.art.graphicSpace,m.art.depth,fullFrame?null:m.art.typographyZone])+'。不生成精确文字；非发光实物不自发光。'
  ];
  if(fullFrame&&!layoutRequested(brief.request))lines.push('全程满幅单一场景，背景延伸至四边，尾镜保持商品清晰完整，禁止分屏、模糊边栏或占位色块。');
  const commonComposition=timed&&shots.length>1&&shots.every(s=>s.camera.composition===shots[0].camera.composition)?shots[0].camera.composition:null;
  if(commonComposition)lines.push('统一构图：'+commonComposition+'。');
  if(layered)lines.push('【时间轴 TIMELINE / 摄影 CAMERA】');
  for(const [i,s] of shots.entries()){
    const c=s.camera,e=m.events.find(x=>x.shotId===s.id),effect=d.effects.find(x=>x.shotId===s.id),idea=d.productIdea;
    const used=new Set();
    const part=(label,value)=>{if(!value||used.has(value))return '';used.add(value);return label+value+'。';};
    const sameLocation=timed&&i&&shots[i-1].locationId===s.locationId;
    const sameSubject=timed&&i&&JSON.stringify(shots[i-1].subjectIds)===JSON.stringify(s.subjectIds);
    const details=[
      sec(s.startMs-base)+'–'+sec(s.endMs-base)+'秒｜'+(i===0?'本段开场':TRANSITIONS[s.transitionIn])+(sameLocation?'':'｜'+locations.get(s.locationId).name)+(sameSubject?'':'｜'+(s.subjectIds.map(id=>subjects.get(id).name).join('、')||'环境'))+(timed?'。':''),
      part('入镜：',s.entryState),part('动作：',s.action),
      '摄影：'+join([SHOT_SIZES[c.size],ANGLES[c.angle],MOVEMENTS[c.movement],c.path,commonComposition?null:c.composition,c.focus,c.lens,s.light])+'。',
      ...(i&&s.transitionDetail?[part('转场：',s.transitionDetail)]:[]),
    ];
    if(commercial){
      commercialShot({s,d,e,idea,effect,story,p,i,base,sensory,commonGuard,part,details,used});
    }else{
      // The camera and the moving physical subject are distinct. The turning
      // state is written once. Preserve different authored effect bounds.
      if(e){
        details.push('动态事件：'+join([carriers[e.carrier]??e.carrier,e.element,e.trajectory,labels[e.tempo]??e.tempo])+'。');
        if(e.kind!=='hold'&&s.id!==d.climaxShotId){
          details.push('约 '+sec((e.turnMs??Math.round((s.startMs+s.endMs)/2))-base)+' 秒达到中间可见状态：'+(used.has(e.midState)?'上述状态':e.midState)+'。');used.add(e.midState);
        }
        if(e.causality){
          details.push('动作因果：'+(used.has(e.causality.driver)?'上述状态/动作':e.causality.driver)+' → '+(e.causality.response===s.exitState?'本镜结束状态':e.causality.response)+'。');
          used.add(e.causality.driver);if(e.causality.response!==s.exitState)used.add(e.causality.response);
        }
        if(i&&e.handoff){details.push('视觉交接（'+handoffs[e.handoff.via]+'）：'+(used.has(e.handoff.connection)?'按本镜转场':e.handoff.connection)+'。');used.add(e.handoff.connection);}
      }
      if(effect)details.push(part('主效果：',effect.element),part('效果起始：',effect.startState),part('效果运动：',effect.motion),
        ...(effect.endState!==s.exitState?[part('效果终态：',effect.endState)]:[]),part('特效边界：',effect.guard));
      if(s.id===story.shots[0].id)details.push(part('开场构图目标：',p.openingImage));
      if(s.id===d.climaxShotId){
        const turn=e?.turnMs??Math.round((s.startMs+s.endMs)/2);
        details.push('高潮三阶段：'+sec(s.startMs-base)+'秒入镜'+(used.has(p.peak.start)?'（按入镜状态）':'：'+p.peak.start)+'；'+sec(turn-base)+'秒关键转折：'+p.peak.turn+'；'+sec(s.endMs-base)+'秒前揭示完成：'+p.peak.end+'。');
        used.add(p.peak.start);used.add(p.peak.turn);used.add(p.peak.end);
        details.push(part('产品创意机制：',idea.mechanism),part('高潮实际可见目标：',idea.climaxResult));
      }
    }
    for(const ev of story.campaign?.evidence.filter(x=>x.shotId===s.id)??[])details.push(part('本镜需可见：',ev.observation));
    if(s.id===idea.proofShotId)details.push(part('商品证据焦点：',idea.feature.statement));
    for(const adaptation of m.referenceTransfer?.adaptations.filter(x=>x.shotIds.includes(s.id)&&!(x.techniqueId==='art_direction'&&story.shots.every(sh=>x.shotIds.includes(sh.id))))??[])details.push(part('本镜原创视觉迁移：',adaptation.originalDesign));
    if(!commercial){
      if(s.id===d.heroShotId)details.push(part('最终商业构图：',p.heroComposition),part('最终产品记忆画面：',idea.heroResult),'末尾留停 '+sec(d.heroHoldMs)+' 秒，商品清晰。');
      if(s.beat)details.push(part('可见变化：',s.beat.visibleChange),part('真实状态约束：',commonGuard?null:s.beat.physicalGuard));
    }
    details.push(part('结束：',s.exitState));
    // Dialogue and narration must never be deduplicated between shots.
    if(brief.decision.generateAudio){
      const track=[];
      if(!mix&&commercial&&s.id===d.climaxShotId&&soundAllowed(brief)&&e?.turnMs!=null)
        track.push(sec(e.turnMs-base)+'秒同步转折，前收弱、动作处突出原有声响、随后衰减，避让人声。');
      const scene=s.sound&&sceneSound(mix,s.sound);
      if(scene)track.push('现场声音：'+scene+'。');
      if(s.narration)track.push('画外旁白（仅朗读原文）：“'+s.narration+'”');
      for(const dialogue of s.dialogue)track.push('说话人「'+subjects.get(dialogue.speakerId).name+'」'+(dialogue.delivery?'（'+dialogue.delivery+'）':'')+'：“'+dialogue.line+'”');
      const readings=voicePromptLines(s,brief.request);
      if(layered){
        // The common speech obligation is stated once; every utterance and
        // actual reading still belongs to its actual segment-relative time.
        if(s.narration||s.dialogue.length)track.push(...readings.slice(1));
        if(track.length)audio.push(sec(s.startMs-base)+'–'+sec(s.endMs-base)+'秒｜'+track.join(' '));
      }else details.push(...track,...readings);
    }
    lines.push(details.filter(Boolean).join(timed?'':' '));
  }
  if(layered){
    const sound=mix?segmentSound(mix,shots,treatment.soundDesign):timed&&(shots.some(s=>s.narration||s.dialogue.length)||commercial&&soundAllowed(brief)&&shots.some(s=>s.sound||s.id===d.climaxShotId))&&/^(无原生音频|全片静音|无声|无旁白)[。！]?$/.test(treatment.soundDesign)?'按已确认声音轨执行':treatment.soundDesign;
    if(mix)lines.push('【声音 AUDIO】'+sound+'。'+(shots.some(s=>s.narration||s.dialogue.length)?'仅按时逐字朗读原文，遵循用户语言与口音，不加歌词。':'无人声、无歌词。'),...audio);
    else if(brief.decision.generateAudio)lines.push('【声音 AUDIO】'+sound+'。只在指定时间段逐字朗读原文，按用户语言/口音，其他时间不自行加入旁白、人声歌词；音乐和拟音不盖过语音。',...audio);
    lines.push('【执行边界 GUARDS】同一商品、真实材质、动作中态及跨镜交接；特效不遮主体；不新增动作、商品、文字、商标、候选创意或未知内部/产地。');
  }else if(brief.decision.generateAudio)lines.push('声音整体设计：'+treatment.soundDesign+'。不得新增台词。');
  return lines.join('\n');
}

export function executionDiagnostics(segments,baselineLengths,version=currentCompiler.version){
  return segments.map(s=>{
    const before=baselineLengths.get(s.id),after=s.prompt.length,seconds=(s.endMs-s.startMs)/1000;
    return {segmentId:s.id,characters:after,plannedMs:s.endMs-s.startMs,baselineCharacters:before??after,
      reductionCharacters:(before??after)-after,compiler:before===undefined?'legacy':executionProfile(version).diagnostic,
      nearBudget:after>12000,experimentalTarget:version==='v23'?{min:1500,max:3000}:seconds>=4&&seconds<=15?{min:800,max:1500}:null,
      notice:'精简目标仅用于A/B实验，不是模型官方上限或质量分数；不截断真实身份、动作、参考、台词或用户硬约束。'};
  });
}

// A single approved timeline is authoritative. Keep full identity, constraints,
// speech and authored actions even when those exceed the experimental budget.
export function compileProductCut({story,shots,brief,treatment,identity,locks}){
  const {visualDesign:d,visualBible:bible}=story;
  const {request,decision}=brief;
  const mix=d?soundPlan(brief,story,treatment):null;
  const names=new Map(bible.subjects.map(x=>[x.id,x.name]));
  const locations=new Map(bible.locations.map(x=>[x.id,x.name]));
  const produce=brief.qualityProfile?.industry==='produce'||request.scene==='agriculture'&&/果|瓜|桃|梨|枣|橙|葡萄|草莓|番茄|柑|荔枝|香蕉|芒|柚/u.test(request.subject);
  const food=request.scene==='food'||brief.qualityProfile?.industry==='food';
  const art=d?.creativeSelection.artLock;
  const lines=[request.subject+'｜15秒'+(d?'商品 CGI':'商品摄影')+'。以分镜为准，每镜一个主动作，实物参考优先。',
    ...unique([...locks,...identity]),
    '光色与空间：'+join(art?[art.paletteRule,art.lightHierarchy]:Object.values(bible.style)),
    ...(produce?['鲜果按参考保持自然色差和真实比例，侧光表现表皮微起伏，避免蜡塑感。水滴如有应贴面形变、顺重力滑落，避免悬空玻璃球。未核实内部不切开。']:
      food?['保留食材结构、表面粗糙度和接触阴影，避免塑料或胶质涂层，不补造未核实的断面。']:[]),
    ...(layoutRequested(request)?[]:['全程满幅，主体清晰。特效跟随可见特征或接触位置，不遮挡商品，不新增文字、品牌或装饰光圈。'])];
  const audio=[],extras=[];
  for(const [i,s] of shots.entries()){
    const time=sec(s.startMs)+'–'+sec(s.endMs)+'秒',c=s.camera;
    const change=!i||shots[i-1].locationId!==s.locationId;
    const label=[i?TRANSITIONS[s.transitionIn]:'开场',change?locations.get(s.locationId):null,
      bible.subjects.length>1?s.subjectIds.map(id=>names.get(id)).join('、'):null].filter(Boolean).join('·');
    const event=d?.motionDesign.events.find(e=>e.shotId===s.id);
    const peak=s.id===d?.climaxShotId,hero=s.id===d?.heroShotId;
    const camera=join([SHOT_SIZES[c.size],ANGLES[c.angle],MOVEMENTS[c.movement]]);
    const details=[s.action,camera,
      !d||peak||hero||s.id===d.productIdea.proofShotId?s.beat?.physicalGuard:null,
      peak&&event?.turnMs!=null?sec(event.turnMs)+'秒转折：'+event.midState:null,
      hero?c.composition+'，留停'+sec(d.heroHoldMs)+'秒':null];
    const index=lines.length;
    lines.push(time+'｜'+label+'｜'+join(details));
    // Keep whole optional fields, never slice text or remove speech.
    extras.push([index,c.path,c.focus,s.light,hero?null:c.composition,s.transitionDetail]);
    if(!decision.generateAudio)continue;
    const track=[];
    if(s.sound&&(!mix||peak||i===0))track.push(sceneSound(mix,s.sound));
    if(s.narration)track.push('画外旁白：“'+s.narration+'”');
    for(const v of s.dialogue)track.push('说话人「'+names.get(v.speakerId)+'」'+(v.delivery?'（'+v.delivery+'）':'')+'：“'+v.line+'”');
    if(s.narration||s.dialogue.length)track.push(...voicePromptLines(s,request));
    if(track.some(Boolean))audio.push(time+'｜'+track.filter(Boolean).join(' '));
  }
  if(decision.generateAudio)lines.push('声音：'+(mix?segmentSound(mix,shots,treatment.soundDesign):treatment.soundDesign)+'。仅朗读指定原文，不增添台词或歌词。',...audio);
  let remaining=3000-lines.join('\n').length;
  for(let field=1;field<=5;field++)for(const entry of extras){
    const [index]=entry,value=entry[field];
    if(value&&value.length+1<=remaining&&!lines[index].includes(value)){
      lines[index]+='；'+value;
      remaining-=value.length+1;
    }
  }
  return lines.join('\n');
}
