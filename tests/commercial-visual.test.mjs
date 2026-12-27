import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {compileDirectorSource,reviseShotSource} from '../src/businesses/director/storyboard.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {makeTools} from '../src/platform/dsh.js';
import {exampleStory} from './fixtures/storyboard.mjs';

const cfg=()=>resolveConfig({apiKey:'mock-cgi-test'},{}), route=()=>cfg().route;
const user={scene:'agriculture',subject:'天水花牛苹果',origin:'天水',goal:'生成一个10S的天水花牛苹果的宣传大片',durationSeconds:10,ratio:'16:9',generateAudio:false};
const compile=s=>compileDirectorSource(s,route());
const errors=r=>r.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code);
// Synthetic planning example: product facts are test-provided descriptions,
// not a verified cultivar, real reference media or promise of generated quality.
function cgiStory({subject='天水花牛苹果',scene='agriculture',origin='天水',goal=user.goal}={}){
 const apple=subject==='天水花牛苹果',p=apple?'苹果':'保温杯';
 const shape=apple?'测试用户描述：深红色、高桩、有可见棱线的苹果；未知切面，不展示切面':'测试用户描述：深蓝圆柱金属保温杯，银色杯口及完整杯盖；未知内部，不拆解';
 const s=exampleStory({...user,subject,scene,goal,...(origin?{origin}:{}),facts:[shape]});
 if(!origin)delete s.creative.request.origin;
 s.title='轮廓之光';
 s.creative.treatment={coreMessage:p+'的形状与质感由光影与几何构图呈现',hook:'产品从虚拟暗场悬浮至中心',development:'可见材质的微距揭示与几何形状匹配',ending:'产品与虚拟几何背景收束',visualStyle:'深红或深蓝主色，金属/果皮真实反光，虚拟摄影棚',soundDesign:'无原生音频'};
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
  shot('s3',5000,8000,['climax','development'],'背景的三层薄几何光环沿主体轮廓从远处展开并聚合向中心，保持商品本身不变','背景几何环远离主体','几何动势集中至主体轮廓',camera('medium_close','pull_out','由局部退至完整主体与背景','几何环与主体'),'从前镜表面棱线的形状匹配背景环形轮廓'),
  shot('s4',8000,10000,['payoff'],'完整商品位于中央稳定停留，背景元素退至边缘','几何环在主体边缘','主体无遮挡稳定主视觉',camera('full','static','固定机位收束','完整商品'),'背景几何环退让，保持同一中央商品轮廓',true)];
 s.storyboard.editorial={intent:'commercial',visualMotif:'主体轮廓沿光影转化为背景几何结构',emotionArc:'好奇、质感感知、视觉峰值、稳定收束',rhythm:'energetic',focusSubjectIds:['product']};
 s.storyboard.campaign={type:'brand_film',concept:'轮廓与虚拟光影产生呼应，凸显原商品',differentiation:'从商品特定轮廓提炼几何动势而非通用水花',shift:{fromShotId:'s1',toShotId:'s3',visualChange:'完整主体到表面细节再到背景轮廓几何聚合'},evidence:[{shotId:'s2',kind:'observable_feature',observation:shape}],heroShotId:'s4'};
 s.storyboard.visualDesign={approach:'cgi_tvc',artDirection:'以主体轮廓为几何母题，深色虚拟摄影棚有纵深，清晰轮廓光及自然真实材质反光',escalation:'虚拟光环渐进揭示主体，微距提供材质证据，三层背景几何环汇聚形成高潮，结尾留出主体周围干净区域',climaxShotId:'s3',heroShotId:'s4',heroHoldMs:1200,typography:'post_production',effects:[
 {shotId:'s1',technique:'suspension',element:'完整产品与虚拟外部光环',motion:'光环从画面边缘滑入，完整产品进入中央后减速',startState:'轮廓在暗场外缘',endState:'完整产品位于中轴',guard:'商品整体悬浮是创意意象，不改变实际轮廓或重力功能宣称'},
 {shotId:'s2',technique:'material_reveal',element:'产品表面光束',motion:'柔光沿表面移动揭示原有微纹理',startState:'表面局部暗',endState:'真实可见纹理清晰',guard:'不捏造内部或材料性质'},
 {shotId:'s3',technique:'geometric_motion',element:'三层背景几何光环',motion:'光环由外向内聚合，背景势能聚至中心但不碰撞主体',startState:'外部几何环分散',endState:'几何环与主体轮廓呼应',guard:'不遮挡、不复制、不改变产品，光环仅为虚拟背景'}]};
 return s;
}

test('明确商品宣传大片及广告默认 CGI，产地名不强制地域实拍；尊重独立地域、介绍和实拍意图',()=>{
 const b=recommendBrief(user,route());assert.equal(b.creativeDirection.type,'brand_film');assert.equal(b.visualDirection.approach,'cgi_tvc');assert.equal(b.visualDirection.commercialDesignRequired,true);
 assert.equal(b.decision.resolution,'480p');assert.equal(b.plannedRequestCount,1);assert.deepEqual(b.blockers,[]);
 assert.equal(recommendBrief({...user,goal:'宣传天水花牛苹果'},route()).visualDirection.approach,'cgi_tvc');
 assert.equal(recommendBrief({...user,goal:'天水花牛苹果产地品牌宣传大片'},route()).visualDirection.approach,'hybrid_tvc');
 assert.equal(recommendBrief({...user,goal:'介绍天水花牛苹果'},route()).visualDirection.approach,'natural');
 assert.equal(recommendBrief({...user,style:'真实摄影'},route()).visualDirection.approach,'natural');
 assert.equal(recommendBrief({...user,campaignType:'regional_brand'},route()).visualDirection.approach,'cgi_tvc');
 assert.equal(recommendBrief({...user,goal:'CGI商品广告大片',visualApproach:'natural'},route()).visualDirection.approach,'cgi_tvc');
 assert.equal(recommendBrief({...user,goal:'CGI广告但不要CGI',visualApproach:'cgi_tvc'},route()).visualDirection.approach,'natural');
 assert.equal(recommendBrief({...user,style:'动态排版'},route()).visualDirection.approach,'motion_graphics');
 assert.equal(recommendBrief(Object.fromEntries(Object.entries(user).filter(([k])=>k!=='ratio')),route()).blockers[0].code,'RATIO_CHOICE_REQUIRED');
 assert.throws(()=>recommendBrief({...user,visualApproach:'../../secret'},route()),/视觉表现类型/);
});
test('按真实视觉决策加载模块，传给 DSH 工具的 schema 支持 CGI 而不增加 Agent',()=>{
 const rules=loadRules({scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.0',campaignType:'brand_film',visualApproach:'cgi_tvc'});
 assert.ok(rules.modules.includes('knowledge/commercial-visual.md'));assert.ok(rules.modules.includes('knowledge/cgi-effects.md'));
 assert.ok(!loadRules({scene:'agriculture',task:'storyboard',campaignType:'product_intro',visualApproach:'natural'}).modules.includes('knowledge/cgi-effects.md'));
 assert.throws(()=>loadRules({visualApproach:'../../secret'}));
 const tools=makeTools({},{}),r=tools.find(x=>x.name==='cgi_director_rules'),b=tools.find(x=>x.name==='cgi_director_brief'),c=tools.find(x=>x.name==='cgi_director_compile');
 assert.ok(r.parameters.properties.visualApproach.enum.includes('cgi_tvc'));
 assert.ok(b.parameters.properties.visualApproach.enum.includes('cgi_tvc'));
 assert.ok(c.parameters.properties.storyboard.properties.visualDesign.properties.effects);
});
test('CGI 苹果和非农产品保温杯：四镜一个10秒480p请求；逐镜效果、高潮、留停、真实材质和文字策略实际编译',()=>{
 for(const s of [cgiStory(),cgiStory({scene:'product',subject:'保温杯',origin:null,goal:'10秒保温杯品牌广告大片'})]){
  const r=compile(s),body=buildBody(r.spec,'seg1',route()),prompt=body.content[0].text;
  assert.deepEqual(errors(r),[],JSON.stringify(r.spec.quality.issues));assert.equal(r.spec.quality.visualDirection.approach,'cgi_tvc');
  assert.equal(r.spec.plan.segments.length,1);assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(body.ratio,'16:9');
  for(const re of [/CGI 商业广告/,/本镜商业主效果：完整产品与虚拟外部光环/,/本镜商业主效果：三层背景几何光环/,/本镜为视觉高潮/,/留停 1.2 秒/,/后期文字安全区/,/实物外观约束/,/不展示未知内部/])assert.match(prompt,re);
  assert.equal(body.content.length,1);assert.equal(body.generate_audio,false);
 }
});
test('普通分镜、假动效、错误高潮与主视觉、伪造镜头ID均拦截；无法准备错误的 CGI 计划',async t=>{
 const src=cgiStory();delete src.storyboard.visualDesign;
 const missing=compile(src);assert.ok(errors(missing).includes('VISUAL_DESIGN_MISSING'));
 const dir=await mkdtemp(join(tmpdir(),'film-cgi-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(dir),configSource:()=>cfg()});
 await assert.rejects(service.prepare({...src,previewDigest:missing.digest},'cgi-owner'),/质量规则未通过/);
 assert.equal((await service.list('cgi-owner')).length,0);
 const bad=cgiStory(),v=bad.storyboard.visualDesign;
 v.climaxShotId='s2';v.heroShotId='s3';v.heroHoldMs=4000;v.effects.forEach(e=>{e.technique='light_reveal';e.endState=e.startState});
 const e=errors(compile(bad));for(const code of ['VISUAL_CLIMAX_MISSING','VISUAL_HERO_MISMATCH','VISUAL_HERO_HOLD','VISUAL_EFFECTS_FLAT','VISUAL_EFFECT_GENERIC'])assert.ok(e.includes(code),code);
 const duplicate=cgiStory();duplicate.storyboard.visualDesign.effects.push(duplicate.storyboard.visualDesign.effects[0]);assert.throws(()=>compile(duplicate),/重复/);
 const fake=cgiStory();fake.storyboard.visualDesign.effects[0].shotId='fake';assert.throws(()=>compile(fake),/不存在/);
});
test('视觉效果实际进入冻结摘要，不能仅换效果文字复用旧方案审核摘要',()=>{
 const src=cgiStory();const a=compile(src);src.storyboard.visualDesign.effects[0].motion='光环从上侧滑入，主体沿纵轴移动至中间';const b=compile(src);
 assert.notEqual(a.digest,b.digest);assert.notEqual(a.spec.plan.segments[0].prompt,b.spec.plan.segments[0].prompt);
});

test('局部改稿不能使 CGI 动效与镜头动作/节拍脱节，完整重新编译仍可修改，纯镜头摄影调整保留',()=>{
 const src=cgiStory(),r=compile(src);
 assert.throws(()=>reviseShotSource(r.spec,'s3',{action:'另一种运动'}),/完整重编/);
 const changed=reviseShotSource(r.spec,'s3',{camera:{focus:'聚合光环和无遮挡主体轮廓'}});
 assert.deepEqual(errors(compile(changed)),[]);
});
test('饮料的流体动效与包装身份保持：不同商品可用不同效果，不强制所有商品水花或拆解',()=>{
 const s=cgiStory({scene:'food',subject:'无品牌饮料罐',origin:null,goal:'生成10秒饮料的CGI广告大片'});
 const p=s.storyboard.visualBible.subjects[0],fact='测试用户描述：绿色铝罐，银色拉环，罐内是淡黄色果汁，无品牌';
 s.creative.request.facts=[fact];p.appearance=fact;p.lockedDetails='保持同一绿色铝罐与拉环，无品牌标记';p.knowledge.facts=[{aspect:'exterior',statement:fact,basis:'user',evidence:fact}];p.productFidelity.interior='罐内淡黄果汁按用户描述示意，不拆解罐体';
 const shot=s.storyboard.shots[2];shot.action='外部淡黄液体形成环状弧线，最终在产品周边收束，不遮挡罐身';shot.beat.visibleChange=shot.action;shot.exitState='液体弧线围绕完整罐身，不遮挡';
 const e=s.storyboard.visualDesign.effects[2];Object.assign(e,{technique:'fluid',element:'外部淡黄果汁弧线',motion:'液体从背景形成环状弧线，减速停留在罐身周边',startState:'液体弧线位于背景',endState:'液体弧线围绕罐身外部',guard:'罐身与拉环保持完整，液体创意不代表罐内物理状态'});
 s.storyboard.campaign.evidence[0].observation=fact;
 const r=compile(s),prompt=buildBody(r.spec,'seg1',route()).content[0].text;
 assert.deepEqual(errors(r),[]);assert.match(prompt,/本镜商业主效果：外部淡黄果汁弧线/);assert.match(prompt,/保持同一绿色铝罐与拉环/);
 assert.doesNotMatch(compile(cgiStory()).spec.plan.segments[0].prompt,/外部淡黄果汁弧线/);
});

test('误放三种同级模块自动无损归位，冻结方案、提示词与正确定义相同；输入不被修改',()=>{
 const canonical=cgiStory(),expected=compile(canonical),s=structuredClone(canonical);
 for(const key of ['editorial','campaign','visualDesign']){
  s.storyboard.visualBible[key]=s.storyboard[key];delete s.storyboard[key];
 }
 const before=structuredClone(s),r=compile(s);
 assert.equal(r.digest,expected.digest);assert.deepEqual(r.spec,expected.spec);
 assert.deepEqual(s,before);assert.equal(r.layoutRepairs.length,3);
 const duplicate=structuredClone(canonical);duplicate.storyboard.visualBible.visualDesign=structuredClone(duplicate.storyboard.visualDesign);
 assert.equal(compile(duplicate).digest,expected.digest);
 const different=structuredClone(duplicate);different.storyboard.visualBible.visualDesign.artDirection='冲突的商业美术';
 assert.throws(()=>compile(different),/storyboard\.visualBible\.visualDesign.*内容冲突/);
 const bad=structuredClone(s);bad.storyboard.visualBible.visualDesign.effects='wrong';
 assert.throws(()=>compile(bad),/storyboard\.visualDesign\.effects/);
});

test('CGI 禁止将普通微距光照当作高潮、长实景慢推当作开场；真实设计通过',()=>{
 const passive=cgiStory(),v=passive.storyboard.visualDesign;
 v.effects.forEach(e=>{e.technique='material_reveal';});
 assert.ok(errors(compile(passive)).includes('VISUAL_EFFECTS_FLAT'));
 assert.ok(errors(compile(passive)).includes('CGI_CLIMAX_TOO_PASSIVE'));
 const late=cgiStory();late.storyboard.visualDesign.effects=late.storyboard.visualDesign.effects.slice(2);
 assert.ok(errors(compile(late)).includes('CGI_HOOK_TOO_LATE'));
 const weakClimax=cgiStory();weakClimax.storyboard.visualDesign.effects[2].technique='light_reveal';
 assert.ok(errors(compile(weakClimax)).includes('CGI_CLIMAX_TOO_PASSIVE'));
 assert.deepEqual(errors(compile(cgiStory())),[]);
 assert.match(compile(cgiStory()).spec.plan.segments[0].prompt,/摄影机运动不能替代效果/);
});

test('误放 CGI 设计仍需通过商业质量门禁',()=>{
 const s=cgiStory();s.storyboard.visualBible.visualDesign=s.storyboard.visualDesign;delete s.storyboard.visualDesign;
 s.storyboard.visualBible.visualDesign.effects[2].technique='material_reveal';
 assert.ok(errors(compile(s)).includes('CGI_CLIMAX_TOO_PASSIVE'));
});
