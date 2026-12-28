// Creative heuristics, never a product catalogue or evidence of factual attributes.
const industries=[
  ['beauty','美妆香氛',/香水|口红|护肤|精华液|面霜|化妆品|粉底|香氛|防晒霜|perfume|cosmetic/iu,'以经核实的包装轮廓、真实质地和取用方式构成视觉事件；细腻高光与分层色域。未证实的成分、功效及肌肤改善不得表现为事实。'],
  ['jewelry','珠宝腕表',/珠宝|首饰|钻戒|项链|手镯|腕表|手表|戒指|jewelry|watch/iu,'保持实物比例、镶嵌与结构；用精确轮廓光、反射变化、局部尺度递进，避免虚构宝石材质、刻字或机芯。'],
  ['automotive','汽车交通',/汽车|轿车|跑车|越野车|摩托车|电动车|轮胎|car\b|automotive/iu,'优先锁定车型轮廓、灯组及轮毂真实结构；用轨迹、空间尺度与反射流动表达动态，不虚构性能、碰撞或驾驶辅助能力。'],
  ['electronics','消费电子',/手机|耳机|音箱|电脑|相机|键盘|显卡|平板|智能设备|充电器|smartphone|headphone|laptop/iu,'以结构轮廓、真实接口及实际交互为锚；精确几何、分层空间或界面光线，禁止虚构内部组件、规格、界面与功能。'],
  ['beverage','饮品',/饮料|茶饮|咖啡|果汁|矿泉水|汽水|牛奶|奶茶|瓶装水|beverage|coffee/iu,'围绕已知液体颜色、透明度、包装和饮用状态建立流体节奏；气泡、冰块、飞溅须与实际品类及物理相容。'],
  ['sports','运动户外',/运动鞋|跑鞋|球鞋|登山鞋|运动服|球拍|自行车|帐篷|滑雪板|运动装备|sneaker/iu,'保持结构与接触动作，以真实弯折、材质和空间速度建立可见变化；未核实的缓震、耐久及测试结果不作性能证明。'],
  ['home','家居生活',/沙发|家具|床垫|台灯|餐具|厨具|家电|收纳|椅子|水杯|家具|furniture/iu,'建立真实尺度参照与材质关系，用自然接触、结构变化和可见使用状态表达价值；不虚构尺寸、材料与工作能力。'],
  ['industrial','工业制造',/工业|机床|机械|机器人|轴承|泵阀|电机|设备|传感器|industrial/iu,'以真实可核实的结构、运动边界及使用状态为主，拆解只展示有依据部件；严禁虚构技术参数与内部结构。'],
  ['produce','农产鲜果',/水果|鲜果|苹果|车厘子|樱桃|蜜瓜|哈密瓜|人参果|白兰瓜|金红宝|葡萄|西瓜|梨|桃|草莓|橙|柑|柚|蓝莓|蔬菜|农产|fruit/iu,'先核对该品种真实外形、果皮、果梗、内部颜色及质地；用符合重力的滚动、切分或真实形态尺度形成创意，未知内部不展示；避免塑料反光、通用果型、虚构产地。'],
  ['food','食品餐饮',/食品|羊肉|牛肉|面包|蛋糕|巧克力|饼干|零食|米饭|面条|菜肴|food/iu,'以可食用真实状态、组织质地与合理动作设计动态；流体、蒸汽、碎屑需符合食物状态，不虚构配料、营养或口味证据。'],
];
export function recommendCgiIndustry(request){
  const matched=industries.filter(([, ,pattern])=>pattern.test(request.subject));
  // Multiple distinct matches or broad names are not collapsed into a guess.
  const fallback=request.scene==='agriculture'?'produce':request.scene==='food'?'food':null;
  const value=matched.length===1?matched[0]:matched.length===0&&fallback?industries.find(x=>x[0]===fallback):null;
  return {id:value?.[0]??'general',label:value?.[1]??'通用商品（品类待核对）',guidance:value?.[3]??'由当前实物可见特征、使用状态和用户事实推导创意，先确认未知材质与结构；不套用其他商品模板。',
    basis:matched.length===1?'subject_keyword':value?'scene_hint':'unclassified',notice:'行业视觉建议仅为创意启发，不是识别结果、商品事实、品牌或规格依据；实物参考与用户约束优先。'};
}
