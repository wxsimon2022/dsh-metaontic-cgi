// Explicit, inspectable product/scene input contract; not a vision model,
// fact checker, image provenance verifier, or guarantee of generated accuracy.
export function assessProductFidelity(story,brief,add){
  const {shots,visualBible:bible,editorial}=story;
  const strict=brief.request.productFidelity==='reference_required';
  const relevant=strict||['commercial','product','food','agriculture'].includes(brief.request.scene)||['commercial','informational'].includes(editorial?.intent);
  const visible=new Set(shots.flatMap(s=>s.subjectIds));
  const products=bible.subjects.filter(s=>s.kind==='product'&&visible.has(s.id));
  if(!relevant)return null;
  if(strict&&!products.length)add('PRODUCT_SUBJECT_REQUIRED','error','严格还原商品但没有可见的商品主体。','登记真实商品主体并安排可见镜头。');
  if(!products.length)return null; // services, scenery, livestock etc. need no invented product
  const focus=new Set(editorial?.focusSubjectIds??[]);
  const focused=products.filter(s=>focus.has(s.id));
  if(strict&&!focused.length)add('PRODUCT_FOCUS_REQUIRED','error','严格还原商品必须明确核心商品主体。','将实际需要还原的商品加入核心主体。');
  const references=new Map(story.references.map(r=>[r.id,r]));
  const confirmed=id=>['user_provided','user_confirmed'].includes(references.get(id)?.source);
  const scope=id=>references.get(id)?.scope;
  const productScope=id=>['product_exterior','product_interior','product_full','product_detail','product_packaging'].includes(scope(id));
  const summaries=products.map(s=>{
    const shotIds=shots.filter(x=>x.subjectIds.includes(s.id)).map(x=>x.id);
    if(!s.productFidelity)add('PRODUCT_PROFILE_MISSING','error','商品「'+s.name+'」缺少独立的实物外观约束。','补齐形态比例、表面纹理、材质反光、内部/切面（不展示时明确说明）、跨镜状态与应避免的失真。',shotIds);
    if(s.basis==='reference'&&s.referenceIds.some(id=>!confirmed(id)))add('PRODUCT_REFERENCE_SOURCE_UNCONFIRMED','error','商品「'+s.name+'」的身份参考缺少用户提供或确认的来源声明。','通用搜索、风格图或其他品种图片不能作为实物身份参考。仅登记用户确实提供或确认的对应真实 HTTPS 图片或会话附件；无可用图片时如实做示意（严格还原则等待）。',shotIds);
    const referenceScopes=s.referenceIds.map(scope).filter(Boolean);
    if(s.basis==='reference'&&s.referenceIds.some(id=>!productScope(id)))add('PRODUCT_REFERENCE_SCOPE_MISSING','error','商品参考未声明可见商品范围，或被标成场景/风格图。','按实际可见内容标注整品外观、内部切面或二者都展示；不要混用。',shotIds);
    if(s.basis==='reference'&&referenceScopes.includes('product_interior')&&!referenceScopes.some(x=>x==='product_exterior'||x==='product_full'))
      add('PRODUCT_EXTERIOR_UNREFERENCED',strict&&focus.has(s.id)?'error':'warning','该商品只有内部/切面参考，整品外观没有对应图片依据。','仅锁定可见切面；整品应基于用户明确提供的事实或使用示意，不得声称整品完全一致。需要严格整品还原则补实物整品照片。',shotIds);
    if(s.basis!=='reference'){
      const mustReference=strict&&focus.has(s.id);
      add(mustReference?'PRODUCT_REFERENCE_REQUIRED':'PRODUCT_REFERENCE_MISSING',mustReference?'error':'warning',
        '商品「'+s.name+'」未绑定实物身份参考，不能核实具体商品外观。',
        mustReference?'提供用户有权使用且可访问的实物 HTTPS 图片或会话附件，启用图片全参考并绑定到主体及每个相关生成段；不能擅自降级。':'可按已知外观制作 AI 创意示意；优先建议用户提供实拍整果、切面或商品细节参考。',shotIds);
    }
    return {subjectId:s.id,name:s.name,basis:s.basis,referenceBound:s.basis==='reference',sourceDeclared:s.basis==='reference'&&s.referenceIds.every(confirmed),referenceScopes,profilePresent:!!s.productFidelity};
  });
  const usedLocations=new Set(shots.map(s=>s.locationId));
  const locations=bible.locations.filter(l=>usedLocations.has(l.id)).map(l=>{
    const shotIds=shots.filter(s=>s.locationId===l.id).map(s=>s.id);
    if(l.basis==='reference'&&l.referenceIds.some(id=>!confirmed(id)))add('SCENE_REFERENCE_SOURCE_UNCONFIRMED','error','场景「'+l.name+'」参考未经用户提供或确认。','地域氛围图不能当实际产地参考；使用确实提供/确认的对应场景，或声明创意示意。',shotIds);
    if(l.basis==='reference'&&l.referenceIds.some(id=>scope(id)!=='scene'))add('SCENE_REFERENCE_SCOPE_MISSING','error','真实场景参考未声明为场景范围。','只用可见对应地域/生产空间的已确认场景图片。',shotIds);
    if(!l.basis)add('PRODUCT_SCENE_BASIS_MISSING','error','商品宣传场景「'+l.name+'」未声明设计依据。','标明场景来自用户描述、已绑定参考图或创意示意；缺少事实时使用中性环境，不虚构真实产地。',shotIds);
    return {locationId:l.id,name:l.name,basis:l.basis??null,referenceBound:l.basis==='reference',sourceDeclared:l.basis==='reference'&&l.referenceIds.every(confirmed)};
  });
  return {mode:strict?'reference_required':'creative_allowed',products:summaries,locations,
    notice:(summaries.every(s=>s.referenceBound&&s.sourceDeclared)?'商品参考已绑定，来源已声明。':'部分商品未绑定或未声明实物参考来源，商品外观为 AI 设计示意，不能作为实物依据。')+
      (summaries.some(s=>s.referenceScopes.includes('product_interior')&&!s.referenceScopes.some(x=>x==='product_exterior'||x==='product_full'))?'部分商品仅有切面参考，整品外观未获图片依据。':'')+
      (locations.every(l=>l.basis&&l.basis!=='creative_design')?'场景依据已声明。':'场景含创意示意或未声明依据。')+
      '参考真实性、实际模型还原度仍未验证，生成画面不是实拍，不能作为实际产地或品质证明。'};
}
