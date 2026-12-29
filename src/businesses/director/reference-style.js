// Reference style is an evidence-backed editorial contract, not an image
// similarity classifier, provider video reference or license to copy content.
export const STYLE_GROUPS=Object.freeze({
  reference_art:['art_direction','graphic'],
  reference_motion:['product_event','scale','handoff','rhythm'],
  reference_hero:['hero']
});
export const STYLE_LABELS=Object.freeze({
  reference_art:'参考风格：光色、材质、空间与图形',
  reference_motion:'参考风格：商品事件、尺度、交接与运动节奏',
  reference_hero:'参考风格：最终主视觉呈现'
});
const known=new Set(Object.values(STYLE_GROUPS).flat());
const observed=profile=>(profile?.techniques??[]).filter(t=>known.has(t.techniqueId)&&t.status==='observed');
export function assessReferenceStyle(story,brief,profile,add){
  const request=brief.request;
  if(!request.referenceStyleRequired&&!request.referenceStyleProfileId)return null; // old projects retain their existing transfer rules
  const d=story.visualDesign,m=d?.motionDesign,t=m?.referenceTransfer;
  const expected=request.referenceStyleProfileId;
  const notes={version:'reference-style-v4',profileId:expected??null,observed:[],mapped:[],uncertain:[],status:'incomplete'};
  if(!expected||profile?.profileId!==expected){
    add('REFERENCE_STYLE_PROFILE_MISSING','error','未冻结当前用户指定的真实参考片风格档案。','先解析真实参考片并保存 profileId；无法解析请明确告知，用户同意原创后重新简报。');return notes;
  }
  const techniques=observed(profile),ids=techniques.map(x=>x.techniqueId);
  notes.observed=ids;notes.uncertain=profile.uncertainTechniques??[];
  const sufficient=ids.includes('art_direction')&&ids.some(id=>STYLE_GROUPS.reference_motion.includes(id));
  if(!sufficient){
    add('REFERENCE_STYLE_EVIDENCE_INCOMPLETE','error','参考片尚无足够的商业美术与动态风格证据。','补充可实际观看的参考或连续截图；无法确认时不得声称已经匹配完整风格。');
  }
  if(t?.profileId!==expected){
    add('REFERENCE_STYLE_TRANSFER_REQUIRED','error','当前参考风格尚未转译到正式分镜。','保持真实商品身份，使用同一 profileId 为已观察手法编写原创迁移并关联实际镜头。');return notes;
  }
  const shots=story.shots,all=shots.map(s=>s.id);
  notes.mapped=t.adaptations.map(a=>a.techniqueId);
  const missing=ids.filter(id=>!notes.mapped.includes(id));
  if(missing.length)add('REFERENCE_STYLE_COVERAGE','error','未迁移已观察手法：'+missing.join('、'),'每项已观察手法必须对应当前原创的可见设计；不确定手法不得充当依据。');
  let invalidRoles=false;
  for(const a of t.adaptations){
    const hit=new Set(a.shotIds);
    const invalid=a.techniqueId==='art_direction'&&all.some(id=>!hit.has(id))||
      a.techniqueId==='product_event'&&!hit.has(d.climaxShotId)||
      a.techniqueId==='hero'&&!hit.has(d.heroShotId)||
      ['rhythm','scale'].includes(a.techniqueId)&&shots.length>1&&hit.size<2||
      a.techniqueId==='handoff'&&shots.length>1&&!all.slice(1).some(id=>hit.has(id));
    if(invalid){invalidRoles=true;add('REFERENCE_STYLE_ROLE_COVERAGE','error','参考手法 '+a.techniqueId+' 未覆盖其对应的全片或关键事件。','美术覆盖全片，商品事件覆盖高潮，主视觉绑定末镜，节奏/尺度至少覆盖相邻发展阶段，交接绑定后续镜头。',a.shotIds);}
  }
  notes.status=sufficient&&!missing.length&&!invalidRoles&&notes.mapped.every(id=>ids.includes(id))?'mapped':'incomplete'; // readiness is determined by the full quality report
  return notes;
}
// A global art lock applies to each segment and each planned static frame;
// individual dynamic adaptations still apply only at their original shot.
export function referenceArtLines(story){
  const d=story.visualDesign,t=d?.motionDesign?.referenceTransfer;
  const art=t?.adaptations.find(a=>a.techniqueId==='art_direction');
  return art&&story.shots.every(s=>art.shotIds.includes(s.id))?['全片参考风格美术锁定（原创转译）：'+art.originalDesign+'。每个镜头保持统一的光色、材质及空间原则，以当前实物身份和用户硬约束为先。不复制原片内容、品牌或文字。']:[];
}
// Only frozen observed principles + the original shot mapping are exposed to the
// visual reviewer. No raw reference pictures are passed as product identities.
export function referenceReviewContext(spec,shotIds){
  const t=spec.storyboard?.visualDesign?.motionDesign?.referenceTransfer,p=spec.referenceProfile;
  if(!t||p?.profileId!==t.profileId)return null;
  const included=new Set(shotIds),techniques=new Map(observed(p).map(x=>[x.techniqueId,x]));
  const dimensions={};
  const groups={};
  for(const [dimension,ids] of Object.entries(STYLE_GROUPS)){
    const adaptations=t.adaptations.filter(a=>ids.includes(a.techniqueId)&&techniques.has(a.techniqueId)&&a.shotIds.some(id=>included.has(id)));
    if(!adaptations.length)continue;
    dimensions[dimension]=STYLE_LABELS[dimension];
    groups[dimension]=adaptations.map(a=>({techniqueId:a.techniqueId,
      principle:techniques.get(a.techniqueId).reusablePrinciple,originalDesign:a.originalDesign,
      shotIds:a.shotIds.filter(id=>included.has(id)),referenceSampleTimesMs:techniques.get(a.techniqueId).frames?.map(f=>f.timeMs)??[]}));
  }
  return Object.keys(dimensions).length?{profileId:p.profileId,dimensions,groups,uncertainTechniques:p.uncertainTechniques??[],
    notice:'对照已冻结的真实抽帧抽象手法与本段原创设计、实际成片抽样。不是原始参考片逐帧/音轨 A/B，不计算相似度；样本不足用 uncertain，不比较商品身份或复制参考内容。'}:null;
}

// Only transfer relative timing. Raw observations may mention other brands.
export function referenceTiming(profile,story,group){
  if(!profile?.durationMs||profile.beats?.length<2||!profile.beats||
    profile.profileId!==story.visualDesign.motionDesign.referenceTransfer?.profileId||
    !observed(profile).some(t=>STYLE_GROUPS.reference_motion.includes(t.techniqueId)))return [];
  const shots=story.shots.filter(s=>group.shotIds.includes(s.id));
  const start=shots[0].startMs,end=shots.at(-1).endMs;
  const scale=story.shots.at(-1).endMs/profile.durationMs;
  const spans=profile.beats.flatMap(b=>{
    const lo=Math.max(start,Math.round(b.fromMs*scale)),hi=Math.min(end,Math.round(b.toMs*scale));
    return hi>lo?[(lo-start)/1000+'–'+(hi-start)/1000+'秒']:[];
  });
  return spans.length?['参考节奏区间：'+spans.join('、')+'。仅借用疏密，按本镜动作和转折执行，不新增切镜。']:[];
}
