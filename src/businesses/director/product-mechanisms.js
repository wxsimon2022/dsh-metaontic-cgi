// Design suggestions, never claims about a named product. Actual selected
// feature must still pass the existing product knowledge and effect contracts.
const mechanism=(id,feature,action,guard)=>({id,feature,action,guard});
const silhouette=mechanism('silhouette_reveal','已确认整体形态','由相同轮廓的遮挡或空间形状完成整体揭示','商品不变形、不复制其他产品');
const surface=mechanism('surface_optics','已确认纹理及反光','真实表面局部高光沿可见轮廓行进，再揭示整品','光线不是商品本体发光');
const structure=mechanism('structure_sequence','已证实可拆卸或使用结构','按真实结构顺序解构、汇聚或展示使用','无内部资料必须保持整品');
const volume=mechanism('volume_motion','已确认整体形态、接触和重量感','真实接触、滚动、停留形成一个受力事件','不凭空破裂变形或出现未确认内部');
const fluid=mechanism('material_feedback','已确认液体/材料或明确外部介质','一个清晰材质运动触发可见反馈','不自造果汁、功效或内部液体');
const motif=mechanism('shape_environment','已确认商品外形','由轮廓提炼原创空间几何并从局部回到整品','空间隐喻不冒充真实地理或结构');
const guidance={produce:[volume,surface,silhouette],food:[surface,volume,fluid],beverage:[fluid,silhouette,surface],beauty:[surface,silhouette,fluid],
  jewelry:[surface,silhouette,motif],electronics:[structure,surface,motif],automotive:[surface,motif,silhouette],sports:[volume,structure,motif],home:[silhouette,structure,surface],
  industrial:[structure,motif,surface],general:[silhouette,surface,motif]};
export function productMechanisms(industry,request){
  const facts=(request.facts??[]).filter(v=>!/未知|不确定|禁止|不要/.test(v));
  const limits=(request.constraints??[]).join(' ');
  const cues=[
    [/纹理|网纹|棱线|光泽|金属|磨砂/,surface,'微距侧光沿真实纹理移动，焦点落在材质边界'],
    [/圆形|圆柱|轮廓|弧形|高桩/,silhouette,'轮廓光沿外缘揭示比例，整品稳定居中'],
    [/可拆|可折叠|开合/,structure,'侧视固定机位，沿真实连接点运动并在限位处停下'],
    [/液体|流动|黏稠/,fluid,'逆光观察液面惯性和回落，保持容器稳定']
  ];
  const blocked=m=>m===volume&&/静止|禁止滚动/.test(limits)||m===fluid&&/禁止液体|不要水花/.test(limits)||m===structure&&/禁止拆解|保持完整/.test(limits);
  const candidates=[];
  for(const [pattern,m,camera] of cues){
    const evidence=facts.find(v=>pattern.test(v));
    if(evidence&&!blocked(m))candidates.push({...m,evidence,camera});
  }
  for(const m of [...(guidance[industry]??guidance.general),surface,silhouette,motif])
    if(!blocked(m)&&!candidates.some(x=>x.id===m.id))candidates.push(m);
  return {subject:request.subject,candidates:candidates.slice(0,3),
    selectionRule:'只在本商品认知档案实际有该可见证据时采用机制；选择一个主事件，不自动执行全部机制、不自动选风格。'};
}
