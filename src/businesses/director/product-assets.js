// Session-local catalogue of immutable, previously reviewed project assets.
// No new file storage, network fetch, image model, or cross-session sharing.
import {hasProductionReview} from '../video/confirmation.js';
import {productionDigest} from '../video/spec.js';
import {hash} from '../../providers/seedance/config.js';
const scopeSet=new Set(['product_exterior','product_interior','product_full','product_detail','product_packaging']);
const text=v=>String(v??'').normalize('NFKC').trim();
function matchProject(p,request){
  if(!p?.spec?.storyboard||!p.spec.quality?.readyForReview||!hasProductionReview(p)||productionDigest(p.spec,p.route)!==p.digest)return null;
  const original=p.spec.creative?.request,story=p.spec.storyboard;
  if(!original||text(original.subject)!==text(request.subject)||text(original.origin)!==text(request.origin))return null;
  const products=story.visualBible.subjects.filter(s=>s.kind==='product'&&story.editorial?.focusSubjectIds.includes(s.id));
  if(products.length!==1||!products[0].knowledge)return null;
  const subject=products[0];
  const canonical=n=>{const value=text(n),origin=text(original.origin);return origin&&value.startsWith(origin)?value.slice(origin.length).trim():value;};
  if(canonical(subject.name)!==canonical(original.subject))return null;
  const references=story.references.filter(r=>subject.referenceIds.includes(r.id)&&r.kind==='image'&&r.role==='reference_image'&&r.source==='user_provided'&&r.attachmentId&&scopeSet.has(r.scope));
  // Only original user evidence, not rewritten statements, research snippets,
  // generative images, unverified URLs, or general product/category guesses.
  const userFacts=[...new Set(subject.knowledge.facts.filter(f=>f.basis==='user'&&f.aspect!=='identity'&&original.facts.includes(f.evidence)).map(f=>f.evidence))];
  return {subject,references,userFacts,request:original};
}
export function createProductAssetLibrary({store,materials,ask=async()=>({approved:false})}){
  async function list(request,owner){
    const cards=[];
    for(const p of await store.list(owner)){
      const match=matchProject(p,request);if(!match)continue;
      cards.push({projectId:p.id,subject:match.request.subject,origin:match.request.origin??null,updatedAt:p.updatedAt,
        userFactCount:match.userFacts.length,uploadedReferenceCount:match.references.length,referenceScopes:[...new Set(match.references.map(r=>r.scope))],
        status:'candidate_not_verified_for_reuse'});
      if(cards.length===12)break;
    }
    return {status:'available',subject:request.subject,cards,notice:'仅当前会话、同一明确商品及产地的已审核项目；候选不代表实物身份已经核验。需要用户明确确认同一商品并复验实际上传图；不复用 AI 图、其他商品、外链、旧检索或旧审批。'};
  }
  async function reuse(input,request,owner,exec){
    if(!input||Object.keys(input).some(k=>k!=='projectId')||typeof input.projectId!=='string')throw Error('请选择实际商品资产候选项目');
    const p=await store.read(input.projectId,owner),asset=matchProject(p,request);
    if(!asset)throw Error('项目不属于当前已确认商品/产地，或尚未审核、摘要已变化');
    if(!asset.userFacts.length&&!asset.references.length)return {status:'no_verified_assets',notice:'旧项目没有可复用的直接用户事实或已绑定上传实物图；不把推测、AI 图或外链当作实物资产。'};
    if(!materials||exec?.signal?.aborted)return {status:'unavailable',notice:'无法核对当前会话真实素材，不复用旧资料。'};
    const available=[];let availableBytes=0;
    for(const r of asset.references.slice(0,4)){
      try{
        const image=(await materials.resolve([r.attachmentId],exec)).get(r.attachmentId);
        if(image&&image.data instanceof Uint8Array&&(!r.contentSha256||hash(image.data)===r.contentSha256)&&availableBytes+image.data.byteLength<=24*1024*1024){available.push({reference:r,sha256:hash(image.data)});availableBytes+=image.data.byteLength;}
      }catch{/* Do not invent a file or fetch from a URL. */}
    }
    // If no actual usable evidence remains, do not offer authorization.
    if(!asset.userFacts.length&&!available.length)return {status:'no_verified_assets',notice:'原上传图当前不可读，先重新上传实物照片。'};
    const answer=await ask(exec,{id:'cgi_product_asset_reuse',header:'复用同一商品资料',
      question:['商品：'+request.subject,'历史用户原始事实：'+(asset.userFacts.length?asset.userFacts.join('；'):'无'),
        '可读取原实物附件：'+available.length+' 张（'+available.map(x=>x.reference.scope).join('、')+'）',
        '请确认这是同一实际商品/款式/品种，资料仍适用于本次；仅复用这些信息，不复用旧创意、画幅、费用或审核。'].join('\n'),
      approveLabel:'确认复用资料',rejectLabel:'重新提供资料'});
    if(!answer?.approved||exec?.signal?.aborted)return {status:'not_approved',notice:'未确认复用，不采用历史资料。'};
    const refreshed=await store.read(p.id,owner);
    if(!matchProject(refreshed,request)||refreshed.digest!==p.digest)throw Error('原商品方案已变化，请重新选择');
    const refs=[];
    for(const {reference:r,sha256} of available){
      const image=(await materials.resolve([r.attachmentId],exec)).get(r.attachmentId);
      if(!image||hash(image.data)!==sha256)throw Error('复用实物附件已变化，请重新上传并确认');
      refs.push({id:r.id,kind:'image',role:'reference_image',source:'user_provided',scope:r.scope,attachmentId:r.attachmentId});
    }
    return {status:'confirmed_reuse',sourceProjectId:p.id,subject:request.subject,
      userFacts:asset.userFacts,references:refs,missingReferenceCount:asset.references.length-refs.length,
      notice:'仅返回本次明确授权的用户原文和已复验实物参考。先将用户确认的原文放入新的简报 facts，重新选取对应参考范围并构建商品档案；禁止直接复制旧 appearance、创意、商品知识推测、未核实内部、旧分镜或授权。新项目仍走原审核及单独费用确认。'};
  }
  return {list,reuse};
}
