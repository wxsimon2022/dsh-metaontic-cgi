// Creative targets for native video audio. No generated tracks or measured mix.
const palettes={
  produce:['清透木质拨奏与轻脉冲','短促亮音','细小接触声'],
  food:['温暖木质打击与低音律动','柔短拍','食材接触声'],
  beverage:['轻盈切分电子律动','清亮回声','容器与介质声'],
  beauty:['空气感弦乐与细粒合成器','柔亮泛音','包装轻触声'],
  jewelry:['稀疏室内弦乐','短泛音','精细接触声'],
  automotive:['低频电子脉冲与层叠打击','低频短击','贴地运动声'],
  electronics:['极简电子切分','干净短音','结构反馈声'],
  industrial:['机械律动与低频脉冲','短促低音','受力反馈声'],
  sports:['弹性鼓组与短低音','切分重拍','触地声'],
  home:['温暖原声与轻打击','柔和尾音','材料摩擦声'],
  general:['克制的器乐脉冲','短音','材质接触声']
};
const music='(?:背景音乐|背景乐|配乐|音乐|BGM|music)';
const fx='(?:环境声|音效|拟音|现场声|声音效果|SFX|sound effects?)';
const voice='(?:旁白|配音|人声|口播|对白|voiceover)';
const only=term=>new RegExp('(?:只要|仅需|只保留|只用|仅用|仅|纯|only)\\s*'+term,'iu');
const forbid=term=>new RegExp('(?:不要|禁用|禁止|不加|不用|不需要|不含|无|去掉|取消|without|no)\\s*'+term,'iu');
export function soundPolicy(request){
  const text=[request.goal,request.style,...(request.constraints??[])].join(' ');
  const silent=text.split(/[，。；,;\s]/u).some(c=>!/不要静音|不静音|不需要静音|避免静音|不要无声/u.test(c)&&
    /全片静音|全片无声|静音视频|无声视频|不要声音|关闭音频|无音频|静音$|^无声$|^silent$/iu.test(c));
  const score=!silent&&!only(voice).test(text)&&!only(fx).test(text)&&!forbid(music).test(text);
  const effects=!silent&&!only(voice).test(text)&&!only(music).test(text)&&!forbid(fx).test(text);
  return {silent,score,effects,speech:!silent&&!only(music).test(text)&&!only(fx).test(text)&&!forbid('(?:人声|voice)').test(text)};
}
export function soundBrief(request,industry){
  const policy=soundPolicy(request);
  const [style,signature,foley]=palettes[industry]??palettes.general;
  const specified=musicChoice([...(request.constraints??[]),request.style,request.goal]);
  const text=[request.style,request.goal,...(request.constraints??[])].join(' ');
  const gentle=/宁静|静谧|舒缓|治愈|慢节奏|轻柔|冥想|ambient|calm/iu.test(text);
  const intense=/爆发|热血|动感|极速|激燃|强节奏|energetic/iu.test(text);
  const arc=gentle?'渐入，转折以和声舒展，避免强拍':intense?'切分脉冲逐层加密，短停后落重拍':'由疏到密，先收弱再落重拍';
  return {...policy,...(policy.score?{style:specified??style,signature:specified?'同音色短句':signature,arc}:{}),...(policy.effects?{foley}:{})};
}
const musicalStyle=/爵士|钢琴|电子(?:音乐|乐|配乐|舞曲|节拍)|摇滚|管弦|古典|民乐|国风|弦乐|打击乐|鼓组|吉他|合成器|放克|嘻哈|民谣|氛围乐|jazz|rock|piano|ambient|orchestral|funk|lo-fi/iu;
function musicChoice(values){
  const genre=values.flatMap(t=>String(t??'').split(/[，。；,;]/u))
    .filter(t=>!/不要|避免|禁止|不用|不加|不含|无配乐|不需要/.test(t))
    .map(t=>t.match(musicalStyle)?.[0]).find(Boolean);
  return genre?genre+'风格':undefined;
}
const isMusic=text=>new RegExp(music,'iu').test(text)||musicalStyle.test(text)||/鼓点|旋律|乐句|伴奏|重拍|节拍/.test(text);
export function sceneSound(plan,text){
  if(!plan)return text;
  if(!plan.effects)return '';
  if(plan.score&&!plan.requested)return text;
  return text.split(/[，。；,;\n]/u).filter(c=>!isMusic(c)||plan.score&&musicChoice([c])===plan.requested).join('，');
}
export function soundPlan(brief,story,treatment){
  if(!brief.decision.generateAudio)return null;
  const r=brief.request,d=story.visualDesign,plan=soundBrief(r,brief.qualityProfile?.industry);
  const authored=treatment.soundDesign;
  const requested=musicChoice([...(r.constraints??[]),r.style,r.goal]);
  const custom=requested??musicChoice([authored]);
  const turn=d.motionDesign.events.find(e=>e.shotId===d.climaxShotId)?.turnMs;
  return {...plan,...(plan.score&&custom?{style:custom,...(requested!==undefined?{requested}:{}),signature:'同音色短句'}:{}),
    heroMs:story.shots.find(s=>s.id===d.heroShotId)?.startMs,turnMs:turn??null,peakId:d.climaxShotId,proofId:d.productIdea.proofShotId,heroId:d.heroShotId,
    openingId:story.shots[0].id};
}
export function segmentSound(plan,shots,authored){
  const start=shots[0].startMs,end=shots.at(-1).endMs;
  const includes=id=>shots.some(s=>s.id===id);
  const peak=plan.turnMs!=null&&plan.turnMs>=start&&plan.turnMs<end&&includes(plan.peakId);
  const spoken=shots.some(s=>s.narration||s.dialogue.length);
  const {score,effects}=plan;
  const cues=[];
  if(score){
    cues.push('原创配乐按'+plan.style+'，'+(includes(plan.openingId)?'开场以'+plan.signature+'引入':'延续主音色'));
    const proof=shots.find(s=>s.id===plan.proofId);
    if(proof&&proof.id!==plan.peakId)cues.push((proof.startMs-start)/1000+'秒细节处收薄伴奏');
  }else cues.push('无配乐');
  if(!effects)cues.push('无拟音');
  if(peak&&(effects||score)){
    const accent=score?'配乐'+plan.arc:'突出动作声';
    cues.push((plan.turnMs-start)/1000+'秒同步转折，'+accent+(effects?'，按可见动作同步拟音并衰减':''));
  }
  if(score&&includes(plan.heroId))cues.push('尾镜回收'+plan.signature+'，自然收净');
  if(effects&&!shots.some(s=>s.sound&&sceneSound(plan,s.sound)))cues.push('仅依画面匹配'+plan.foley+'，保留空间远近');
  if(spoken&&(score||effects))cues.push('台词期间其余声部让位，句间回升');
  // Do not reintroduce forbidden layers via free-form treatment prose.
  const design=authored.split(/[，。；,;\n]/u).filter(c=>c.trim()&&!/^(无原生音频|全片静音|无声|无旁白)$/.test(c.trim())&&
    (!isMusic(c)||score&&(!plan.requested||musicChoice([c])===plan.requested))&&
    (effects||!new RegExp(fx,'iu').test(c)&&!/碰撞声|水滴声|风声|摩擦声|脚步声/.test(c))&&(score||effects));
  return [...design,...cues].join('，');
}
