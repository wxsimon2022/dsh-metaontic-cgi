// Explicit, inspectable product/scene input contract; not a vision model,
// fact checker, image provenance verifier, or guarantee of generated accuracy.
export function assessProductFidelity(story,brief,add){
  const {shots,visualBible:bible,editorial}=story;
  const strict=brief.request.productFidelity==='reference_required';
  const relevant=strict||['commercial','product','food','agriculture'].includes(brief.request.scene)||editorial?.intent==='commercial';
  const visible=new Set(shots.flatMap(s=>s.subjectIds));
  const products=bible.subjects.filter(s=>s.kind==='product'&&visible.has(s.id));
  if(!relevant)return null;
  if(strict&&!products.length)add('PRODUCT_SUBJECT_REQUIRED','error','严格还原商品但没有可见的商品主体。','登记真实商品主体并安排可见镜头。');
  if(!products.length)return null; // services, scenery, livestock etc. need no invented product
  const focus=new Set(editorial?.focusSubjectIds??[]);
  const focused=products.filter(s=>focus.has(s.id));
  if(strict&&!focused.length)add('PRODUCT_FOCUS_REQUIRED','error','严格还原商品必须明确核心商品主体。','将实际需要还原的商品加入核心主体。');
  const summaries=products.map(s=>{
    const shotIds=shots.filter(x=>x.subjectIds.includes(s.id)).map(x=>x.id);
    if(!s.productFidelity)add('PRODUCT_PROFILE_MISSING','error','商品「'+s.name+'」缺少独立的实物外观约束。','补齐形态比例、表面纹理、材质反光、内部/切面（不展示时明确说明）、跨镜状态与应避免的失真。',shotIds);
    if(s.basis!=='reference'){
      const mustReference=strict&&focus.has(s.id);
      add(mustReference?'PRODUCT_REFERENCE_REQUIRED':'PRODUCT_REFERENCE_MISSING',mustReference?'error':'warning',
        '商品「'+s.name+'」未绑定实物身份参考，不能核实具体商品外观。',
        mustReference?'提供用户有权使用且可访问的实物 HTTPS 图片，启用图片全参考并绑定到主体及每个相关生成段；不能擅自降级。':'可按已知外观制作 AI 创意示意；优先建议用户提供实拍整果、切面或商品细节参考。',shotIds);
    }
    return {subjectId:s.id,name:s.name,basis:s.basis,referenceBound:s.basis==='reference',profilePresent:!!s.productFidelity};
  });
  const usedLocations=new Set(shots.map(s=>s.locationId));
  const locations=bible.locations.filter(l=>usedLocations.has(l.id)).map(l=>{
    const shotIds=shots.filter(s=>s.locationId===l.id).map(s=>s.id);
    if(!l.basis)add('PRODUCT_SCENE_BASIS_MISSING','error','商品宣传场景「'+l.name+'」未声明设计依据。','标明场景来自用户描述、已绑定参考图或创意示意；缺少事实时使用中性环境，不虚构真实产地。',shotIds);
    return {locationId:l.id,name:l.name,basis:l.basis??null,referenceBound:l.basis==='reference'};
  });
  return {mode:strict?'reference_required':'creative_allowed',products:summaries,locations,
    notice:(summaries.every(s=>s.referenceBound)?'商品参考已绑定。':'部分商品未绑定实物参考，商品外观为 AI 设计示意。')+
      (locations.every(l=>l.basis&&l.basis!=='creative_design')?'场景依据已声明。':'场景含创意示意或未声明依据。')+
      '参考真实性、实际模型还原度仍未验证，生成画面不是实拍，不能作为实际产地或品质证明。'};
}
