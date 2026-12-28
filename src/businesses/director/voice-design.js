// A small Mandarin reading lexicon, not a TTS, ASR or pronunciation verifier.
// User corrections override defaults; director suggestions are explicitly unverified.
const lexicon=Object.freeze({
  民勤:'min2 qin2',天水:'tian1 shui3',花牛:'hua1 niu2',金红宝:'jin1 hong2 bao3',
  蜜瓜:'mi4 gua1',人参果:'ren2 shen1 guo3',车厘子:'che1 li2 zi3',白兰瓜:'bai2 lan2 gua1',
  重庆:'chong2 qing4',长安:'chang2 an1',六安:'lu4 an1',厦门:'xia4 men2',蚌埠:'beng4 bu4',
  食品:'shi2 pin3',葡萄:'pu2 tao2',苹果:'ping2 guo3',
});
const cjk=/^[\u3400-\u9fff]{1,40}$/u;
const readingPattern=/^[a-züv]+[1-5](?: [a-züv]+[1-5])*$/u;
export const pronunciationSchema={type:'array',maxItems:12,items:{type:'object',additionalProperties:false,required:['term','reading'],properties:{
  term:{type:'string',maxLength:40,description:'原文中精确出现的中文词；不改写原文。'},
  reading:{type:'string',maxLength:180,description:'普通话数字声调拼音，空格分隔，每字一音节，1–4声、5轻声。只作读音说明，不念出拼音。'}
}}};
export function normalizePronunciations(entries){
  if(entries===undefined)return [];
  if(!Array.isArray(entries)||entries.length>12)throw Error('发音词典最多12项');
  const seen=new Set();
  return entries.map(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).some(k=>!['term','reading'].includes(k))||typeof entry.term!=='string'||!cjk.test(entry.term)||seen.has(entry.term)||typeof entry.reading!=='string'||entry.reading.length>180)
      throw Error('发音词典词条格式无效或重复');
    const reading=entry.reading.trim().toLowerCase().replace(/\s+/gu,' ');
    if(!readingPattern.test(reading)||reading.split(' ').length!==Array.from(entry.term).length)throw Error('发音词典需逐字数字声调拼音');
    seen.add(entry.term);return {term:entry.term,reading};
  });
}
const utterances=s=>[...(s.narration?[{kind:'narration',line:s.narration}]:[]),...(s.dialogue??[]).map(d=>({kind:'dialogue',speakerId:d.speakerId,line:d.line}))];
export function shotVoicePlan(shot,request){
  const spoken=utterances(shot),matches=term=>spoken.some(x=>x.line.includes(term));
  const fixed=(request.pronunciations??[]).filter(x=>matches(x.term)).map(x=>({...x,source:'user_stated'}));
  const proposed=(shot.pronunciationHints??[]).map(x=>({...x,source:'director_proposed'}));
  const defaults=Object.entries(lexicon).filter(([term])=>matches(term)).map(([term,reading])=>({term,reading,source:'built_in_mandarin'}));
  // A longer overlapping hint must not shadow a user correction. Avoid
  // contradictory nested readings and never inject candidates into spoken copy.
  const resolved=[];
  for(const p of [...fixed,...proposed.filter(x=>matches(x.term)),...defaults].sort((a,b)=>{
    const rank={user_stated:0,built_in_mandarin:1,director_proposed:2};return rank[a.source]-rank[b.source]||b.term.length-a.term.length;
  })){
    if(!resolved.some(x=>x.term.includes(p.term)||p.term.includes(x.term)))resolved.push(p);
  }
  return {shotId:shot.id,startMs:shot.startMs,endMs:shot.endMs,spoken,pronunciations:resolved};
}
export function assessVoiceDesign(story,brief,add){
  const shots=story.shots.map(s=>shotVoicePlan(s,brief.request));
  const spoken=shots.filter(s=>s.spoken.length);
  const allTerms=brief.request.pronunciations??[];
  for(const p of allTerms)if(!spoken.some(s=>s.spoken.some(x=>x.line.includes(p.term))))
    add('VOICE_UNUSED_USER_READING','warning','用户提供的发音词条未出现在本片实际台词：'+p.term,'核对台词原文，不能为使用词条擅自增加台词。');
  for(const s of story.shots)if(s.pronunciationHints?.some(h=>!utterances(s).some(x=>x.line.includes(h.term))))
    add('VOICE_HINT_NOT_IN_SCRIPT','error','发音建议引用了本镜原文中不存在的词。','删除无关词条，或按用户确认的台词重新设计；不能将拼音当作额外朗读文本。',[s.id]);
  const subject=brief.request.subject,origin=brief.request.origin;
  const keyTerms=[...new Set([subject,origin].filter(t=>cjk.test(t??'')))];
  const unverifiedTerms=keyTerms.filter(t=>spoken.some(s=>s.spoken.some(x=>x.line.includes(t)))&&!spoken.some(s=>s.pronunciations.some(p=>p.term===t&&p.source==='user_stated')));
  if(unverifiedTerms.length)add('VOICE_PROPER_NAME_REVIEW','warning','商品名或地名存在原生语音错读风险：'+unverifiedTerms.join('、'),'方案中展示确切旁白；已知读音按词条指导，未知读音仅提出建议或询问一次；成片必须实际听审。',spoken.map(s=>s.shotId));
  return {version:'voice-design-v1',mode:brief.decision.generateAudio?(spoken.length?'native_speech':'native_sound_only'):'silent',
    spokenShots:spoken,unverifiedTerms,requiresListeningReview:spoken.length>0,
    notice:'发音约束仅用于普通话生成指导，不保证 Seedance 的实际发音。词条建议不等于用户确认；音轨存在与语音识别文字正确均不能证明发音正确。当前无已验证独立 TTS/ASR 渠道。'};
}
export function voicePromptLines(shot,request){
  const plan=shotVoicePlan(shot,request);
  if(!plan.spoken.length)return ['本镜无指定台词或画外旁白；只保留已指定非语言声音，不自行加入解说、口号或人声歌词。'];
  return ['只在上述时间段逐字朗读指定原文，不增加、改写、吞字或重复；按用户语言/口音，清晰自然，不赶读，音乐与拟音不得盖过语音。',
    ...(plan.pronunciations.length?['普通话读音指导（仅用于正确发声，不朗读、不显示拼音；用户指定其他语言/口音时从其要求）：'+plan.pronunciations.map(x=>x.term+' '+x.reading).join('；')+'。']:[])];
}
