// Product cognition: validate declared provenance and evidence linkage, not
// the semantic truth of a search snippet, reference photo, or model output.
export const IDENTITY_KINDS=Object.freeze(['generic','specific']);
export const KNOWLEDGE_STATES=Object.freeze(['grounded','illustrative','unresolved']);
export const KNOWLEDGE_ASPECTS=Object.freeze(['identity','exterior','interior','material','origin','usage']);
export const KNOWLEDGE_BASES=Object.freeze(['user','reference','research','general']);
export const cleanEvidenceText=text=>String(text??'').replace(/\s+/gu,' ').trim();
// Search is evidence enrichment, not a prerequisite for designing a concept.
export function recommendProductCognition(request){
  if(!['commercial','product','food','agriculture'].includes(request.scene)&&request.productFidelity!=='reference_required')return null;
  const strict=request.productFidelity==='reference_required';
  return {mode:strict?'reference_required':'creative_review',researchPolicy:'optional',
    nextAction:strict?'require_real_reference':'use_available_evidence_or_illustrate',
    notice:strict?'严格还原需要真实商品参考；检索不能替代实物，不自动降级。':'优先真实商品照片及已知事实；具体品种即使文字认知充分，缺整品实物图也只能先设计创意示意，在生成前由用户确认。检索失败不阻断设计。只有类别无法识别或事实冲突才集中澄清。'};
}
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
    if((story.campaign?.type==='regional_brand'||(brief.visualDirection?.approach==='cgi_tvc'&&brief.visualDirection.commercialDesignRequired&&brief.request.origin&&brief.request.subject.includes(brief.request.origin)&&(story.editorial?.focusSubjectIds??[]).includes(subject.id)))&&k.identityKind!=='specific')issue('PRODUCT_IDENTITY_SCOPE','地域品牌商品不能以通用商品身份规避认知核对。','按具体地域商品声明身份与实际依据。');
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
          (f.aspect==='interior'?['product_interior','product_full'].includes(scope):f.aspect==='exterior'?['product_exterior','product_full'].includes(scope):f.aspect==='material'?['product_detail','product_exterior','product_interior','product_full'].includes(scope):f.aspect==='identity'&&['product_exterior','product_interior','product_full'].includes(scope));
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
    if(k.status==='unresolved')issue('PRODUCT_IDENTITY_UNRESOLVED','核心商品类别或身份仍无法辨认。','只问一个关键问题，获取商品类别、实物图或准确规格；若类别已明确但具体外观未知，可用 illustrative 设计并在审核时确认（严格还原除外）。');
    if(k.status==='grounded'&&(!validFacts||!appearanceEvidence))issue('PRODUCT_APPEARANCE_EVIDENCE_MISSING','没有足够的外观、材质或内部可见依据。','核对真实商品外观；仅有名称、产地或宣传口号不足以设计准确商品。');
    if(k.status==='illustrative'&&brief.request.productFidelity==='reference_required')issue('PRODUCT_STRICT_ILLUSTRATION_FORBIDDEN','严格还原不能使用未核实的创意示意替代实物。','补充真实对应图片与可见特征；不得擅自改变还原要求。');
    if(k.identityKind==='specific'&&k.status==='illustrative'){
      if(!k.unknowns.length)issue('PRODUCT_ILLUSTRATION_UNKNOWNS_MISSING','具体商品示意缺少未知外观记录。','记录未确认的品种、包装、外观或其他关键细节。');
      issue('PRODUCT_ILLUSTRATION_REVIEW_REQUIRED','具体商品外观尚未核实，可以先做创意方案。','明确按商品类别做示意，不宣称真实还原；生成前通过宿主审核确认示意风险。','warning');
    }
    if(k.status==='illustrative')issue('PRODUCT_KNOWLEDGE_ILLUSTRATION','当前按创意示意设计，不代表真实品种或具体实物。','在审核时简明说明未知项；不把推测当真实商品。','warning');
    // Text facts (even valid evidence) cannot visually identify a specific
    // cultivar, brand or model. Check the actual planned reference binding,
    // not merely the knowledge label or presence of an arbitrary picture.
    const exteriorReferenceIds=subject.referenceIds.filter(id=>{
      const r=refs.get(id);
      return r?.role==='reference_image'&&['user_provided','user_confirmed'].includes(r.source)&&['product_exterior','product_full'].includes(r.scope)&&
        story.groups.filter(g=>g.shotIds.some(id=>shotIds.includes(id))).every(g=>g.referenceIds.includes(id));
    });
    const appearanceUnverified=k.identityKind==='specific'&&(k.status==='illustrative'||!exteriorReferenceIds.length);
    if(appearanceUnverified&&k.status!=='illustrative'){
      issue('PRODUCT_SPECIFIC_VISUAL_REFERENCE_MISSING','文字认知有依据，但缺少覆盖所有相关生成段的整品外观参考，具体身份仍不能视觉核实。','优先使用用户实拍整品照片并按真实可见范围绑定；无图可以先设计，制作时须明确接受创意示意，不能当作实物验收。','warning');
    }
    summaries.push({subjectId:subject.id,name:subject.name,identityKind:k.identityKind,status:k.status,unknowns:k.unknowns,sources:[...sources.values()],
      exteriorReferenceIds,appearanceUnverified,visualRoute:appearanceUnverified?'illustration_review':exteriorReferenceIds.length?'real_reference_first':'generic_design'});
  }
  const illustrativeProductIds=summaries.filter(p=>p.appearanceUnverified).map(p=>p.subjectId);
  return {products:summaries,illustrativeProductIds,illustrationApprovalRequired:illustrativeProductIds.length>0,notice:'仅校验实际检索来源、引用片段及用户/参考范围声明；不自动判断来源权威性、摘要语义、图片品种或真实成片。'};
}
