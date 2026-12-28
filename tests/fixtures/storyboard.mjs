export const exampleStory=(overrides={})=>{
  const camera={size:'extreme_wide',angle:'high',movement:'aerial',path:'航拍从绿洲边缘缓慢向前',composition:'地平线置于上三分线',focus:'清晰表现农田空间层次'};
  return {title:'风里有甜',
    creative:{request:{scene:'agriculture',subject:'民勤白兰瓜',goal:'展示真实产地与果肉',durationSeconds:15,productFidelity:'creative_allowed',ratio:'16:9',generateAudio:false,...overrides},
      treatment:{coreMessage:'绿洲里的白兰瓜',hook:'大漠中的绿洲',development:'从产地到白兰瓜',ending:'产品英雄镜头',visualStyle:'自然暖光、真实摄影',soundDesign:'无原生音频'}},
    storyboard:{
      editorial:{intent:'commercial',visualMotif:'沙丘弧线与圆润瓜果轮廓相互呼应',emotionArc:'从辽阔到亲切再到清甜',rhythm:'balanced',focusSubjectIds:['melon']},
      visualBible:{style:{mood:'真实商业摄影',palette:'浅绿与沙金',lighting:'清晨自然暖光',texture:'清晰果皮与自然地表'},
        subjects:[{id:'melon',kind:'product',name:'白兰瓜',appearance:'淡色果皮，切开露出浅色果肉',lockedDetails:'保持同一果形和外观，不增加虚假包装或认证标识',basis:'creative_design',knowledge:{identityKind:'specific',status:'illustrative',facts:[],unknowns:['实际白兰瓜照片未提供，按用户同意的类型示意设计']},productFidelity:{form:'自然椭圆形瓜果，个体尺寸有差异',surface:'浅色果皮带细小自然纹理，颜色不完全均匀',material:'果皮自然柔和反光，不像塑料外壳',interior:'浅色果肉，仅呈现已知的切面，内部结构不明确时不近拍',continuity:'完整果实与已准备切开的同类果实轮廓和色泽相符',avoid:'不做模具般一致的果型、夸张水滴或虚构品牌'}}],
        locations:[{id:'field',name:'瓜田',basis:'creative_design',description:'沙漠绿洲中的成片瓜田',lockedDetails:'清晨光线方向稳定'},{id:'table',name:'展示台',basis:'creative_design',description:'暖色简洁展示台',lockedDetails:'台面干净，无品牌文字'}]},
      shots:[
        {id:'s1',startMs:0,endMs:3000,purpose:'建立产地',subjectIds:[],locationId:'field',action:'绿洲瓜田缓缓展开，瓜叶在风里微动',camera,transitionIn:'start',beat:{roles:['hook','context'],subjectMotion:'environment',visibleChange:'成片瓜田由远及近，叶片被风吹动',viewerEffect:'看见沙漠与绿洲的空间关系',emotion:'辽阔'},entryState:'远处绿洲进入画面',exitState:'农田铺满画面'},
        {id:'s2',startMs:3000,endMs:9000,purpose:'展示品质',subjectIds:['melon'],locationId:'field',action:'镜头沿瓜叶划向完整果实，吹动的瓜叶露出果皮',beat:{roles:['evidence','development'],subjectMotion:'environment',visibleChange:'风吹瓜叶，遮挡的完整果实逐渐露出',viewerEffect:'果皮纹理清楚可见',emotion:'亲切好奇',physicalGuard:'瓜果保持原形，叶片受风自然摆动，无虚构认证'},camera:{size:'close',angle:'low',movement:'track',path:'水平向右缓慢移动',composition:'果实位于右侧三分点',focus:'果皮纹理',lens:'浅景深倾向'},transitionIn:'cut',transitionDetail:'由铺满画面的瓜田切到同一产地的果实，建立产地与产品联系',entryState:'完整果实位于画面右侧',exitState:'果实近景停留'},
        {id:'s3',startMs:9000,endMs:15000,purpose:'形成记忆点',subjectIds:['melon'],locationId:'table',action:'切开的瓜果与完整瓜果并置',beat:{roles:['payoff'],subjectMotion:'still',visibleChange:'完整果形与切面在同一构图内清楚停留',viewerEffect:'记住瓜果及果肉外观',emotion:'清新满足',physicalGuard:'果肉遵守真实切面结构，果形不变，不出现增添包装',holdReason:'给观众足够时间看清完整果实和果肉'},camera:{size:'medium_close',angle:'eye_level',movement:'push_in',path:'沿展示台中轴缓慢推进',composition:'中轴主视觉',focus:'果肉和果皮质感'},transitionIn:'cut',transitionDetail:'由完整瓜果轮廓匹配展示台上的完整瓜果与切面，转换至品鉴情境',entryState:'展示台已布置果实',exitState:'产品主视觉定格'}
      ],
      references:[]
    }};
};
