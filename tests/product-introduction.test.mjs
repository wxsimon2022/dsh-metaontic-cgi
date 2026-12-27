import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {makeTools} from '../src/platform/dsh.js';
import {exampleStory} from './fixtures/storyboard.mjs';

const cfg=()=>resolveConfig({apiKey:'mock-intro-test'}, {});
const route=()=>cfg().route;
const compile=s=>compileDirectorSource(s,route());
const codes=r=>r.spec.quality.issues.filter(i=>i.severity==='error').map(i=>i.code);
const user={scene:'agriculture',subject:'民勤蜜瓜',origin:'民勤',goal:'生成10S的介绍民勤蜜瓜的视频',durationSeconds:10};
const camera={size:'medium_close',angle:'eye_level',movement:'static',path:'固定机位',composition:'主体清晰居中',focus:'核心主体'};
const physicalGuard='仅按明确商品资料及示意范围呈现，不猜未知特征';
function shot(id,startMs,endMs,locationId,subjectIds,purpose,action,roles,viewerEffect,narration){
  return {id,startMs,endMs,locationId,subjectIds,purpose,action,camera,transitionIn:startMs?'cut':'start',
    ...(startMs?{transitionDetail:'承接上镜的同一介绍对象，观察下一项信息'}:{}),
    entryState:'进入'+purpose,exitState:'看清'+viewerEffect,beat:{roles,subjectMotion:'still',visibleChange:action,viewerEffect,emotion:'自然亲切',physicalGuard,holdReason:'给观众看清信息的时间'},...(narration?{narration}:{})};
}
// Synthetic source, not a verified Minqin location, actual cultivar, or AI result.
// No specific melon variety, unknown internal color, texture, or sweetness invented.
function intro(audio=true){
  const s=exampleStory({...user,ratio:'16:9',generateAudio:audio});
  s.title='认识民勤蜜瓜';
  s.creative.treatment={coreMessage:'认识用户指定的民勤蜜瓜类别',hook:'在示意生产环境中识别整瓜',development:'观察瓜果外部，不展示未知切面',ending:'清楚记住完整蜜瓜',visualStyle:'真实自然光，创意示意',soundDesign:audio?'简短普通话画外介绍':'无原生音频'};
  const b=s.storyboard.visualBible;
  b.subjects=[{id:'melon',kind:'product',name:'蜜瓜',appearance:'按明确通用类别呈现整瓜，不指定品种',lockedDetails:'同一通用蜜瓜示意，不猜测具体品种',basis:'creative_design',
    knowledge:{identityKind:'generic',status:'illustrative',facts:[],unknowns:['具体品种、实物外形与切面尚未确认']},
    productFidelity:{form:'自然整瓜类别示意，不锁定具体品种比例',surface:'仅示意自然表面，未知具体纹路',material:'自然不过度抛光',interior:'不展示未知切面',continuity:'同一外形及色泽',avoid:'不冒充特定品种、认证或实物照片'}}];
  b.locations=[{id:'field',name:'民勤蜜瓜生产语境示意',description:'中性瓜田示意，无地点或生产方式认证',lockedDetails:'保持空间关系，不声称真实产地实拍',basis:'creative_design',contextKind:'production'},
    {id:'table',name:'中性商品展陈',description:'简洁自然光台面',lockedDetails:'不加商品包装文字',basis:'creative_design',contextKind:'neutral'}];
  s.storyboard.editorial={intent:'informational',visualMotif:'同一瓜果从环境进入观察',emotionArc:'认识、观察、记住',rhythm:'balanced',focusSubjectIds:['melon']};
  s.storyboard.shots=[
    shot('s1',0,3000,'field',['melon'],'认识来源与主体','示意生产环境内呈现完整瓜',['context','evidence'],'辨认整瓜与生产语境',audio?'这是民勤蜜瓜。':undefined),
    shot('s2',3000,7000,'table',['melon'],'外观信息','固定近景观察同一整瓜外观',['development','evidence'],'看清完整外形',audio?'一起看看它的外观。':undefined),
    shot('s3',7000,10000,'table',['melon'],'记住主体','完整蜜瓜清晰留在构图中央',['payoff'],'记住介绍对象',undefined)
  ];
  s.storyboard.campaign={type:'product_intro',concept:'从来源语境认识完整蜜瓜',differentiation:'提供身份、来源与整果可见信息，不猜测切面',shift:{fromShotId:'s1',toShotId:'s2',visualChange:'从生长语境推进到完整外观细节'},
    evidence:[{shotId:'s1',kind:'origin_context',observation:'民勤蜜瓜的生产语境创意示意，与核心商品同场'},{shotId:'s2',kind:'observable_feature',observation:'可见整瓜外形，不指定未知品种及切面'}],heroShotId:'s3'};
  return s;
}

test('同一商品的六类用户措辞分流，介绍不误判为广告或品牌大片，不新增画幅/费用外的确认项',()=>{
  const cases=[
    [user.goal,'product_intro'],['宣传民勤蜜瓜','product_ad'],['宣传民勤蜜瓜的产地品牌','regional_brand'],['给蜜瓜拍个广告','product_ad'],['展示蜜瓜切开过程','demonstration'],
    ['记录瓜农采摘蜜瓜','documentary'],['做一个蜜瓜带货视频','sales_video'],['不要宣传大片，介绍民勤蜜瓜','product_intro'],['介绍民勤蜜瓜，不要广告','product_intro'],['介绍民勤蜜瓜的宣传视频','product_intro']
  ];
  for(const [goal,want] of cases){
    const b=recommendBrief({...user,goal},route());
    assert.equal(b.creativeDirection.type,want,goal);assert.equal(b.decision.ratio,null);assert.equal(b.decision.resolution,'480p');
    assert.equal(b.decision.durationSeconds,10);assert.equal(b.plannedRequestCount,1);assert.deepEqual(b.blockers.map(x=>x.code),['RATIO_CHOICE_REQUIRED']);
  }
  const b=recommendBrief({...user,campaignType:'product_ad',ratio:'9:16'},route());
  assert.equal(b.creativeDirection.type,'product_intro');assert.equal(b.creativeDirection.strategy.origin,'民勤');assert.deepEqual(b.blockers,[]);
  assert.equal(recommendBrief({scene:'dialogue',subject:'自我介绍',goal:'人物自我介绍'},route()).creativeDirection.type,'standard');
  assert.equal(recommendBrief({scene:'product',subject:'保温杯',goal:'用10S介绍保温杯'},route()).creativeDirection.type,'product_intro');
  const rules=loadRules({scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.0',campaignType:'product_intro'});
  assert.ok(rules.modules.includes('knowledge/product-introduction.md'));
  assert.ok(!loadRules({scene:'product',task:'storyboard',campaignType:'product_ad'}).modules.includes('knowledge/product-introduction.md'));
  assert.throws(()=>loadRules({scene:'product',task:'storyboard',campaignType:'../../secret'}));
});
test('10秒民勤蜜瓜介绍三镜一段，来源、整品信息、短旁白进入真实请求；不新增人物或猜品种',()=>{
  const s=intro(),r=compile(s),body=buildBody(r.spec,'seg1',route());
  assert.deepEqual(codes(r),[]);assert.equal(r.spec.quality.campaign.type,'product_intro');
  assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(r.spec.plan.segments.length,1);
  const p=body.content[0].text;
  for(const re of [/商品介绍的信息目标/,/用户明确的商品来源地：民勤/,/0–3秒/,/3–7秒/,/7–10秒/,/画外旁白（不新增画内说话人，仅朗读原文）：“这是民勤蜜瓜。”/,/不展示未知切面/])assert.match(p,re);
  assert.doesNotMatch(p,/金红宝|白兰瓜|橙红果肉|说话人「/);
  assert.ok(r.spec.quality.issues.some(i=>i.code==='INTRO_ORIGIN_ILLUSTRATED'));
  assert.equal(r.spec.storyboard.visualBible.subjects.length,1);
});
test('反例：切瓜画面包装成介绍仍缺产地与信息门禁；无法准备，无实际POST',async t=>{
  const s=intro(false);
  s.storyboard.shots.forEach(x=>{x.locationId='table';x.action='切开蜜瓜';x.beat.viewerEffect='看见切瓜';});
  s.storyboard.campaign.evidence=s.storyboard.campaign.evidence.filter(e=>e.kind!=='origin_context');
  const r=compile(s);assert.ok(codes(r).includes('INTRO_ORIGIN_MISSING'));assert.ok(codes(r).includes('INTRO_INFORMATION_FLAT'));
  const dir=await mkdtemp(join(tmpdir(),'film-intro-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  let posts=0;
  const service=createVideoService({store:createStore(dir),configSource:cfg,clientFactory:()=>({submit:async()=>{posts++;throw Error('not expected');}})});
  await assert.rejects(service.prepare({...s,previewDigest:r.digest},'test-owner'),/质量规则未通过/);
  assert.equal((await service.list('test-owner')).length,0);assert.equal(posts,0);
  const no=intro(false);delete no.storyboard.campaign;assert.ok(codes(compile(no)).includes('CAMPAIGN_MISSING'));
  const wrong=intro(false);wrong.storyboard.campaign.type='product_ad';assert.ok(codes(compile(wrong)).includes('INTRO_MODE_MISMATCH'));
});
test('真实来源地旁白可用于明确中性展陈；无声不硬加旁白，超时与遗漏名称/来源拦截',()=>{
  const silent=intro(false);assert.deepEqual(codes(compile(silent)),[]);assert.doesNotMatch(compile(silent).spec.plan.segments[0].prompt,/画外旁白/);
  silent.storyboard.shots[0].narration='这是民勤蜜瓜。';assert.throws(()=>compile(silent),/无原生音频/);
  const studio=intro();studio.storyboard.shots[0].locationId='table';
  assert.deepEqual(codes(compile(studio)),[]);assert.ok(compile(studio).spec.quality.issues.some(i=>i.code==='INTRO_ORIGIN_AUDIO_ONLY'));
  const long=intro();long.storyboard.shots[0].narration='这是民勤蜜瓜。'.repeat(20);assert.ok(codes(compile(long)).includes('NARRATION_TOO_DENSE'));
  const ambience=intro();ambience.storyboard.shots.forEach(x=>delete x.narration);assert.ok(compile(ambience).spec.quality.issues.some(i=>i.code==='INTRO_NARRATION_NOT_PLANNED'));ambience.creative.request.constraints=['不要旁白'];assert.ok(!compile(ambience).spec.quality.issues.some(i=>i.code==='INTRO_NARRATION_NOT_PLANNED'));
  const generic=intro();generic.storyboard.shots[0].narration='好吃又健康。';generic.storyboard.shots[1].narration='品质优越。';
  const errors=codes(compile(generic));assert.ok(errors.includes('INTRO_NARRATION_IDENTITY'));assert.ok(errors.includes('INTRO_NARRATION_ORIGIN'));
});
test('非农产品介绍使用真实用途和结构，不强制产地、切面或农业场景',()=>{
  const s=intro(false);
  s.creative.request={scene:'product',subject:'保温杯',goal:'介绍保温杯',durationSeconds:10,ratio:'9:16',generateAudio:false};
  s.title='保温杯介绍';s.creative.treatment={coreMessage:'认识保温杯',hook:'完整杯体',development:'观察开合结构',ending:'杯体与盖子',visualStyle:'自然中性光',soundDesign:'无原生音频'};
  s.storyboard.visualBible.subjects=[{id:'cup',kind:'product',name:'保温杯',appearance:'通用杯体与可开合盖子示意',lockedDetails:'不假设品牌、材质或保温性能',basis:'creative_design',knowledge:{identityKind:'generic',status:'illustrative',facts:[],unknowns:['具体功能与材质未确认']},productFidelity:{form:'通用杯体',surface:'中性表面',material:'不指定实际材质',interior:'不展示内部',continuity:'同一杯体',avoid:'不虚构保温性能或品牌'}}];
  s.storyboard.visualBible.locations=[{id:'desk',name:'桌面',description:'中性桌面',lockedDetails:'无品牌',basis:'creative_design',contextKind:'neutral'}];
  s.storyboard.editorial={intent:'informational',focusSubjectIds:['cup'],visualMotif:'从杯体观察杯盖',emotionArc:'认识到理解',rhythm:'balanced'};
  s.storyboard.shots=[shot('a',0,3000,'desk',['cup'],'识别杯体','完整杯体展示',['context'],'认识保温杯'),shot('b',3000,7000,'desk',['cup'],'观察杯盖','观察杯盖外部结构',['evidence'],'看到盖子连接位置'),shot('c',7000,10000,'desk',['cup'],'收束','杯与盖完整构图',['payoff'],'记住杯体')];
  s.storyboard.campaign={type:'product_intro',concept:'认识杯体及盖子',differentiation:'完整外观到可见结构',shift:{fromShotId:'a',toShotId:'b',visualChange:'从完整杯体到盖子局部'},evidence:[{shotId:'b',kind:'observable_feature',observation:'观察实际设计的盖子外部结构'}],heroShotId:'c'};
  const r=compile(s);assert.deepEqual(codes(r),[]);assert.equal(r.spec.ratio,'9:16');assert.doesNotMatch(r.spec.plan.segments[0].prompt,/民勤|蜜瓜|瓜田|商品来源地/);
});
test('DSH 模拟工具原始诉求→画幅选择→编译，返回真实简报意图且默认隐藏执行提示词',async()=>{
  const exec={agent:{session:{id:'intro-test',header:{agentPreset:'metaontic-film-director'}}}};
  let calls=0;
  const ctx={get(name){if(name==='userQuestions')return {ask:async q=>{calls++;return {answers:[{id:q.questions[0].id,selected:['16:9 横屏']}]};}};}};
  const tools=new Map(makeTools(ctx,{}, {configSource:cfg}).map(t=>[t.name,t]));
  const b=await tools.get('film_director_brief').execute(user,exec);
  assert.equal(calls,1);assert.equal(b.creativeDirection.type,'product_intro');assert.equal(b.request.ratio,'16:9');
  const s=intro();s.creative.request={...b.request,generateAudio:true};
  const r=await tools.get('film_director_compile').execute(s,exec);
  assert.equal(r.quality.readyForReview,true);assert.equal(r.canPrepare,true);assert.equal(r.segments.length,1);assert.equal(r.segments[0].prompt,undefined);
  assert.equal(r.storyboard.shots[0].narration,'这是民勤蜜瓜。');
});
