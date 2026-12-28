import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {CGI_ROUTES} from '../src/businesses/director/cgi-creative-lab.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {cgiStory,applyMotionFixture,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {anchorState} from '../src/businesses/director/motion-design.js';
import {sampleTargets} from '../src/businesses/video/frame-sampler.js';
import {interpretVisualChecks,requiredVisualDimensions} from '../src/businesses/director/visual-review.js';

const route=resolveConfig({apiKey:'test-not-real'},{}).route;
const compile=s=>compileDirectorSource(s,route);
const errors=result=>result.spec.quality.issues.filter(i=>i.severity==='error').map(i=>i.code);
const modern=()=>applyCreativeLabFixture(applyMotionFixture(cgiStory()));
test('商业 CGI brief 提供扩展路线并按题材推荐，不改规格、不影响真实摄影、产品介绍',()=>{
 const brief=recommendBrief({scene:'food',subject:'车厘子',goal:'生成10秒车厘子宣传大片',ratio:'9:16'},route);
 assert.equal(brief.cgiCreativeRoutes.routes.length,8);
 assert.equal(brief.cgiCreativeRoutes.shortlist[0],'sensory_food');
 assert.equal(brief.decision.durationSeconds,10);assert.equal(brief.decision.ratio,'9:16');assert.equal(brief.decision.resolution,'480p');
 const product=recommendBrief({scene:'product',subject:'耳机',goal:'生成10秒耳机广告大片',ratio:'16:9'},route);
 assert.notDeepEqual(product.cgiCreativeRoutes.shortlist,brief.cgiCreativeRoutes.shortlist);
 for(const goal of ['生成10秒商品介绍','生成10秒真实纪录片，纯实拍']){
   const b=recommendBrief({scene:'food',subject:'车厘子',goal,ratio:'16:9'},route);assert.equal(b.cgiCreativeRoutes,undefined);
 }
 const rules=loadRules({scene:'food',task:'storyboard',modelFamily:'seedance-2.0',visualApproach:'cgi_tvc'});
 assert.ok(rules.modules.includes('knowledge/cgi-creative-lab.md'));
 assert.ok(!loadRules({scene:'food',task:'storyboard',modelFamily:'seedance-2.0',visualApproach:'natural'}).modules.includes('knowledge/cgi-creative-lab.md'));
});

test('选定创意、统一美术与明确物理转折真实进入编译，备选不泄漏，10秒单段',()=>{
 const source=modern(),r=compile(source),d=r.spec.storyboard.visualDesign,peak=d.motionDesign.events.find(e=>e.shotId===d.climaxShotId),prompt=r.spec.plan.segments[0].prompt;
 assert.deepEqual(errors(r),[],JSON.stringify(r.spec.quality.issues));
 assert.equal(r.spec.quality.creativeSelection.selectedRoute,'geometric_space');
 assert.equal(r.spec.plan.segments.length,1);assert.equal(r.spec.resolution,'480p');
 assert.match(prompt,/全片美术锁定/);assert.match(prompt,/动作因果/);assert.match(prompt,new RegExp(peak.turnMs/1000+'秒关键转折'));
 assert.ok(prompt.includes(d.creativeSelection.candidates[0].concept));
 for(const c of d.creativeSelection.candidates.slice(1))assert.ok(!prompt.includes(c.concept));
 assert.ok(!prompt.includes(d.creativeSelection.selectionReason));
 assert.equal(anchorState(r.spec.storyboard,r.spec.storyboard.shots[2],'climax').timeMs,peak.turnMs);
 const targets=sampleTargets(10000,source.storyboard.shots,8,{climaxShotId:d.climaxShotId,threePhase:true,climaxTurnMs:peak.turnMs});
 assert.ok(targets.includes(peak.turnMs));assert.ok(targets.some(t=>t>5000&&t<peak.turnMs));assert.ok(targets.some(t=>t>peak.turnMs&&t<8000));
 const changed=modern();changed.storyboard.visualDesign.motionDesign.events[2].turnMs+=200;
 assert.notEqual(compile(changed).digest,r.digest);
});
test('拦截照搬候选、无依据切面/拆解、选中未执行、美术空泛及物理转折冲突',()=>{
 const variants=[
   ['CREATIVE_CANDIDATES_DUPLICATE',s=>{s.candidates[1]=structuredClone(s.candidates[0]);}],
   ['CREATIVE_CANDIDATE_UNGROUNDED',s=>{s.candidates[1].feature.statement='未经提供的别种商品事实';}],
   ['CREATIVE_CANDIDATE_STRUCTURE_UNKNOWN',s=>{s.candidates[1].route='precision_structure';s.candidates[1].technique='controlled_disassembly';}],
   ['CREATIVE_SELECTED_NOT_EXECUTED',s=>{s.selectedRoute='luxury_sculpture';}],
   ['CREATIVE_CANDIDATE_FLUID_UNKNOWN',s=>{s.candidates[1].route='fluid_kinetic';s.candidates[1].technique='fluid';s.candidates[1].concept='水果汁液喷出，展示丰富的未知内容物';}],
   ['CREATIVE_ART_LOCK_GENERIC',s=>{s.artLock.lightHierarchy='高级感';}],
 ];
 for(const [code,mutate] of variants){const s=modern();mutate(s.storyboard.visualDesign.creativeSelection);assert.ok(errors(compile(s)).includes(code),code);}
 const causal=modern();delete causal.storyboard.visualDesign.motionDesign.events[0].causality;
 assert.ok(errors(compile(causal)).includes('CREATIVE_EVENT_CAUSALITY_MISSING'));
 const conflict=modern();conflict.storyboard.visualDesign.motionDesign.events[2].midState='完全不同的转折画面';
 assert.ok(errors(compile(conflict)).includes('CREATIVE_PEAK_TURN_MISMATCH'));
 const invalid=modern();invalid.storyboard.visualDesign.motionDesign.events[2].turnMs=5000;
 assert.throws(()=>compile(invalid),/turnMs/);
 const scope=modern();scope.storyboard.visualDesign.creativeSelection.candidates[0].technique='gravity_motion';
 scope.storyboard.visualDesign.effects[2].technique='gravity_motion';
 assert.ok(errors(compile(scope)).includes('CREATIVE_EFFECT_EVENT_MISMATCH'));
});
test('新生产路径缺少创意筛选不能编译，旧完整源和旧草稿保持兼容',()=>{
 const s=cgiStory(),drafts=createDirectorDrafts(),owner='test';
 const {draftId}=drafts.open({title:s.title},s.creative.request,owner);
 drafts.execute({action:'write',draftId,part:{subject:s.storyboard.visualBible.subjects[0]}},owner);
 assert.throws(()=>drafts.read(draftId,owner,{production:true}),e=>e.issues?.[0].code==='CGI_CREATIVE_SELECTION_REQUIRED');
 assert.equal(compile(s).spec.quality.readyForReview,true);
 const old=drafts.execute({action:'start',title:s.title,creative:s.creative},owner);
 drafts.execute({action:'write',draftId:old.draftId,part:{subject:s.storyboard.visualBible.subjects[0]}},owner);
 assert.doesNotThrow(()=>drafts.read(old.draftId,owner,{production:true}));
});

// Six independent synthetic user-description cases, with distinct routes,
// visible events and surface/material cues. No cultivar/brand is asserted.
const products=[
 {name:'车厘子',scene:'food',route:'sensory_food',technique:'gravity_motion',kind:'gravity',form:'深红带细果梗的圆润完整果实',material:'天然果皮细纹和宽柔反光',peak:'果实沿曲面接触后短促轻弹，保持果梗与自然形状',concept:'用完整果形的接触弹跳带出果梗的方向变化',color:'深红、浅暖灰',alts:['luxury_sculpture','surreal_scale']},
 {name:'民勤金红宝蜜瓜',scene:'agriculture',route:'geometric_space',technique:'scale_transition',kind:'scale',form:'测试用户提供的完整椭圆瓜体与浅色表皮',material:'可见果皮自然纹路与漫反射',peak:'镜头从外皮真实纹路拉至完整椭圆轮廓，瓜体穿过虚拟椭圆空间',concept:'以瓜体外形和真实表皮边缘展开大尺度几何空间',color:'暖沙色、浅灰',alts:['sensory_food','luxury_sculpture']},
 {name:'天水花牛苹果',scene:'agriculture',route:'surreal_scale',technique:'scale_transition',kind:'scale',form:'测试用户提供的深红高桩苹果与可见棱线',material:'自然果皮细微起伏和真实色阶',peak:'完整苹果穿越深浅不同的虚拟棱线平面，清楚显露实际高桩轮廓',concept:'让真实棱线引导空间尺度递进而不改变苹果形状',color:'深红、冷灰',alts:['sensory_food','luxury_sculpture']},
 {name:'无线耳机',scene:'product',route:'precision_structure',technique:'ordered_assembly',kind:'assembly',form:'两枚完整白色耳机及用户提供的可见充电盒',material:'白色哑光壳体与实际可见亮面边缘',peak:'两枚耳机沿各自方向进入已提供的充电盒可见槽位，有序停稳，未拆解内部',concept:'双耳机沿真实槽位关系有序集合，强调成套比例',color:'白色、石墨灰',alts:['geometric_space','luxury_sculpture']},
 {name:'香水瓶',scene:'product',route:'luxury_sculpture',technique:'surface_travel',kind:'reveal',form:'用户描述透明方形玻璃瓶及完整深色瓶盖',material:'玻璃边缘折射与瓶盖哑光反差',peak:'完整方瓶沿展示面短距离滑行并逐渐转正，固定窄幅高光随真实玻璃边缘移动，揭示透明方形轮廓后停稳',concept:'以玻璃折射的移动边界显露方瓶及哑光盖的雕塑质感',color:'深墨色、冷白',alts:['geometric_space','surreal_scale']},
 {name:'运动鞋',scene:'commercial',route:'fluid_kinetic',technique:'gravity_motion',kind:'gravity',form:'用户提供完整灰色鞋型及独立鞋带可见轮廓',material:'鞋面织物纹理与可见橡胶鞋底反差',peak:'整鞋沿创意外部曲面前移并接触展示面，鞋带随动作轻摆，不变形',concept:'让鞋面和鞋带的方向跟随连贯弧线与接触节拍',color:'石灰色、橙色背景',alts:['luxury_sculpture','geometric_space']}
];
function authoredCase(c){
 const s=cgiStory({scene:c.scene,subject:c.name,origin:null,goal:'生成10秒'+c.name+'宣传大片'}),b=s.storyboard,d=b.visualDesign,p=b.visualBible.subjects[0];const fact=c.form+'；'+c.material;
 s.title=c.name+'轮廓创意测试';s.creative.request.facts=[fact];
 s.creative.treatment={coreMessage:c.concept,hook:'完整'+c.name+'从暗处入画',development:c.peak,ending:'同一'+c.name+'清晰停稳',visualStyle:c.color+'，真实光学响应',soundDesign:'无原生音频'};
 Object.assign(p,{name:c.name,appearance:fact,lockedDetails:'保持'+c.form+'，不凭空改变内部或品牌',knowledge:{identityKind:'generic',status:'grounded',facts:[{aspect:'exterior',statement:fact,basis:'user',evidence:fact}],unknowns:['未展示内部与功能']},productFidelity:{form:c.form,surface:c.material,material:c.material,interior:'不展示未确认内部',continuity:'同一'+c.name+'完整外形及各自部件保持',avoid:'不替换商品或添加未知包装'}});
 b.visualBible.style={mood:'根据'+c.name+'设计的原创商业美术',palette:c.color,lighting:'宽柔主光加方向明确的补光，轮廓高光不盖主体',texture:c.material};
 b.visualBible.locations[0].description='原创虚拟摄影棚，以'+c.form+'组织空间深度';
 const [a,e,k,h]=b.shots;
 const set=(sh,act,from,to,motion)=>{Object.assign(sh,{action:act,entryState:from,exitState:to,purpose:'展示'+c.name+'的可见状态'});Object.assign(sh.beat,{subjectMotion:motion,visibleChange:act,viewerEffect:to,physicalGuard:'保持'+c.form+'及自然材质，未知内部不展示'});};
 set(a,'完整'+c.name+'在侧光中沿明确方向入画','暗部仅见'+c.name+'真实外缘','完整'+c.name+'首个轮廓可辨','subject');
 set(e,'摄影机横移揭示'+c.material,'前镜完整商品边缘接到近景','真实可见的'+c.material,'environment');
 set(k,c.peak,'同一'+c.name+'位于视觉事件起点',c.name+'运动完成后的可辨完整姿态','subject');
 set(h,'同一商品保持稳定，虚拟环境退至两侧',k.exitState,'完整'+c.name+'与真实边缘清晰，背景留白','still');
 for(const shot of [e,k,h])shot.transitionDetail='承接前镜'+c.name+'的实际轮廓方向和相同外观';
 b.editorial.visualMotif=c.form+'形成统一空间母题';
 b.campaign={type:'brand_film',concept:c.concept,differentiation:'依据'+c.form+'设计'+c.peak,shift:{fromShotId:a.id,toShotId:k.id,visualChange:c.peak},evidence:[{shotId:e.id,kind:'observable_feature',observation:fact}],heroShotId:h.id};
 d.artDirection=c.color+'，实际商品反光与后景清晰分离';d.escalation=c.peak+'之后完整商品停稳';
 const effect=(sh,technique)=>({shotId:sh.id,technique,element:c.name+'的真实可见外形',motion:sh.action,startState:sh.entryState,endState:sh.exitState,guard:sh.beat.physicalGuard});
 d.effects=[effect(a,'gravity_motion'),effect(e,'material_reveal'),effect(k,c.technique)];
 d.productIdea={subjectId:p.id,feature:{aspect:'exterior',basis:'known_feature',statement:fact},proofShotId:e.id,mechanism:c.concept,climaxType:'feature_reveal',climaxResult:k.exitState,heroResult:h.exitState};
 d.productionDesign={art:{surface:c.material+'，不抛光成统一塑料',lighting:'侧后宽柔主光，正侧补光保留暗部层次',space:'前景商品边缘、中景主体与远处虚拟色面明确分层',props:'仅使用已知商品与中性创意展示面，不设无关装饰'},openingImage:a.exitState,peak:{target:'product_feature',start:k.entryState,turn:c.peak,end:k.exitState},heroComposition:h.exitState};
 applyMotionFixture(s);d.motionDesign.events[0].kind='gravity';d.motionDesign.events[0].carrier='product';d.motionDesign.events[2].kind=c.kind;
 const alternateTechniques=c.technique==='gravity_motion'?['scale_transition','ordered_assembly']:['gravity_motion','ordered_assembly'];
 return applyCreativeLabFixture(s,{route:c.route,alternateRoutes:c.alts,alternateTechniques,concepts:[c.name+'沿另一独立空间路径揭示'+c.form,c.name+'在成组或独立展面上显露'+c.material]});
}
test('六种商品原创路线、真实描述及动态机制跨商品独立，不串品',()=>{
 const chosen=new Set(),prompts=new Set();
 for(const c of products){
   const s=authoredCase(c),r=compile(s),prompt=r.spec.plan.segments[0].prompt;
   assert.deepEqual(errors(r),[],c.name+': '+JSON.stringify(r.spec.quality.issues));
   assert.equal(r.spec.quality.creativeSelection.selectedRoute,c.route);
   assert.equal(r.spec.plan.segments.length,1);
   assert.ok(prompt.includes(c.peak));assert.ok(prompt.includes(c.material));
   for(const other of products.filter(x=>x!==c))assert.ok(!prompt.includes(other.name),c.name+' 串品 '+other.name);
   chosen.add(c.route);prompts.add(prompt);
 }
 assert.equal(chosen.size,6);assert.equal(prompts.size,6);
});

test('实际视觉报告身份重大问题不能被其他美术优点抵消；声音明确未审，不计算虚假总分',()=>{
 const receipt={frames:[{frameId:'a',timeMs:500,plannedShotId:'s1'},{frameId:'b',timeMs:6000,plannedShotId:'s3'}],references:[]};
 const checks=Object.keys(requiredVisualDimensions(true)).map(d=>({dimension:d,status:d==='appearance'?'issue':d==='identity'?'uncertain':'no_issue_seen',...(d==='appearance'?{severity:'major'}:{}),frameIds:['a','b'],observation:'测试抽样可见信息或证据限制'}));
 const r=interpretVisualChecks(receipt,checks,{productIdea:true});
 assert.equal(r.cgiAudit.identityBlocker,true);assert.equal(r.cgiAudit.disposition,'identity_rework_required');
 assert.equal(r.cgiAudit.priorities.at(-1).status,'unassessed');assert.equal(r.cgiAudit.priorities.reduce((n,p)=>n+p.weight,0),100);
 assert.ok(!Object.hasOwn(r.cgiAudit,'score'));assert.equal(r.nextStep,'review_identity_or_story_then_replan');
});
