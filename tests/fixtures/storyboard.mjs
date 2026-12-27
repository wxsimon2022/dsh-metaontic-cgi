export const exampleStory=(overrides={})=>{
  const camera={size:'extreme_wide',angle:'high',movement:'aerial',path:'航拍从绿洲边缘缓慢向前',composition:'地平线置于上三分线',focus:'清晰表现农田空间层次'};
  return {title:'风里有甜',
    creative:{request:{scene:'agriculture',subject:'民勤白兰瓜',goal:'展示真实产地与果肉',generateAudio:false,...overrides},
      treatment:{coreMessage:'绿洲里的白兰瓜',hook:'大漠中的绿洲',development:'从产地到白兰瓜',ending:'产品英雄镜头',visualStyle:'自然暖光、真实摄影',soundDesign:'无原生音频'}},
    storyboard:{
      visualBible:{style:{mood:'真实商业摄影',palette:'浅绿与沙金',lighting:'清晨自然暖光',texture:'清晰果皮与自然地表'},
        subjects:[{id:'melon',kind:'product',name:'白兰瓜',appearance:'淡色果皮，切开露出浅色果肉',lockedDetails:'保持同一果形和外观，不增加虚假包装或认证标识',basis:'creative_design'}],
        locations:[{id:'field',name:'瓜田',description:'沙漠绿洲中的成片瓜田',lockedDetails:'清晨光线方向稳定'},{id:'table',name:'展示台',description:'暖色简洁展示台',lockedDetails:'台面干净，无品牌文字'}]},
      shots:[
        {id:'s1',startMs:0,endMs:3000,purpose:'建立产地',subjectIds:[],locationId:'field',action:'绿洲瓜田缓缓展开',camera,transitionIn:'start',entryState:'远处绿洲进入画面',exitState:'农田铺满画面'},
        {id:'s2',startMs:3000,endMs:9000,purpose:'展示品质',subjectIds:['melon'],locationId:'field',action:'镜头沿瓜叶划向完整果实',camera:{size:'close',angle:'low',movement:'track',path:'水平向右缓慢移动',composition:'果实位于右侧三分点',focus:'果皮纹理',lens:'浅景深倾向'},transitionIn:'cut',entryState:'完整果实位于画面右侧',exitState:'果实近景停留'},
        {id:'s3',startMs:9000,endMs:15000,purpose:'形成记忆点',subjectIds:['melon'],locationId:'table',action:'切开的瓜果与完整瓜果并置',camera:{size:'medium_close',angle:'eye_level',movement:'push_in',path:'沿展示台中轴缓慢推进',composition:'中轴主视觉',focus:'果肉和果皮质感'},transitionIn:'cut',entryState:'展示台已布置果实',exitState:'产品主视觉定格'}
      ],
      references:[]
    }};
};
