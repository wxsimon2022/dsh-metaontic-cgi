// Introductory films communicate identity and observable information, rather
// than requiring a sales hook or a branded spectacle. These are structural
// checks only: names, claimed provenance and natural-language facts are not
// authenticated by matching strings or checking shot metadata.
const role=(s,r)=>s.beat?.roles.includes(r)===true;
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
export function assessProductIntroduction(story,brief,add){
  const {shots,visualBible,editorial,campaign}=story;
  const byShot=new Map(shots.map(s=>[s.id,s]));
  const byLocation=new Map(visualBible.locations.map(l=>[l.id,l]));
  const refs=new Map(story.references.map(r=>[r.id,r]));
  const focus=new Set(editorial?.focusSubjectIds??[]);
  const products=visualBible.subjects.filter(s=>s.kind==='product'&&focus.has(s.id));
  const core=s=>products.some(p=>s.subjectIds.includes(p.id));
  const visible=shots.filter(core);
  const issue=(code,message,recommendation,ids=[],severity='error')=>add(code,severity,message,recommendation,ids);
  if(editorial?.intent!=='informational')issue('INTRO_EDITORIAL_MISMATCH','商品介绍缺少以信息为中心的全片设计。','使用 informational，优先让观众认识商品，而非强制广告钩子。');
  if(!visible.length)issue('INTRO_SUBJECT_MISSING','介绍对象未作为核心商品真实安排进镜头。','选择与用户主题一致的商品档案为核心主体并在镜头中呈现。');
  else if(visible[0].startMs>Math.min(3000,brief.decision.durationSeconds*300))
    issue('INTRO_LATE_IDENTITY','首次可辨认核心商品出现过晚。','短介绍尽早呈现商品本身，压缩无关铺垫。',[visible[0].id]);
  const evidence=campaign.evidence.filter(e=>e.kind!=='origin_context'&&role(byShot.get(e.shotId),'evidence')&&core(byShot.get(e.shotId)));
  if(visible.length&&evidence.length&&shots.length>1&&shots.every(s=>compact(s.beat?.viewerEffect)===compact(shots[0].beat?.viewerEffect)))
    issue('INTRO_INFORMATION_REPEATED','多个镜头反复呈现相同的观察目标。','设计可辨认的不同信息，不把换角度拍同一动作当作介绍。',shots.map(s=>s.id));
  if(!evidence.length)issue('INTRO_FEATURE_MISSING','没有与介绍对象直接关联的可观察信息。','用整品外观、已知材质/结构、真实用途或结果解释商品，不靠形容词或切开动作代替信息。');
  const from=byShot.get(campaign.shift.fromShotId),to=byShot.get(campaign.shift.toShotId);
  if(from.startMs>to.startMs||from.id!==to.id&&(compact(from.action)===compact(to.action)||compact(from.beat?.viewerEffect)===compact(to.beat?.viewerEffect)))
    issue('INTRO_INFORMATION_FLAT','信息推进无效或顺序颠倒。','从认识商品推进到可见特征、用途或地域语境，避免重复同一个动作/观察目标。',[from.id,to.id]);
  const hero=byShot.get(campaign.heroShotId);
  if(hero.id!==shots.at(-1).id||!role(hero,'payoff')||!core(hero))
    issue('INTRO_ENDING_MISSING','结尾未清晰收束到介绍对象。','以观众能辨认的商品或实际用途结果收束；不要求广告口号或虚构商标。',[hero.id]);
  for(const s of shots.filter(s=>role(s,'evidence')||role(s,'payoff'))){
    if(!s.beat?.physicalGuard)issue('INTRO_REALISM_GUARD_MISSING','介绍证据/结尾缺少真实性约束。','明确保持已知外观、用途和实际状态，未知细节不硬锁定。',[s.id]);
  }
  const spoken=shots.map(s=>s.narration??'').join('');
  if(!spoken&&brief.decision.generateAudio&&!shots.some(s=>s.dialogue.length)&&!brief.request.constraints.some(c=>/无旁白|不要旁白|不需要旁白|不加旁白|仅环境声|只有环境声|纯画面|无解说/u.test(c)))
    issue('INTRO_NARRATION_NOT_PLANNED','已启用原生声音但没有画外介绍，观众可能难以辨认商品名称或来源。','建议简短旁白，用户明确要求无旁白或纯环境声时遵从；这只是导演建议，不强制新增语音。',[],'warning');
  if(spoken){
    const origin=compact(brief.request.origin);
    const subject=compact(brief.request.subject);
    const names=[subject,...products.map(p=>compact(p.name))].map(v=>origin?v.replace(origin,''):v).filter(Boolean);
    if(!names.some(name=>compact(spoken).includes(name)))
      issue('INTRO_NARRATION_IDENTITY','画外旁白未明确说出介绍对象。','用简洁原文点明商品名称，而不是只念通用广告语。');
    if(origin&&!compact(spoken).includes(origin))
      issue('INTRO_NARRATION_ORIGIN','画外旁白未包含用户明确的来源地。','介绍旁白简洁点明来源地，不增补未知产地事实。');
  }
  if(brief.request.origin){
    const origin=compact(brief.request.origin);
    const origins=campaign.evidence.filter(e=>e.kind==='origin_context');
    let linked=false;
    for(const e of origins){
      const shot=byShot.get(e.shotId),location=byLocation.get(shot.locationId);
      if(!(role(shot,'context')||role(shot,'evidence'))||!visible.some(s=>s.locationId===location.id))continue;
      if(![e.observation,location.name,location.description,shot.narration].some(v=>compact(v).includes(origin)))continue;
      const sourced=['user_description','creative_design','reference'].includes(location.basis);
      if(['production','place'].includes(location.contextKind)&&sourced){
        const validRef=location.basis!=='reference'||location.referenceIds.every(id=>refs.get(id)?.scope==='scene'&&['user_provided','user_confirmed'].includes(refs.get(id)?.source));
        if(validRef){
          linked=true;
          if(location.basis==='creative_design')issue('INTRO_ORIGIN_ILLUSTRATED','产地语境是创意示意，不能凭画面核实实际地点。','在常规方案说明中标明 AI 示意；真实产地辨识需要对应场景资料。',[shot.id],'warning');
        }
      }
      // Studio-only/product-only introductions can identify the explicitly
      // supplied origin with actual voiceover, without inventing a landmark.
      if(location.contextKind==='neutral'&&core(shot)&&compact(shot.narration).includes(origin)){
        linked=true;
        issue('INTRO_ORIGIN_AUDIO_ONLY','产地目前仅通过旁白说明，画面未提供地域证据。','审核时说明为中性商品画面，所述产地来自用户需求，不声称画面实拍。',[shot.id],'warning');
      }
    }
    if(!linked)issue('INTRO_ORIGIN_MISSING','用户明确的来源地未进入与商品相关的信息链。','将已明确的产地关联到同一商品的生产/地域语境（可为明确示意）；若仅中性商品画面，则用已明确来源地的实际画外旁白，不虚构地标。',origins.map(e=>e.shotId));
  }
}
