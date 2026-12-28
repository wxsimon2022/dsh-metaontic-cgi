import {AGENT_ID} from '../core/manifest.js';
import {SCOPES,validateProduct,verifyPhoto} from '../assets/model.js';
import {createMaterialPack,referenceName} from '../assets/transport.js';
export {referenceName};
export const ASSET_SLOT='metaontic-cgi-assets';
export function currentCgiSession(sessions,id){const binding=sessions?.binding?.(id);if(!binding||sessions.list?.getSnapshot()?.byId?.[id]?.projectionValues?.agentPreset!==AGENT_ID||binding.session?.getSnapshot()?.subagent!==null)return null;return binding;}
export function supportsDrafts(conversation,actions){return ['createDrafts','releaseDraftAttachments'].every(k=>typeof conversation?.[k]==='function')&&['captureInsertion','insertText','addAttachments','removeAttachment'].every(k=>typeof actions?.[k]==='function');}
// Current DSH model-selection catalog does not expose input modalities on
// all versions. Only an exact advertised route is evidence; never infer from
// a model name or a successful staged image upload (the prompt gate is later).
export function modelImageCapability(directory){
  try{const s=directory?.store?.getSnapshot?.();if(s?.status!=='ready'||s.pending||s.routable!==true||!s.current)return 'unknown';const entry=s.groups?.find(g=>g.id===s.current.provider)?.models?.find(m=>m.id===s.current.model);
    if(!Array.isArray(entry?.inputModalities))return 'unknown';return entry.inputModalities.includes('image')?'supported':'unsupported';}catch{return 'unknown';}
}
export function resolveAssetMode(mode,capability){
  if(mode==='pack')return 'pack';
  if(mode==='vision'){if(capability==='unsupported')throw Error('当前对话模型不支持图片，请选择素材直传');return 'vision';}
  if(mode==='auto')return capability==='supported'?'vision':'pack';
  throw Error('无效素材传递模式');
}
export function selectedProduct(product,ids){const p=validateProduct(product,{temporary:true});if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('请至少选择一张参考图片');const images=ids.map(id=>p.images.find(i=>i.id===id));if(images.some(i=>!i))throw Error('所选图片已不存在');return {...p,images};}
export function productNote(p,{mode='vision',packName}={}){
  const fields=[['商品',p.name],['产地',p.origin],['类别',p.category],['已知事实/卖点',p.facts],['用户提供的读音',p.pronunciation]].filter(([,v])=>v).map(([k,v])=>`${k}：${v}`);
  const images=p.images.map(i=>`- ${referenceName(i)}：${SCOPES[i.scope]}${i.id===p.mainImageId?'（主图）':''}`);
  const delivery=mode==='pack'?['素材传递：独立商品素材包（不作为对话模型图片输入）','素材包：'+packName,'请通过 cgi_materials 核实当前消息的实物原图和用途；不能声称已经视觉分析。']:[ '仅依据实际随本条消息发送的图片及其可见范围：'];
  return '\n\n【本次用户选择的商品参考资料】\n'+[...fields,...delivery,...images].join('\n')+'\n【参考资料结束】\n';
}
export async function attachProduct({sessions,conversation,sessionId,actions,product,ids,mode='auto',getCapability=()=> 'unknown',isActive=()=>true}){
  const binding=currentCgiSession(sessions,sessionId);if(!binding||!isActive()||!supportsDrafts(conversation,actions))throw Error('当前会话不支持商品素材注入');
  const p=selectedProduct(product,ids);
  const active=()=>isActive()&&currentCgiSession(sessions,sessionId)===binding;
  const transfer=resolveAssetMode(mode,getCapability());
  let packName,files;
  if(transfer==='pack'){const pack=await createMaterialPack(p);packName=pack.name;files=[pack];}
  else {await Promise.all(p.images.map(verifyPhoto));files=p.images.map(i=>new File([i.blob],referenceName(i),{type:i.type}));}
  if(!active())throw Error('会话或创作模式已切换，请重新选择');
  // If the user switches models while computing the pack or hashing images,
  // do not silently use the now unsupported visual path.
  if(transfer==='vision'&&resolveAssetMode(mode,getCapability())!=='vision')throw Error('当前对话模型已变化，请重新选择素材');
  let drafts=[];
  try{
    drafts=conversation.createDrafts(sessionId,files,true);
    if(!Array.isArray(drafts)||drafts.length!==files.length||drafts.some(d=>typeof d?.id!=='string')||new Set(drafts.map(d=>d.id)).size!==files.length)throw Error('宿主未返回完整原生附件');
    if(transfer==='pack'&&drafts.some(d=>d.kind!==undefined&&d.kind!=='file'))throw Error('当前宿主没有将商品素材包识别为普通文件');
    if(!active()||!actions.addAttachments(drafts.map(d=>d.id)))throw Error('当前对话无法加入附件，请稍后重试');
    const span=actions.captureInsertion();
    if(!active()||!actions.insertText(productNote(p,{mode:transfer,packName}),span))throw Error('对话草稿已变化，请重新加入');
    return {mode:transfer,images:p.images.length,attachments:drafts.length};
  }catch(error){
    if(Array.isArray(drafts)&&drafts.length){
      for(const d of drafts)if(typeof d?.id==='string')try{actions.removeAttachment(d.id);}catch{}
      try{conversation.releaseDraftAttachments(drafts);}catch{throw Error('加入失败，宿主附件清理未能确认；请检查草稿及附件栏');}
    }
    throw error;
  }
}
