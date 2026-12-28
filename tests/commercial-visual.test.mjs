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
import {cgiStory,applyMotionFixture} from './fixtures/cgi-story.mjs';

const cfg=()=>resolveConfig({apiKey:'mock-cgi-test'},{}), route=()=>cfg().route;
const user={scene:'agriculture',subject:'天水花牛苹果',origin:'天水',goal:'生成一个10S的天水花牛苹果的宣传大片',durationSeconds:10,ratio:'16:9',generateAudio:false};
const compile=s=>compileDirectorSource(s,route());
const errors=r=>r.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code);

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
 assert.ok(rules.modules.includes('knowledge/commercial-visual.md'));assert.ok(rules.modules.includes('knowledge/cgi-effects.md'));assert.ok(rules.modules.includes('knowledge/product-cgi-idea.md'));
 assert.ok(!loadRules({scene:'agriculture',task:'storyboard',campaignType:'product_intro',visualApproach:'natural'}).modules.includes('knowledge/cgi-effects.md'));
 assert.throws(()=>loadRules({visualApproach:'../../secret'}));
 const tools=makeTools({},{}),r=tools.find(x=>x.name==='cgi_director_rules'),b=tools.find(x=>x.name==='cgi_director_brief'),c=tools.find(x=>x.name==='cgi_director_compile');
 assert.ok(r.parameters.properties.visualApproach.enum.includes('cgi_tvc'));
 assert.ok(b.parameters.properties.visualApproach.enum.includes('cgi_tvc'));
 assert.ok(c.parameters.properties.storyboard.properties.visualDesign.properties.effects);assert.ok(c.parameters.properties.storyboard.properties.visualDesign.properties.productIdea);
});
test('CGI 苹果和非农产品保温杯：四镜一个10秒480p请求；逐镜效果、高潮、留停、真实材质和文字策略实际编译',()=>{
 for(const s of [cgiStory(),cgiStory({scene:'product',subject:'保温杯',origin:null,goal:'10秒保温杯品牌广告大片'})]){
  const r=compile(applyMotionFixture(s)),body=buildBody(r.spec,'seg1',route()),prompt=body.content[0].text;
  assert.deepEqual(errors(r),[],JSON.stringify(r.spec.quality.issues));assert.equal(r.spec.quality.visualDirection.approach,'cgi_tvc');
  assert.equal(r.spec.plan.segments.length,1);assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(body.ratio,'16:9');
  for(const re of [/CGI 商业广告/,/本镜商业主效果：完整产品与虚拟外部光环/,/本镜商业主效果：完整(?:高桩苹果的空间弧线运动|金属保温杯的悬浮扶正)/,/本镜为视觉高潮/,/留停 1.2 秒/,/后期文字安全区/,/实物外观约束/,/不展示未知内部/])assert.match(prompt,re);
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
 const changed=reviseShotSource(r.spec,'s3',{camera:{focus:'悬浮落位和无遮挡主体轮廓'}});
 assert.deepEqual(errors(compile(changed)),[]);
});
test('饮料的流体动效与包装身份保持：不同商品可用不同效果，不强制所有商品水花或拆解',()=>{
 const s=cgiStory({scene:'food',subject:'无品牌饮料罐',origin:null,goal:'生成10秒饮料的CGI广告大片'});
 const p=s.storyboard.visualBible.subjects[0],fact='测试用户描述：绿色铝罐，银色拉环，罐内是淡黄色果汁，无品牌';
 s.creative.request.facts=[fact];p.appearance=fact;p.lockedDetails='保持同一绿色铝罐与拉环，无品牌标记';p.knowledge.facts=[{aspect:'exterior',statement:fact,basis:'user',evidence:fact},{aspect:'interior',statement:'罐内淡黄色果汁',basis:'user',evidence:fact}];p.productFidelity.interior='罐内淡黄果汁按用户描述示意，不拆解罐体';
 const shot=s.storyboard.shots[2];shot.action='外部淡黄液体形成环状弧线，最终在产品周边收束，不遮挡罐身';shot.beat.visibleChange=shot.action;shot.beat.subjectMotion='environment';shot.exitState='液体弧线围绕完整罐身，不遮挡';
 Object.assign(s.storyboard.visualDesign.productIdea,{feature:{aspect:'interior',basis:'known_feature',statement:'罐内淡黄色果汁'},proofShotId:'s3',climaxType:'sensory_reveal',mechanism:'已知淡黄色果汁在完整绿色罐周边形成流体视觉事件',climaxResult:'淡黄真实液体质感在完整罐身周边显露',heroResult:'完整绿色罐和银色拉环清晰、无装饰遮挡'});
 Object.assign(s.storyboard.visualDesign.productionDesign,{art:{surface:'真实液体半透光与绿色铝罐反射分离',lighting:'侧后柔光穿过液体，正面柔光照亮罐身',space:'简洁冷色背景与罐身分离，液体弧线清楚',props:'没有餐具或其他商品'},openingImage:'完整绿色铝罐入镜，银色拉环位于上方清晰可见',peak:{target:'product_medium',start:'完整绿色罐后方出现淡黄液滴',turn:'淡黄果汁形成真实液体弧线，绕至罐身侧方',end:'弧线减速，淡黄色液体与绿色罐身同时可辨'},heroComposition:'绿色完整罐居中，银色拉环无遮挡，背景简洁'});
 s.storyboard.visualDesign.productionDesign.peak.start=shot.entryState;s.storyboard.visualDesign.productionDesign.peak.end=shot.exitState;
 const e=s.storyboard.visualDesign.effects[2];Object.assign(e,{technique:'fluid',element:'外部淡黄果汁弧线',motion:'液体从背景形成环状弧线，减速停留在罐身周边',startState:'液体弧线位于背景',endState:'液体弧线围绕罐身外部',guard:'罐身与拉环保持完整，液体创意不代表罐内物理状态'});
 shot.beat.roles.push('evidence');s.storyboard.campaign.evidence.push({shotId:'s3',kind:'observable_feature',observation:'已知淡黄液体的可见颜色与质感'});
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

test('商品创意契约：旧光环+静态纹理方案不得直接通过，不能把猜测/装饰当卖点',async t=>{
 const missing=cgiStory();delete missing.storyboard.visualDesign.productIdea;
 const legacy=compile(missing);assert.ok(errors(legacy).includes('CGI_PRODUCT_IDEA_MISSING'));
 const dir=await mkdtemp(join(tmpdir(),'cgi-idea-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(dir),configSource:()=>cfg(),clientFactory:()=>{throw Error('不应调用渠道');}});
 await assert.rejects(service.prepare({...missing,previewDigest:legacy.digest},'owner'),/CGI_PRODUCT_IDEA_MISSING/);
 const decorative=cgiStory(),v=decorative.storyboard.visualDesign,shot=decorative.storyboard.shots[2];
 shot.action='完整苹果静置，金色光环在背后形成巨大圆环';shot.beat.subjectMotion='environment';shot.beat.visibleChange=shot.action;shot.exitState='背景圆环发光，苹果位置不变';
 Object.assign(v.effects[2],{technique:'geometric_motion',element:'仅背景的金色光环',motion:'环形光轨逐步拼成圆环',startState:'背景分散光轨',endState:'背景完整发光圆环'});
 Object.assign(v.productIdea,{climaxType:'context_metaphor',mechanism:'光环聚合产生金色高级视觉',climaxResult:'背景形成完整金色光环'});
 assert.ok(errors(compile(decorative)).includes('CGI_IDEA_DECORATIVE_CLIMAX'));
 v.productIdea.climaxType='product_motion';
 assert.ok(errors(compile(decorative)).includes('CGI_IDEA_EFFECT_ONLY'));
 shot.beat.subjectMotion='subject'; // still not a valid pure CGI product event
 assert.ok(errors(compile(decorative)).includes('CGI_IDEA_EFFECT_ONLY'));
 v.productIdea.climaxType='context_metaphor';decorative.creative.request.style='明确希望有几何光环的抽象广告';
 assert.ok(!errors(compile(decorative)).includes('CGI_IDEA_DECORATIVE_CLIMAX'));
 decorative.creative.request.constraints=['不要光环'];
 assert.ok(errors(compile(decorative)).includes('CGI_IDEA_DECORATIVE_CLIMAX'));
 const invented=cgiStory();invented.storyboard.visualDesign.productIdea.feature.statement='未知苹果切面是金色果肉';
 invented.storyboard.visualDesign.productIdea.feature.aspect='interior';invented.storyboard.visualDesign.productIdea.climaxType='interior_reveal';
 assert.ok(errors(compile(invented)).includes('CGI_IDEA_UNGROUNDED'));
 assert.ok(errors(compile(invented)).includes('CGI_IDEA_REVEAL_UNSUPPORTED'));
 const broken=cgiStory();broken.storyboard.visualDesign.productIdea.proofShotId='s1';
 assert.ok(errors(compile(broken)).includes('CGI_IDEA_PROOF_CHAIN'));
 assert.ok(errors(compile(broken)).includes('CGI_IDEA_CAMPAIGN_LINK'));
 const generic=cgiStory();generic.storyboard.visualDesign.productIdea.mechanism='高级感';
 assert.ok(errors(compile(generic)).includes('CGI_IDEA_GENERIC'));
 const falseIllustrative=cgiStory();falseIllustrative.storyboard.visualDesign.productIdea.feature.basis='illustrative';
 assert.ok(errors(compile(falseIllustrative)).includes('CGI_IDEA_ILLUSTRATION_SCOPE'));
 const good=cgiStory(),a=compile(good);assert.deepEqual(errors(a),[]);
 good.storyboard.visualDesign.productIdea.heroResult='真实苹果无遮挡并保留干净上方空间的完整轮廓';
 const b=compile(good);assert.notEqual(a.digest,b.digest);assert.match(b.spec.plan.segments[0].prompt,/最终产品记忆画面：真实苹果无遮挡/);
 assert.throws(()=>reviseShotSource(a.spec,'s2',{action:'更换产品证据'}),/完整重编/);
 assert.equal((await service.list('owner')).length,0);
});

test('模拟已确认外观与切面的民勤蜜瓜：15秒完整创意、一段480P、真实果肉证据与剖切高潮，不复用光环模板',()=>{
 // Test fixture only: not verified facts about a particular Minqin cultivar.
 const s=cgiStory({scene:'food',subject:'民勤蜜瓜',origin:'民勤',goal:'15秒民勤蜜瓜宣传大片'});
 s.creative.request.durationSeconds=15;
 const p=s.storyboard.visualBible.subjects[0],outer='测试用户提供：椭圆瓜体，浅黄底色，细而自然的网纹',inner='测试用户提供：切面橙黄色细腻果肉，中央有籽腔';
 Object.assign(p,{appearance:outer,lockedDetails:'保持用户提供的整果轮廓与自然细网纹；切面严格保持已知果肉和籽腔',knowledge:{identityKind:'specific',status:'grounded',facts:[{aspect:'exterior',statement:outer,basis:'user',evidence:outer},{aspect:'interior',statement:inner,basis:'user',evidence:inner}],unknowns:['糖度、真实口味']},
 productFidelity:{form:'椭圆整果',surface:'自然细网纹，不夸张成编织或浮雕',material:'天然水果表面及果肉质感，不得呈现金属塑料',interior:'橙黄色果肉及中央籽腔，仅按测试用户事实',continuity:'切开前后维持整果外观比例，切面不会复原成完整水果',avoid:'不编造糖度、产地地貌、汁水数量或其他品种'}});
 s.creative.request.facts=[outer,inner];
 s.title='凝聚阳光的甜（创意意象）';
 s.creative.treatment={coreMessage:'通过自然网纹与真实果肉切面展示该蜜瓜',hook:'暖色光中完整瓜体进入空间',development:'天然网纹后精确剖切显露已知果肉与籽腔',ending:'一整一切的主视觉（不同瓜体，不复原）',visualStyle:'暖白自然色、高对比真实果肉质感',soundDesign:'无原生音频'};
 s.storyboard.visualBible.style={mood:'明净鲜食商业视觉',palette:'暖白、蜜瓜浅黄与橙色',lighting:'侧后柔光与清晰反光',texture:'真实植物皮面与湿润切面'};
 s.storyboard.editorial.visualMotif='完整椭圆到剖切空间层次';
 s.storyboard.campaign={type:'brand_film',concept:'从天然网纹转化为真实果肉切面的层次揭示',differentiation:'以实际整果与切面证据形成主视觉，而非光环装饰',shift:{fromShotId:'s1',toShotId:'s3',visualChange:'完整瓜体到真实剖开果肉和籽腔'},evidence:[{shotId:'s2',kind:'observable_feature',observation:outer},{shotId:'s3',kind:'observable_feature',observation:inner}],heroShotId:'s4'};
 const [a,b,c,h]=s.storyboard.shots;
 const update=(shot,startMs,endMs,entryState,action,exitState)=>{Object.assign(shot,{startMs,endMs,entryState,action,exitState});Object.assign(shot.beat,{visibleChange:action,viewerEffect:exitState});};
 update(a,0,3000,'完整蜜瓜于暖白背景侧方','完整蜜瓜沿弧线进入亮处，保持自然椭圆轮廓并减速悬停','同一完整椭圆瓜清楚可辨');a.beat.subjectMotion='subject';
 update(b,3000,6000,'整果自然网纹进入微距','柔光越过自然果皮，展示细而不规则的真实网纹','浅黄底色与细网纹真实可辨');b.transitionDetail='同一完整瓜体表面匹配';
 update(c,6000,12000,'一枚完整蜜瓜悬浮于真实切割平面','完整瓜体沿切面平整分离为两半，显露橙黄色果肉与中央籽腔，切面向镜头展开后减速','两半蜜瓜保持真实内部与切面清楚可见');c.beat.roles.push('evidence');c.beat.subjectMotion='subject';c.transitionDetail='由完整果皮转至同一果实的剖切面';
 update(h,12000,15000,'切开的蜜瓜位于中央','单独一个未切样品与两半切面以稳定构图并列，背景干净','完整和切面蜜瓜均清晰可辨');h.transitionDetail='同一切面状态保留，另一个同类型完整瓜体入构图';h.beat.physicalGuard='切开的瓜不复原，独立未切样品和已切瓜同品类';
 const d=s.storyboard.visualDesign;Object.assign(d,{artDirection:'暖白虚拟摄影棚，真实自然表面、柔光和有层次的果肉色泽',escalation:'完整瓜体空间移动、自然果皮证据、剖切揭示、完整与切面定格',heroHoldMs:1600,
  effects:[{shotId:'s1',technique:'suspension',element:'完整椭圆蜜瓜',motion:'完整果实沿弧线进入光区后悬停',startState:'瓜体位于侧方',endState:'完整瓜体中央悬停',guard:'保持自然真实椭圆及网纹'},
  {shotId:'s2',technique:'material_reveal',element:'真实浅黄网纹表面',motion:'柔光沿果皮移动并显露自然细网纹',startState:'局部表面较暗',endState:'真实细网纹清晰',guard:'不把纹理做成人工编织浮雕'},
  {shotId:'s3',technique:'controlled_disassembly',element:'真实蜜瓜两半与切面',motion:'按明确切面分离，露出已知果肉和籽腔，减速展开',startState:'完整果体于切割平面',endState:'两半切面可见',guard:'只展示已知果肉色泽和籽腔，保持果皮，不夸张汁液'}],
  productIdea:{subjectId:'product',feature:{aspect:'interior',basis:'known_feature',statement:inner},proofShotId:'s3',mechanism:'由天然椭圆瓜体分离揭示其确认果肉和籽腔，真实切面是视觉高潮',climaxType:'interior_reveal',climaxResult:'两半瓜在空中显露橙黄色果肉和真实中央籽腔',heroResult:'一整一切蜜瓜干净构图，真实外皮和断面同时可辨'}});
 d.productionDesign={art:{surface:'浅黄色自然细网纹与橙黄色湿润果肉有不同反光，果皮不过度抛光',lighting:'柔和侧后光划出整瓜轮廓，正面柔光照亮切面与籽腔',space:'暖白虚拟棚有清楚纵深，背景远离切面焦点',props:'只使用独立真实完整样品与切开的同类瓜，不出现餐具或装饰环'},
 openingImage:'暖白背景侧方的完整椭圆蜜瓜沿弧线入镜清楚呈现网纹',
 peak:{target:'product_feature',start:'完整蜜瓜悬浮在计划剖切平面',turn:'同一瓜体沿真实剖面分离，两半露出橙黄色果肉',end:'两半切面向镜头展开，中央籽腔自然清楚'},
 heroComposition:'独立整果位于左侧，已切两半在右前方露出果肉，背景留白不遮挡'};
 d.productionDesign.peak.start=c.entryState;d.productionDesign.peak.end=c.exitState;
 const r=compile(applyMotionFixture(s)),body=buildBody(r.spec,'seg1',route()),prompt=body.content[0].text;
 assert.deepEqual(errors(r),[],JSON.stringify(r.spec.quality.issues));assert.equal(body.duration,15);assert.equal(body.resolution,'480p');assert.equal(r.spec.plan.segments.length,1);
 assert.match(prompt,/商品证据焦点.*橙黄色细腻果肉/);assert.match(prompt,/高潮实际可见目标：两半瓜/);assert.match(prompt,/不把纹理做成人工编织浮雕/);assert.doesNotMatch(prompt,/金色光环|保温杯/);
});

test('产品创意编译只在所属段落执行高潮/收束，画幅由用户选择且不新增请求',()=>{
 const s=cgiStory();s.creative.request.ratio='9:16';s.creative.request.durationSeconds=20;s.creative.request.goal='生成20秒天水花牛苹果宣传大片';
 const shots=s.storyboard.shots;
 for(const shot of shots){shot.startMs*=2;shot.endMs*=2;}
 // Explicit independent segment boundaries for demonstration; same source and product.
 s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2'],referenceIds:[],reason:'独立表面证据段'},{id:'seg2',shotIds:['s3','s4'],referenceIds:[],reason:'独立商品动作及收束段'}];
 const r=compile(s);assert.deepEqual(errors(r),[]);assert.equal(r.spec.ratio,'9:16');assert.equal(r.spec.resolution,'480p');
 const [first,second]=r.spec.plan.segments;assert.equal(r.spec.plan.segments.length,2);
 assert.match(first.prompt,/商品证据焦点/);assert.doesNotMatch(first.prompt,/产品创意机制：|高潮实际可见目标：|最终产品记忆画面：/);
 assert.match(second.prompt,/产品创意机制：/);assert.match(second.prompt,/最终产品记忆画面：/);assert.doesNotMatch(second.prompt,/商品证据焦点/);
});
