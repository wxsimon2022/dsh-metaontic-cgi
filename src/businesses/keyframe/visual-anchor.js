const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const isAnchored=plan=>plan?.visualStrategy?.mode==='anchored';
export function masterInput(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['boardId','frameId','assetId'].includes(k))||
    !hex(value.boardId)||value.frameId!=='kf_hero'||!hex(value.assetId))throw Error('请选择真实已完成的主视觉母版 boardId / kf_hero / assetId');
  return {boardId:value.boardId,frameId:value.frameId,assetId:value.assetId};
}
export const masterPointer=(input,asset,version)=>({...masterInput(input),sha256:asset.sha256,version});
export const masterIdentity=m=>m?{boardId:m.boardId,frameId:m.frameId,assetId:m.assetId}:null;
export const sameMaster=(a,b)=>Boolean(a&&b&&a.boardId===b.boardId&&a.frameId===b.frameId&&a.assetId===b.assetId&&a.sha256===b.sha256&&a.version===b.version);
export function validateMasterPointer(m){
  if(!m||Object.keys(m).some(k=>!['boardId','frameId','assetId','sha256','version'].includes(k))||!hex(m.sha256)||!Number.isSafeInteger(m.version)||m.version<1)
    throw Error('视觉母版版本或摘要无效');
  masterInput(masterIdentity(m));return m;
}
export function assertAnchoredVideoReady(project,frames){
  const route=project.route,segment=project.spec.plan.segments[0];
  if(route?.referenceImages!==true||route.inlineImages!==true)throw Error('当前视频渠道未明确启用全参考及本地图片，先配置后再规划视觉驱动；仅出图可显式选择 independent');
  const refs=segment.referenceIds.map(id=>project.spec.plan.references.find(r=>r.id===id));
  if(refs.some(r=>r?.role!=='reference_image'))throw Error('已有首尾帧约束，不能混用全参考视觉母版；保留原分镜或重新设计');
  if(refs.length+frames.length>9)throw Error('原参考与关键帧超过视频9张上限；先精简设计，不自动丢弃真实图');
  for(const f of frames)if(f.role!=='hero'&&f.referenceIds.length>=4)throw Error('镜头 '+f.shotId+' 的真实参考已满4张，无法再加入视觉母版；不自动丢弃真实参考');
}
export function anchorPrompt(frame){
  return '\n参考图第'+(frame.referenceIds.length+1)+'张是用户已确认的 AI 主视觉母版（只参考同一商品的可见外形倾向、色彩系统、背景空间、主补光方向和材质关系）；真实实物图与已知事实优先。不要复制母版的末镜姿态、构图或终态：当前图必须呈现本镜的独立可见状态、景别与空间位置。AI 母版不是实物照片或首尾帧。';
}
export function assertMasterLineage(frames,master){
  const hero=frames.find(f=>f.role==='hero');validateMasterPointer(master);
  if(!hero||!sameMaster({boardId:hero.boardId,frameId:hero.frameId,assetId:hero.assetId,sha256:hero.metadata?.sha256,version:hero.version},master))
    throw Error('选中的主视觉与实际生成其他关键帧的母版不一致');
  if(frames.some(f=>f.role!=='hero'&&!sameMaster(f.designMaster,master)))throw Error('其他关键帧未使用同一实际母版版本；不能混合不同母版或独立出图');
  if(hero.designMaster)throw Error('主视觉本身不能伪造依赖母版');
  return master;
}
