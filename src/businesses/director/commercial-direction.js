import {validateAds} from './ad-decision.js';
import {assessCommercialGates,heroRetreatMs} from './commercial-gates.js';
// Suggestions describe photography, never unverified product properties.
const profiles={
  produce:['食欲与鲜果辨识','沿真实表面起伏收窄高光，保留细微色差，避免蜡塑感','从果实外缘换焦到已确认的表皮特征','能否看出果皮自然起伏，哪一帧让人想尝一口？'],
  food:['可食用质感','保留真实组织、粗糙度和接触阴影，避免胶质涂层','近摄实际组织，再用整品交代尺度','哪个可见细节让食物显得可口？'],
  beverage:['清爽与流动感','保留真实介质边界与折射，避免凭空增加冰或气泡','侧逆光观察液面或容器边沿','材质和运动是否让人想喝？'],
  beauty:['细腻触感','分离包装高光与已确认质地，保留微小明暗过渡','近摄质地边缘，控制反射宽度','质地是否可感而没有暗示未经证实的功效？'],
  automotive:['力量与重量','保持轮胎接地和车身连续反射，避免漂移变形','低机位展示接地点与车身比例','哪一帧体现了重量与结构？'],
  jewelry:['精细工艺','控制高光面积，保留镶嵌边界','微距沿实际接合处换焦','工艺是否清楚，亮点是否遮住细节？'],
  electronics:['精密与易用','保留接缝、倒角和真实表面反射','沿真实结构揭示使用部位','可见结构与用途是否对应？'],
  sports:['动势与支撑','保留接触阴影与真实形变边界','跟随受力点到释放位置','支撑与动作是否可信？'],
  industrial:['结构与秩序','保持连接关系和接触阴影','沿真实部件观察传力方向','结构功能是否清晰？'],
  home:['触感与生活尺度','用真实接触面表现材质和尺度','由使用细节转向整体比例','是否能想象实际使用？'],
  general:['材质与辨识度','按实物保留边缘、反射与接触关系','围绕已确认特征安排焦点','哪个真实特征值得记住？']
};
export function sensoryDirection(industry){
  const [goal,material,camera,question]=profiles[industry]??profiles.general;
  return {goal,material,camera,question};
}
const seconds=ms=>Math.round(ms)/1000;
export function soundAllowed(brief){
  const r=brief.request;
  return brief.decision.generateAudio&&!/静音|无声|(?:不要|禁用|不加|无|禁止)音效|(?:仅|只要|纯)(?:旁白|音乐|人声|配音)/.test([r.goal,r.style,...r.constraints].join(' '));
}
export function commercialPlan(story,brief,industry,add,v9=true){
  const d=story.visualDesign,shots=story.shots,events=new Map(d.motionDesign.events.map(e=>[e.shotId,e]));
  const first=shots[0],duration=shots.at(-1).endMs,peak=events.get(d.climaxShotId);
  const request=brief.request,limits=[request.goal,request.style,...request.constraints].join(' ');
  const guided=duration>=8000&&duration<=15000&&!request.referenceStyleRequired&&!d.motionDesign.referenceTransfer&&
    !/慢节奏|静物|慢镜|极简|固定机位|长镜头|一镜到底|慢放|留白|slow.motion|minimal|single.take/iu.test(limits);
  const roles={opening:first.id,proof:d.productIdea.proofShotId,climax:d.climaxShotId,hero:d.heroShotId};
  const beats=shots.map(s=>{
    const e=events.get(s.id);
    return {shotId:s.id,roles:Object.keys(roles).filter(k=>roles[k]===s.id),timeMs:e?.turnMs??s.startMs,
      camera:[s.camera.size,s.camera.angle,s.camera.movement].join('/'),tempo:e?.tempo,carrier:e?.carrier};
  });
  const warn=(code,msg,fix,ids)=>add(code,'warning',msg,fix,ids);
  if(guided){
    const reveal=events.get(first.id)?.turnMs??first.endMs;
    if(reveal>Math.min(2000,duration*.2))warn('CGI8_LATE_HOOK','开场首次转折在 '+seconds(reveal)+' 秒，商品悬念建立较迟。','前两秒展示特征局部的反差或运动起点，压缩等待。',[first.id]);
    const slow=shots.filter(s=>s.id!==d.heroShotId&&s.endMs-s.startMs>duration*.35);
    if(slow.length){
      const pacing=brief.visualDirection?.shotPacing;
      const suggestion=pacing?.mode==='suggested'&&shots.length<pacing.min?
        pacing.notice+' 可在动作转折处切换景别，避免重复跟拍。':'缩短重复跟拍，将时间交给商品细节和高潮后的可见反馈。';
      warn('CGI8_EVENT_DRAG','单一事件占据超过三分之一片长。',suggestion,slow.map(s=>s.id));
    }
    const tail=peak?.turnMs!=null?duration-peak.turnMs:0;
    if(tail>duration*.4||d.heroHoldMs>duration*.22)
      warn('CGI8_LONG_RELEASE','高潮后余量或静态留停偏长。','让高潮改变商品的可见状态，以同一母题收束，减少空拉远。',[d.climaxShotId,d.heroShotId]);
    const hero=shots.find(s=>s.id===d.heroShotId);
    if(hero?.camera.movement==='pull_out'&&heroRetreatMs(hero,d,events.get(hero.id))>duration*.2)
      warn('CGI8_HERO_RETREAT','长时间拉远可能削弱商品辨识。','提前结束拉远，让商品占据主视觉并呼应开场。',[hero.id]);
    const active=beats.filter(b=>events.get(b.shotId)?.kind!=='hold');
    if(active.length>=3&&new Set(active.map(b=>b.tempo)).size===1)
      warn('CGI8_FLAT_TEMPO','所有动态镜头速度模式相同。','安排蓄力、瞬时转折和减速回落。',active.map(b=>b.shotId));
    if(active.length>=3&&new Set(active.map(b=>b.camera)).size===1)
      warn('CGI8_CAMERA_REPEAT','景别、角度和运镜连续重复。','证据镜头换焦看材质，高潮交代动作方向，末镜稳定辨认。',active.map(b=>b.shotId));
  }
  const proof=shots.find(s=>s.id===d.productIdea.proofShotId);
  if(proof&&['produce','food','beauty'].includes(industry)&&['wide','extreme_wide','full'].includes(proof.camera.size)&&!proof.camera.lens)
    warn('CGI8_SENSORY_DISTANCE','证据镜头较远，难以判断真实质地。','在已确认外观范围内给细节留足画面，明确焦点。',[proof.id]);
  if(peak&&['environment','graphic','space','camera'].includes(peak.carrier))
    warn('CGI8_DECORATIVE_PEAK','高潮主要由场景或镜头驱动。','让特效揭示商品特征，交代特效消退后留下的商品变化。',[d.climaxShotId]);
  const sound=soundAllowed(brief);
  if(sound&&peak?.turnMs&&!shots.find(s=>s.id===d.climaxShotId)?.sound)
    warn('CGI8_SOUND_CUE','高潮缺少镜内声音设计。','在 shot.sound 写入动作对应的声音及衰减，避免与旁白争抢。',[d.climaxShotId]);
  const decision=v9&&validateAds(story,request,add);
  return {...(decision?{decision}:{}),version:v9?9:8,...(v9?{direction:assessCommercialGates(story,brief,industry,add)}:{}),roles,beats,sensory:sensoryDirection(industry),motif:d.creativeSelection.artLock.formMotif,
    audioTurnMs:sound?peak?.turnMs??null:null};
}

// Compare each dimension with frames cited for its own role in this segment.
export function assessCommercialSamples(plan,shotIds,reviews){
  const tests=[
    ['opening','story','首帧是否建立商品悬念？'],
    ['proof','product_appeal',plan.sensory.question],
    ['climax','creative_execution',plan.decision?'对照转折前后样本，是否兑现「'+plan.decision.payoff+'」？若仅有通用位移，记为问题。':'动作前后是否形成可辨认的视觉反差？'],
    ['climax','effect_relevance','效果是否揭示商品特征，退场后还有可见结果？'],
    ['hero','story','收尾能否辨认商品并呼应开场母题？'],
    ...(plan.version===9?[['hero','artifacts','尾镜是否出现非预期竖缝、模糊占位、严重变形或异常文字？']]:[])
  ];
  return tests.flatMap(([role,dimension,question])=>{
    const shotId=plan.roles[role];
    if(!shotIds.includes(shotId))return [];
    const review=reviews.find(r=>r.dimension===dimension);
    const frames=review?.frames.filter(f=>f.plannedShotId===shotId)??[];
    const turn=plan.beats.find(b=>b.shotId===shotId)?.timeMs;
    const paired=role!=='climax'||frames.some(f=>f.timeMs<turn)&&frames.some(f=>f.timeMs>=turn);
    const unverified=plan.decision&&dimension==='creative_execution'&&!review?.observation?.includes(plan.decision.anchor);
    const status=frames.length&&review.status==='issue'?'issue':!frames.length||!paired||unverified||review.status==='uncertain'?'insufficient':'sampled';
    return [{role,dimension,shotId,question,status,frameIds:frames.map(f=>f.frameId)}];
  });
}
