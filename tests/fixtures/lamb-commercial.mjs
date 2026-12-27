// Synthetic regression source inspired by a common product-ad quality failure.
// No footage, real place/brand claims, credentials, or user task data.
const camera=(size,angle,movement,path,composition,focus)=>({size,angle,movement,path,composition,focus});
export function lambStory(){
  return {title:'从风土到餐桌（创意示意）',creative:{
    request:{scene:'food',style:'真实摄影',subject:'带骨羊排',goal:'食材广告，展示从风土意象到实际烹饪成品的可见变化',durationSeconds:15,ratio:'16:9',generateAudio:false},
    treatment:{coreMessage:'从风土到餐桌，一口看得见的焦香',hook:'金色曲线与风中的羊群',development:'羊排材质与真实烹饪过程',ending:'可信的成品英雄镜头',visualStyle:'暖金自然侧光与克制深色棚拍',soundDesign:'无原生音频'}},
    storyboard:{
      editorial:{intent:'commercial',visualMotif:'由自然弧线过渡到羊排轮廓，保持暖金色光线',emotionArc:'好奇、信任、期待、满足',rhythm:'balanced',focusSubjectIds:['lamb']},
      visualBible:{style:{mood:'克制商业摄影',palette:'沙金、奶白、深青',lighting:'自然侧逆暖光',texture:'真实沙粒、羊毛、食材和锅具材质'},
        subjects:[
          {id:'flock',kind:'animal',name:'羊群',appearance:'真实羊群轮廓',lockedDetails:'保持自然行走状态，不指认真实养殖地',basis:'creative_design'},
          {id:'lamb',kind:'product',name:'带骨羊排',appearance:'单块带骨羊排，外形为创意示意，随烹饪呈现合理状态',lockedDetails:'保留同一骨骼与羊排轮廓，不出现虚构品牌或认证',basis:'creative_design',knowledge:{identityKind:'generic',status:'grounded',facts:[{aspect:'material',statement:'带骨羊排具备肉与骨的可见结构',basis:'general'}],unknowns:[]},productFidelity:{form:'单块带骨羊排，保留骨骼及肉块形状',surface:'生肉肌理、脂肪与煎制后的真实焦化层',material:'肉质与脂肪有不同自然反光，熟制时少量油脂',interior:'切面仅展示有依据的实际食材纹理',continuity:'从生肉到合理时间省略的煎制再到盛盘，保留同一骨形，不逆转状态',avoid:'不出现塑料肉、夸张火焰或瞬间魔法熟化'}},
          {id:'cook',kind:'character',name:'厨师',appearance:'只见穿围裙的厨师与双手',lockedDetails:'双手和服装一致，操作自然',basis:'creative_design'}],
        locations:[
          {id:'dune',name:'风土地貌示意',basis:'creative_design',description:'沙丘与远处绿洲的创意景观',lockedDetails:'非真实产地实拍，清晨侧逆光'},
          {id:'kitchen',name:'烹饪台',basis:'creative_design',description:'深色台面、铸铁锅、暖侧光',lockedDetails:'锅具与台面位置一致'},
          {id:'plate',name:'成品展示台',basis:'creative_design',description:'深色陶盘与干净背景',lockedDetails:'暖侧逆光，台面不出现虚假商标'}]},
      shots:[
        {id:'s1',startMs:0,endMs:3000,purpose:'建立风土与自然意象',subjectIds:['flock'],locationId:'dune',action:'羊群沿沙丘与绿洲交界自然走动，风吹起少量沙粒',camera:camera('wide','high','aerial','沿弧线轻缓向前','用沙丘曲线引导视线','羊群轮廓'),transitionIn:'start',entryState:'羊群行走于弧线远端',exitState:'羊群通过弧线中段',beat:{roles:['hook','context'],subjectMotion:'subject',visibleChange:'羊群沿弧线行走，沙粒随风缓慢移动',viewerEffect:'看见自然地域意象与羊群',emotion:'辽阔好奇'}},
        {id:'s2',startMs:3000,endMs:6000,purpose:'呈现食材可见材质',subjectIds:['lamb','cook'],locationId:'kitchen',action:'厨师将带骨羊排轻放到砧板，手离开，显示真实肉质',camera:camera('close','low','track','沿砧板短距离滑移','羊排轮廓占据画面中心','食材切面与脂肪纹理'),transitionIn:'match_cut',transitionDetail:'前镜弧形沙丘轮廓与羊排弧形轮廓匹配，作为风土到食材的创意连接',entryState:'手持羊排靠近砧板',exitState:'羊排稳定放在砧板，手撤离',beat:{roles:['development','evidence'],subjectMotion:'subject',visibleChange:'羊排落到砧板，手离开后切面清晰可见',viewerEffect:'辨认带骨羊排及自然食材纹理',emotion:'信任',physicalGuard:'生食材保持原形和真实湿润肌理，不生成水晶般的水滴、不冒充熟制成品'}},
        {id:'s3',startMs:6000,endMs:11000,purpose:'表现烹饪动作与表面变化',subjectIds:['lamb','cook'],locationId:'kitchen',action:'合理时间省略后，同一羊排已在锅中煎制；厨师用夹子一次翻面，展示已形成焦香色泽的一侧',camera:camera('close','low','push_in','沿锅沿缓慢推近翻面动作','锅具与食材居中','翻面及焦香表面'),transitionIn:'cut',transitionDetail:'砧板上的羊排切至同一羊排已有煎制过程的锅中，明确省略中间烹饪时间',entryState:'同一羊排在锅中已有一侧煎制状态',exitState:'翻面完成，已煎的一面向上，出现自然油脂与热气',beat:{roles:['evidence','climax'],subjectMotion:'subject',visibleChange:'夹子翻转羊排，露出已煎制的一侧，油脂少量析出',viewerEffect:'看见真实烹饪动作与表面焦化',emotion:'食欲期待',physicalGuard:'明确烹饪时间省略；遵守物理接触与翻面轨迹，不瞬间变形或冒出夸张火焰'}},
        {id:'s4',startMs:11000,endMs:15000,purpose:'兑现从食材到成品的记忆点',subjectIds:['lamb'],locationId:'plate',action:'完成烹饪后的羊排盛于陶盘，焦香表面自然泛光，短暂留给观众识别成品',camera:camera('medium_close','eye_level','push_in','沿陶盘中轴短距离推进','完整羊排与盘边形成主视觉','焦香表面和骨骼轮廓'),transitionIn:'cut',transitionDetail:'锅中羊排切到完成烹饪和盛盘后的同一羊排，明确时间省略与食材连续',entryState:'已完成的羊排盛盘',exitState:'成品主视觉稳定留白',beat:{roles:['payoff'],subjectMotion:'still',visibleChange:'完整成品在暖侧光下清晰呈现，保留主视觉',viewerEffect:'记住成品羊排与焦香表面',emotion:'满足',holdReason:'留足成品观察时间并保持主题收束',physicalGuard:'成品外观与前镜烹饪过程及切面相符，不将明显原料纹理当成已烹饪成品；不声称食品安全或真实品牌'}}
      ],references:[]
    }};
}
export function weakLambStory(){
  const s=lambStory(),[a,b,c,d]=s.storyboard.shots;
  a.endMs=5000;b.startMs=5000;b.endMs=8000;c.startMs=8000;c.endMs=12000;d.startMs=12000;
  a.beat.roles=['context'];b.transitionIn='cut';b.transitionDetail='自然衔接';
  b.action='水滴停在生羊排上，相机缓慢移过';b.beat.subjectMotion='still';b.beat.visibleChange='肉面水滴停留';delete b.beat.physicalGuard;
  c.action='羊排在锅中静止，背景火焰摆动';c.entryState='羊排在锅内';c.exitState='羊排在锅内';c.beat.subjectMotion='environment';c.beat.visibleChange='背景火焰变化';delete c.transitionDetail;delete c.beat.physicalGuard;
  d.beat.roles=['atmosphere'];delete d.beat.holdReason;delete d.beat.physicalGuard;
  return s;
}
