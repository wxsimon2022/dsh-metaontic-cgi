// Product cognition: validate declared provenance and evidence linkage, not
// the semantic truth of a search snippet, reference photo, or model output.
export const IDENTITY_KINDS=Object.freeze(['generic','specific']);
export const KNOWLEDGE_STATES=Object.freeze(['grounded','illustrative','unresolved']);
export const KNOWLEDGE_ASPECTS=Object.freeze(['identity','exterior','interior','material','origin','usage']);
export const KNOWLEDGE_BASES=Object.freeze(['user','reference','research','general']);
export const cleanEvidenceText=text=>String(text??'').replace(/\s+/gu,' ').trim();
const appearance=new Set(['exterior','interior','material']);

export function assessProductKnowledge(story,brief,researchEvidence,add){
  const relevant=['commercial','product','food','agriculture'].includes(brief.request.scene)||['commercial','informational'].includes(story.editorial?.intent)||brief.request.productFidelity==='reference_required';
  if(!relevant)return null;
  const visible=new Set(story.shots.flatMap(s=>s.subjectIds));
  const products=story.visualBible.subjects.filter(s=>s.kind==='product'&&visible.has(s.id));
  if(!products.length)return null;
  const refs=new Map(story.references.map(r=>[r.id,r]));
  const receipts=new Map(researchEvidence.map(r=>[r.receiptId,r]));
  const userFacts=[brief.request.subject,...brief.request.facts].map(cleanEvidenceText);
  const summaries=[];
  for(const subject of products){
    const shotIds=story.shots.filter(s=>s.subjectIds.includes(subject.id)).map(s=>s.id);
    const k=subject.knowledge;
    const issue=(code,message,recommendation,severity='error')=>add(code,severity,'商品「'+subject.name+'」：'+message,recommendation,shotIds);
    if(!k){issue('PRODUCT_KNOWLEDGE_MISSING','缺少商品认知档案。','先识别商品类型、身份、已知外观与未知项，再设计视觉档案。');continue;}
    if(story.campaign?.type==='regional_brand'&&k.identityKind!=='specific')issue('PRODUCT_IDENTITY_SCOPE','地域品牌商品不能以通用商品身份规避认知核对。','按具体地域商品声明身份与实际依据。');
    const receipt=k.researchId?receipts.get(k.researchId):undefined;
    if(k.researchId&&(!receipt||receipt.subject!==subject.name))issue('PRODUCT_RESEARCH_RECEIPT_INVALID','检索凭据不存在、已过期或不属于当前商品。','重新使用当前会话和准确商品名称的真实检索结果；不能复用其他商品的凭据。');
    const sourceMap=new Map((receipt?.sources??[]).map(s=>[s.id,s]));
    const sources=new Map();
    let appearanceEvidence=false,validFacts=0;
    for(const [index,f] of k.facts.entries()){
      let valid=false;
      if(f.basis==='user'){
        const evidence=cleanEvidenceText(f.evidence);
        valid=!!evidence&&userFacts.some(x=>x===evidence)&&(f.aspect==='identity'||evidence!==cleanEvidenceText(brief.request.subject));
        if(!valid){
          const nameOnly=!!evidence&&evidence===cleanEvidenceText(brief.request.subject);
          issue('PRODUCT_USER_FACT_UNSUPPORTED',`knowledge.facts[${index}]（${f.aspect}）缺少对应的用户证据。`,
            nameOnly?'商品名仅支持 identity，重复写入 request.facts 也不能证明产地或外观。删除此项，将未证实信息记入 unknowns，保留已有身份事实。':
              'evidence 需逐字引用用户提供的 request.facts 单项原文，identity 也可引用 request.subject。没有依据时删除此项并记录未知信息。');
        }
      }else if(f.basis==='reference'){
        const ref=refs.get(f.referenceId);
        const scope=ref?.scope;
        valid=subject.referenceIds.includes(f.referenceId)&&['user_provided','user_confirmed'].includes(ref?.source)&&
          (f.aspect==='interior'?['product_interior','product_full'].includes(scope):f.aspect==='exterior'?['product_exterior','product_full'].includes(scope):f.aspect==='material'?['product_exterior','product_interior','product_full'].includes(scope):f.aspect==='identity'&&['product_exterior','product_interior','product_full'].includes(scope));
        if(!valid)issue('PRODUCT_REFERENCE_FACT_UNSUPPORTED','图片事实与实际已绑定的可见参考范围不一致。','仅根据用户提供/确认的对应参考图片提取可见外观；图片本身不证明产地、功效或完整规格。');
      }else if(f.basis==='research'){
        const source=sourceMap.get(f.sourceId),quote=cleanEvidenceText(f.evidence);
        valid=!!receipt&&receipt.subject===subject.name&&!!source&&quote.length>=6&&cleanEvidenceText(source.excerpt).includes(quote);
        if(!valid)issue('PRODUCT_RESEARCH_FACT_UNSUPPORTED','检索事实缺少当前商品真实来源中的原文依据。','选择检索工具返回的 sourceId 和其中实际摘录的短片段，不能伪造来源。');
        else sources.set(source.id,{id:source.id,title:source.title,url:source.url});
      }else if(f.basis==='general'){
        valid=k.identityKind==='generic';
        if(!valid)issue('PRODUCT_SPECIFIC_GUESS','具体品种/品牌的商品事实不能仅靠通用常识推断。','使用用户真实信息、已确认图片或实际检索文本；未知细节列入 unknowns，不能硬锁定。');
      }
      if(valid){validFacts++;if(appearance.has(f.aspect))appearanceEvidence=true;}
    }
    if(k.status==='unresolved')issue('PRODUCT_IDENTITY_UNRESOLVED','商品关键身份或外观仍无法辨认。','先获得实物图、准确商品规格或可靠资料；不自动付费尝试。');
    if(k.status==='grounded'&&(!validFacts||!appearanceEvidence))issue('PRODUCT_APPEARANCE_EVIDENCE_MISSING','没有足够的外观、材质或内部可见依据。','核对真实商品外观；仅有名称、产地或宣传口号不足以设计准确商品。');
    if(k.identityKind==='specific'&&k.status==='illustrative'&&brief.request.productFidelity!=='creative_allowed')issue('PRODUCT_ILLUSTRATION_NOT_CONFIRMED','具体商品只能按示意设计，但用户尚未明确同意。','获取可靠资料/实物图，或让用户明确选择创意示意（creative_allowed）。');
    if(k.status==='illustrative')issue('PRODUCT_KNOWLEDGE_ILLUSTRATION','当前按创意示意设计，不代表真实品种或具体实物。','在审核时简明说明未知项；不把推测当真实商品。','warning');
    summaries.push({subjectId:subject.id,name:subject.name,identityKind:k.identityKind,status:k.status,unknowns:k.unknowns,sources:[...sources.values()]});
  }
  return {products:summaries,notice:'仅校验实际检索来源、引用片段及用户/参考范围声明；不自动判断来源权威性、摘要语义、图片品种或真实成片。'};
}
