// A derived, frozen visual contract from the normalized storyboard. This is
// evidence coverage, not vision recognition or a claim of physical similarity.
const scopes=new Set(['product_exterior','product_interior','product_full','product_detail','product_packaging']);
const exterior=r=>r.scope==='product_exterior'||r.scope==='product_full';
const interior=r=>r.scope==='product_interior'||r.scope==='product_full';
const local=r=>!!r.attachmentId&&/^[a-f0-9]{64}$/.test(r.contentSha256??'');
export function productVisualContract(story,brief){
  const refs=new Map(story.references.map(r=>[r.id,r])),visible=new Set(story.shots.flatMap(s=>s.subjectIds));
  const products=story.visualBible.subjects.filter(s=>s.kind==='product'&&visible.has(s.id)).map(s=>{
    const evidence=s.referenceIds.map(id=>refs.get(id)).filter(r=>r&&r.role==='reference_image'&&scopes.has(r.scope)&&['user_provided','user_confirmed'].includes(r.source));
    const groups=story.groups.filter(g=>story.shots.some(sh=>g.shotIds.includes(sh.id)&&sh.subjectIds.includes(s.id)));
    const coverage=groups.map(g=>{
      const bound=evidence.filter(r=>g.referenceIds.includes(r.id));
      return {segmentId:g.id,exterior:bound.filter(exterior).map(r=>r.id),interior:bound.filter(interior).map(r=>r.id),
        frozen:bound.filter(local).map(r=>r.id),urlOnly:bound.filter(r=>r.url).map(r=>r.id)};
    });
    const complete=coverage.length>0&&coverage.every(g=>g.exterior.length>0);
    const byteLocked=complete&&coverage.every(g=>g.exterior.some(id=>g.frozen.includes(id)));
    return {subjectId:s.id,subject:s.name,identityKind:s.knowledge?.identityKind??'unverified',
      evidenceState:byteLocked?'byte_locked_exterior':complete?'reference_declared':'illustration_or_partial',
      referenceScopes:[...new Set(evidence.map(r=>r.scope))],coverage,
      unknowns:s.knowledge?.unknowns??[],identityFields:s.productFidelity?Object.fromEntries(Object.entries(s.productFidelity)):null,
      interiorEvidence:coverage.length>0&&coverage.every(g=>g.interior.length>0),
      strictRequested:brief.request.productFidelity==='reference_required'};
  });
  return products.length?{version:'product-visual-contract-v1',products,notice:'只核对当前商品绑定范围和实际原图内容摘要，不识别图片品种、不证明模型还原。未知内部不画，AI 美术参考不能替代实物。'}:null;
}
export function assessVisualContract(story,brief,add){
  const result=productVisualContract(story,brief);
  for(const p of result?.products??[]){
    if(p.strictRequested&&p.evidenceState==='illustration_or_partial')
      add('VISUAL_IDENTITY_COVERAGE_MISSING','error','严格商品「'+p.subject+'」未在每个相关生成段绑定整品身份参考。','补齐当前商品真实整品图片，不能借风格图、切面图或 AI 母版替代。',story.shots.filter(s=>s.subjectIds.includes(p.subjectId)).map(s=>s.id));
    if(p.strictRequested&&p.evidenceState==='reference_declared')
      add('VISUAL_IDENTITY_BYTES_UNVERIFIED','warning','严格商品「'+p.subject+'」整品图尚未核实完整原始字节。','优先上传实物原图锁定内容；外链只固定地址，不能承诺远端不变。');
  }
  return result;
}
// Route recommendation without prescribing a paid operation or selecting one
// on behalf of the user.
export function recommendPreviewMode(request,route){
  const reference=!!request.referenceStyleRequired||request.productFidelity==='reference_required';
  const explicitPremium=/大片|高端|精品|专业|商业广告|tvc|premium|high.end/iu.test(request.goal+' '+(request.style??''));
  const capable=route?.inlineImages===true&&route?.referenceImages===true;
  return {suggestedMode:capable?(reference?'anchored':explicitPremium?'master_only':'quick'):'quick',
    visualBindingAvailable:capable,requiresUserSelection:true,
    reason:!capable?'当前渠道图片全参考能力未确认；只能推荐不追加付费图的路径，严格要求仍须满足后才生成。':
      reference?'优先以真实商品和统一美术母版减少身份/参考风格漂移。':explicitPremium?'先看一张主视觉，可在额外视频费用产生前检查商品和美术。':'快速路径可先保持低成本。'};
}
