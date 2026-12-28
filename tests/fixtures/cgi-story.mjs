import {exampleStory} from './storyboard.mjs';
const user={scene:'agriculture',subject:'天水花牛苹果',origin:'天水',goal:'生成一个10S的天水花牛苹果的宣传大片',durationSeconds:10,ratio:'16:9',generateAudio:false};
// Synthetic planning example: product facts are test-provided descriptions,
// not a verified cultivar, real reference media or promise of generated quality.
export function cgiStory({subject='天水花牛苹果',scene='agriculture',origin='天水',goal=user.goal}={}){
 const apple=subject==='天水花牛苹果',p=apple?'苹果':'保温杯';
 const shape=apple?'测试用户描述：深红色、高桩、有可见棱线的苹果；未知切面，不展示切面':'测试用户描述：深蓝圆柱金属保温杯，银色杯口及完整杯盖；未知内部，不拆解';
 const s=exampleStory({...user,subject,scene,goal,...(origin?{origin}:{}),facts:[shape]});
 if(!origin)delete s.creative.request.origin;
 s.title='轮廓之光';
 s.creative.treatment={coreMessage:p+'的形状与质感由光影与几何构图呈现',hook:'产品从虚拟暗场悬浮至中心',development:'可见材质微距后，从局部回到完整商品的立体空间运动',ending:'完整商品与简洁虚拟背景收束',visualStyle:'深红或深蓝主色，金属/果皮真实反光，虚拟摄影棚',soundDesign:'无原生音频'};
 s.storyboard.visualBible={
  style:{mood:'精致高能 CGI 商业视觉',palette:apple?'深红、暖白、金色':'深蓝、冷白、银灰',lighting:'柔和主光和方向清晰的轮廓光',texture:'自然真实微纹理与干净虚拟背景'},
  subjects:[{id:'product',kind:'product',name:subject,appearance:shape,lockedDetails:'只保留用户描述的轮廓、材质与色泽，不造包装或认证',basis:'user_description',knowledge:{identityKind:apple?'specific':'generic',status:'grounded',facts:[{aspect:'exterior',statement:shape,basis:'user',evidence:shape}],unknowns:['确切内部和未展示细节']},productFidelity:{form:'保持已描述轮廓，未知细节不锁定',surface:'自然微纹理，不涂抹材质',material:'反射与主体实际材质一致',interior:'不展示未知内部及切面',continuity:'同一主体颜色轮廓保持，背景可变',avoid:'不变品种、不变材质、不添加品牌'}}],
  locations:[{id:'studio',name:'虚拟商业摄影棚',description:'纯创意 CGI 几何空间，背景沿主体形状展开',lockedDetails:'不冒充产地或实拍环境',contextKind:'neutral',basis:'creative_design'}]};
 const camera=(size,movement,path,focus)=>({size,angle:'eye_level',movement,path,composition:'主体中央，背景运动在边缘，保留视觉呼吸空间',focus});
 const shot=(id,startMs,endMs,roles,action,entryState,exitState,c,transitionDetail,hold=false)=>({
  id,startMs,endMs,purpose:roles.join('、')+' 的具体产品视觉',subjectIds:['product'],locationId:'studio',action,camera:c,transitionIn:startMs?'match_cut':'start',...(startMs?{transitionDetail}:{}),entryState,exitState,
  beat:{roles,subjectMotion:hold?'still':'environment',visibleChange:action,viewerEffect:'观众看到'+exitState,emotion:'由好奇至辨识',physicalGuard:'保持商品所描述轮廓和真实材质，特效只在虚拟背景或主体外部发生',...(hold?{holdReason:'让观众看清最终主视觉'}:{})}});
 s.storyboard.shots=[
  shot('s1',0,2000,['hook'],'虚拟光环从边缘滑入，完整主体悬浮显露并停在中轴','暗红或深蓝空间中仅见主体边缘','完整商品轮廓显露',camera('medium_close','push_in','沿中轴向主体靠近','完整主体')),
  shot('s2',2000,5000,['development','evidence'],'横向光束扫过表面，微距呈现实际用户描述的外观轮廓和光学质感','轮廓边缘进入微距','表面纹理与轮廓细节可见',camera('macro','track','沿主体表面横向移动','材料纹理'),'从前镜轮廓边缘匹配到该边缘微距'),
  shot('s3',5000,8000,['climax','development'],apple?'完整苹果沿弧线掠过不同深度的虚拟平面，露出自然高桩棱线后稳稳落位':'完整金属杯从横向悬浮逐渐扶正，掠过虚拟平面显示连续圆柱轮廓及银色杯口后稳稳落位','从局部真实表面退出至完整悬浮商品','同一商品完整轮廓从不同深度显示后落位',camera('medium_close','pull_out','由真实局部退至完整主体与空间','完整商品轮廓'),'从前镜实际商品表面匹配到完整商品'),
  shot('s4',8000,10000,['payoff'],'完整商品位于中央稳定停留，背景元素退至边缘','同一商品完整落位','主体无遮挡稳定主视觉',camera('full','static','固定机位收束','完整商品'),'承接产品落位，保持同一中央商品轮廓',true)];
 s.storyboard.shots[2].beat.subjectMotion='subject';
 s.storyboard.editorial={intent:'commercial',visualMotif:'主体实际外形在虚拟空间逐步显露',emotionArc:'好奇、质感感知、视觉峰值、稳定收束',rhythm:'energetic',focusSubjectIds:['product']};
 s.storyboard.campaign={type:'brand_film',concept:'商品轮廓从局部纹理进入空间运动，落位时完整辨识',differentiation:'用该商品特定轮廓与真实反光组织运动而非通用水花',shift:{fromShotId:'s1',toShotId:'s3',visualChange:'完整主体到表面细节再到空间动势中完整轮廓'},evidence:[{shotId:'s2',kind:'observable_feature',observation:shape}],heroShotId:'s4'};
 s.storyboard.visualDesign={approach:'cgi_tvc',artDirection:'以主体轮廓为几何母题，深色虚拟摄影棚有纵深，清晰轮廓光及自然真实材质反光',escalation:'虚拟光环渐进揭示主体，微距提供材质证据，完整商品在空间运动中揭示特定轮廓形成高潮，结尾留出主体周围干净区域',climaxShotId:'s3',heroShotId:'s4',heroHoldMs:1200,typography:'post_production',effects:[
 {shotId:'s1',technique:'suspension',element:'完整产品与虚拟外部光环',motion:'光环从画面边缘滑入，完整产品进入中央后减速',startState:'轮廓在暗场外缘',endState:'完整产品位于中轴',guard:'商品整体悬浮是创意意象，不改变实际轮廓或重力功能宣称'},
 {shotId:'s2',technique:'material_reveal',element:'产品表面光束',motion:'柔光沿表面移动揭示原有微纹理',startState:'表面局部暗',endState:'真实可见纹理清晰',guard:'不捏造内部或材料性质'},
 {shotId:'s3',technique:'scale_transition',element:apple?'完整高桩苹果的空间弧线运动':'完整金属保温杯的悬浮扶正',motion:'商品穿过不同深度的虚拟平面，逐步揭示真实轮廓并减速落位',startState:'完整商品悬浮于空间后侧',endState:'同一商品主体清晰稳定落位',guard:'保持所述商品形态、色泽与连续性；空间意象不代表真实物理功能'}],
 productIdea:{subjectId:'product',feature:{aspect:'exterior',basis:'known_feature',statement:shape},proofShotId:'s2',
 mechanism:apple?'用苹果的高桩与棱线引导空间移动，在不同深度揭示完整轮廓':'用圆柱杯身与银色杯口引导从横向悬浮到扶正的空间运动',
 climaxType:'feature_reveal',climaxResult:apple?'真实高桩苹果在空间弧线中露出棱线后落位':'完整保温杯由横向扶正，显示圆柱比例和银色杯口后落位',
 heroResult:apple?'中轴完整苹果、自然果皮微纹理与干净背景':'完整深蓝金属杯及银色杯口无遮挡的静态主视觉'}};
 s.storyboard.visualDesign.productionDesign={
  art:{surface:apple?'自然果皮细微起伏和宽柔高光，避免塑料镜面':'深蓝金属杯身细腻反射，银色口沿保持金属边界',lighting:'侧后宽柔主光划出轮廓，正面低强度补光保留真实暗部',space:'中性虚拟摄影棚纵深，背景虚化压暗，主体与背景光分离',props:'仅保留当前设计的中性几何层次，主体外没有漂浮餐具或无关陈设'},
  openingImage:apple?'完整高桩苹果自暗面进入中央中近景，轮廓先清晰':'完整深蓝金属杯横向进入中近景，银色杯口先显露',
  peak:{target:'product_feature',start:apple?'近景只见同一苹果棱线边缘':'银色杯口与部分深蓝圆柱杯身近景',turn:apple?'空间尺度拉开，完整高桩苹果不同棱线向镜头显现':'主体逐渐扶正，完整圆柱与银色杯口的比例显现',end:apple?'完整立体苹果在中央减速，深红棱线均可辨':'完整保温杯直立，深蓝杯身与银色口沿清晰可辨'},
  heroComposition:apple?'完整深红高桩苹果位于画面中部偏下，边缘无遮挡，上方留干净空间':'完整深蓝杯身与银色杯口在三分构图中可辨，侧侧背景留白'
 };
 const peak=s.storyboard.visualDesign.productionDesign.peak;
 peak.start=s.storyboard.shots[2].entryState;peak.end=s.storyboard.shots[2].exitState;
 applyMotionFixture(s);
 return s;
}


// Synthetic structured motion design for existing planning regression fixtures.
export function applyMotionFixture(s){
 const d=s.storyboard.visualDesign;
 d.motionDesign={art:{motif:'从该产品已有外形边界提取原创弧形图案',graphicSpace:'几何曲面由侧边向中轴推进，统一虚拟色面',depth:'前景单层几何边缘绕开商品，中景真实商品，远处透视色面',typographyZone:'主体上方保留干净区域，后期排版不由模型填写'},
 events:s.storyboard.shots.map((shot,i,all)=>({shotId:shot.id,kind:i===0?'graphic':i===1?'scale':i===all.length-1?'hold':'reveal',carrier:i===0?'graphic':i===1?'feature':'product',element:'可见的'+shot.purpose,trajectory:'沿该镜头规划的运动路径推进：'+shot.camera.path,tempo:i===0?'accelerate':i===all.length-1?'hold':i===1?'steady':'burst_release',midState:shot.beat.visibleChange,...(i?{handoff:{via:'shape',connection:shot.transitionDetail}}:{})}))};
 return s;
}

// Synthetic director-authored candidates, not generated media or fixed runtime
// templates. Product facts in these tests are hypothetical user descriptions.
export function applyCreativeLabFixture(s,{route='geometric_space',alternateRoutes=['luxury_sculpture','surreal_scale'],alternateTechniques=['gravity_motion','ordered_assembly'],concepts,artLock}={}){
 const d=s.storyboard.visualDesign,p=s.storyboard.visualBible.subjects.find(x=>x.id===d.productIdea.subjectId),f=d.productIdea.feature;
 const peak=d.effects.find(x=>x.shotId===d.climaxShotId);
 d.creativeSelection={candidates:[
   {route,feature:structuredClone(f),concept:s.storyboard.campaign.concept,technique:peak.technique},
   ...alternateRoutes.map((r,i)=>({route:r,feature:structuredClone(f),concept:concepts?.[i]??(i===0? p.name+'沿弧面接触滚动并由轮廓柔光揭示':p.name+'以独立整品错落聚合显示真实外形'),technique:alternateTechniques[i]}))
 ],selectedRoute:route,selectionReason:'按当前'+p.name+'的已知视觉特征组织主事件，产品在短片时间内持续可辨，复杂程度可控',
 artLock:artLock??{paletteRule:s.storyboard.visualBible.style.palette+'，保持商品原色',formMotif:s.storyboard.editorial.visualMotif+'，统一画面边界',lightHierarchy:d.productionDesign.art.lighting,depthPlan:d.productionDesign.art.space,materialContrast:d.productionDesign.art.surface+'，背景低反光不抢主体'}};
 for(const [i,e] of d.motionDesign.events.entries()){
   if(e.kind==='hold')continue;
   const shot=s.storyboard.shots[i];
   e.turnMs=shot.startMs+Math.round((shot.endMs-shot.startMs)*.4);
   e.causality={driver:shot.action,response:shot.exitState};
   if(e.shotId===d.climaxShotId)e.midState=d.productionDesign.peak.turn;
 }
 return s;
}
