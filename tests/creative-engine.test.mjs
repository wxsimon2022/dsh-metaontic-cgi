import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {exampleStory} from './fixtures/storyboard.mjs';

const cfg=(refs=false)=>resolveConfig({apiKey:'mock-creative-engine-test',referenceImages:refs},{});
const compile=(s,refs=false)=>compileDirectorSource(s,cfg(refs).route);
const codes=r=>r.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code);
// Synthetic regression, NOT a verified cultivar/production reference or real
// advertisement. This fixture tests what the Agent must express in the contract.
function campaign(){
  const s=exampleStory({subject:'民勤金红宝蜜瓜',goal:'生成10秒民勤金红宝蜜瓜的宣传大片',durationSeconds:10,campaignType:'regional_brand',style:'真实摄影',
    facts:['测试假设用户描述：种植在瓜田、黄皮橙红肉；无图片，仅供创意示意']});
  const {visualBible:b,editorial:e}=s.storyboard;
  Object.assign(b.subjects[0],{name:'金红宝蜜瓜',appearance:'依用户描述表现黄皮橙红果肉的品类特征，不猜测未知完整外形或品种细节',basis:'user_description',lockedDetails:'保持用户描述的果皮和果肉颜色，不添加其他品类花纹',knowledge:{identityKind:'specific',status:'grounded',facts:[{aspect:'exterior',statement:'用户描述黄皮橙红肉',basis:'user',evidence:'测试假设用户描述：种植在瓜田、黄皮橙红肉；无图片，仅供创意示意'}],unknowns:['确切外形及网纹']},
    productFidelity:{form:'依用户描述和类型示意设计自然果形，未经参考不锁定精确品种轮廓',surface:'自然黄色果皮，未知纹理不猜测',material:'自然柔和反光不过度磨皮',interior:'已切开果实展示用户描述的橙红果肉，不伪造细部',continuity:'同类果实的外观色泽保持一致，预切状态以切镜表达',avoid:'不因金红宝名称拆字生成红色外壳；无蜡质、无错误品种、无夸张水珠'}});
  b.locations[0]={id:'field',name:'瓜田意象',description:'用户描述的生长环境的创意示意，镜头可见瓜藤及果实',basis:'user_description',contextKind:'production',lockedDetails:'不声称真实地标，不在沙丘摆瓜'};
  b.locations[1]={id:'table',name:'商品展陈',description:'中性自然光台面',basis:'creative_design',contextKind:'neutral',lockedDetails:'不伪造地标与商标'};
  s.creative.treatment={coreMessage:'绿洲里的自然清甜',hook:'瓜田空间尺度',development:'从生长场景到可见果肉',ending:'完整瓜与切面主视觉',visualStyle:'自然现场感而非塑料渲染',soundDesign:'无原生音频'};
  e.visualMotif='从田垄纵深到果肉纹理';e.emotionArc='辽阔、信任、食欲、记忆';
  const [a,bShot,c]=s.storyboard.shots;
  const shot=(base,id,startMs,endMs,purpose,action,subjectIds,locationId,roles,subjectMotion,viewerEffect,entryState,exitState)=>({
    ...structuredClone(base),id,startMs,endMs,purpose,action,subjectIds,locationId,
    transitionIn:startMs?'cut':'start',...(startMs?{transitionDetail:'通过前镜所见瓜果和同一产地主题连接到'+purpose}:{}),entryState,exitState,
    beat:{roles,subjectMotion,visibleChange:action,viewerEffect,emotion:'自然真实',physicalGuard:'保持瓜果与场景依据，不捏造实物特征',...(subjectMotion==='still'?{holdReason:'留出可辨识的观察时间'}:{})},
  });
  s.storyboard.shots=[
    shot(a,'s1',0,2500,'建立空间','远景展示瓜田向纵深延展，叶片微动',[],'field',['hook','context'],'environment','可见种植环境','瓜田远处','完整田垄'),
    shot(bShot,'s2',2500,5000,'产地与果实关系','藤叶自然掩映成熟果实，侧光呈现可见果皮',['melon'],'field',['context','evidence'],'environment','可辨认生长中的蜜瓜','藤叶遮挡部分果实','果实清晰可见'),
    shot(bShot,'s3',5000,7500,'观察果肉','预切果实停留在自然侧光中，呈现已知橙红果肉',['melon'],'table',['evidence'],'still','可看到果肉色泽','切面已摆好','切面可辨认'),
    shot(c,'s4',7500,10000,'最终商品主视觉','完整瓜和预切果实共同构成主视觉，克制推近',['melon'],'table',['payoff'],'still','记住同类果实和切面','商品完整摆放','商品主视觉收束')
  ];
  s.storyboard.campaign={type:'regional_brand',concept:'田垄纵深与果肉切面形成尺度反差，从生长语境进入清甜',differentiation:'让观众先看到种植空间，再看同一品类可见果肉，不把沙丘摆拍当产地证据',
    shift:{fromShotId:'s1',toShotId:'s3',visualChange:'由瓜田环境进入同类完整果实与已准备好的果肉特写'},
    evidence:[{shotId:'s2',kind:'origin_context',observation:'用户描述的瓜果与瓜藤在同一生产环境内，创意示意'},{shotId:'s3',kind:'observable_feature',observation:'展示用户描述的橙红色果肉，不虚构未确认内部细节'}],heroShotId:'s4'};
  return s;
}
test('用户只说宣传大片也触发品牌创意门禁，区域品牌由实际语义选择；普通电商不强制',()=>{
  const s=campaign();
  delete s.creative.request.campaignType;
  assert.equal(recommendBrief(s.creative.request,cfg().route).creativeDirection.type,'brand_film');
  s.creative.request.campaignType='product_ad';
  assert.equal(recommendBrief(s.creative.request,cfg().route).creativeDirection.campaignRequired,true);
  delete s.storyboard.campaign;
  assert.ok(codes(compile(s)).includes('CAMPAIGN_MISSING'));
  assert.equal(recommendBrief(exampleStory({scene:'product',goal:'商品白底电商展示'}).creative.request,cfg().route).creativeDirection.campaignRequired,false);
  assert.ok(loadRules({scene:'agriculture',task:'storyboard'}).modules.includes('knowledge/creative-engine.md'));
  assert.ok(!loadRules({scene:'dialogue',task:'storyboard'}).modules.includes('knowledge/creative-engine.md'));
});
test('10秒地域品牌大片四镜一段：创意、视觉递进、可见证据及主视觉实际编译，480p和身份限制保留',()=>{
  const s=campaign(),r=compile(s),body=buildBody(r.spec,'seg1',cfg().route);
  assert.deepEqual(codes(r),[]);assert.equal(r.spec.quality.campaign.type,'regional_brand');
  assert.equal(r.spec.plan.segments.length,1);assert.equal(body.duration,10);assert.equal(body.resolution,'480p');
  for(const p of [/广告视觉概念/,/本段视觉递进/,/0–2.5秒/,/2.5–5秒/,/5–7.5秒/,/7.5–10秒/,/本镜需可见：用户描述的瓜果/,/本镜为收束主视觉/,/不添加其他品类花纹/])assert.match(body.content[0].text,p);
  assert.equal(body.content.length,1);assert.equal(r.spec.quality.productFidelity.products[0].referenceBound,false);
});
test('沙丘摆拍、同质视觉递进、缺失产品证据或错误主视觉拦截，失败方案不可保存',async t=>{
  const s=campaign();s.storyboard.visualBible.locations[0].contextKind='metaphor';
  const [a,,c]=s.storyboard.shots;c.action=a.action;
  s.storyboard.campaign.evidence=s.storyboard.campaign.evidence.slice(0,1);s.storyboard.campaign.heroShotId='s3';
  const r=compile(s);
  for(const k of ['CAMPAIGN_ORIGIN_UNLINKED','CAMPAIGN_SHIFT_FLAT','CAMPAIGN_PROOF_MISSING','CAMPAIGN_HERO_MISSING'])assert.ok(codes(r).includes(k),k);
  const dir=await mkdtemp(join(tmpdir(),'film-campaign-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const service=createVideoService({store:createStore(dir),configSource:()=>cfg()});
  await assert.rejects(service.prepare({...s,previewDigest:r.digest},'campaign-owner'),/质量规则未通过/);
  assert.equal((await service.list('campaign-owner')).length,0);
  const fake=campaign();fake.storyboard.campaign.heroShotId='fake';assert.throws(()=>compile(fake),/不存在/);
});
test('仅用户确认的对应图片可申报商品身份；未确认图片即使URL合法也不能绑定真实商品/产地',()=>{
  const s=campaign();s.storyboard.references=[
    {id:'fruit',kind:'image',role:'reference_image',scope:'product_exterior',url:'https://mock.example.test/fruit.png',source:'unverified'},
    {id:'field',kind:'image',role:'reference_image',scope:'scene',url:'https://mock.example.test/field.png',source:'unverified'},
  ];
  Object.assign(s.storyboard.visualBible.subjects[0],{basis:'reference',referenceIds:['fruit']});
  Object.assign(s.storyboard.visualBible.locations[0],{basis:'reference',referenceIds:['field']});
  s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3','s4'],referenceIds:['field','fruit']}];
  const bad=compile(s,true);
  assert.ok(codes(bad).includes('PRODUCT_REFERENCE_SOURCE_UNCONFIRMED'));
  assert.ok(codes(bad).includes('SCENE_REFERENCE_SOURCE_UNCONFIRMED'));
  s.storyboard.references[0].source='user_confirmed';s.storyboard.references[1].source='user_provided';
  const good=compile(s,true),body=buildBody(good.spec,'seg1',cfg(true).route);
  assert.deepEqual(codes(good),[]);assert.equal(good.spec.quality.productFidelity.products[0].sourceDeclared,true);
  assert.equal(body.content[1].image_url.url,s.storyboard.references[1].url);
  assert.equal(body.content[2].image_url.url,s.storyboard.references[0].url);
  assert.ok(!Object.hasOwn(body.content[1],'source'));assert.ok(!Object.hasOwn(body.content[1],'scope'));
  s.storyboard.references[0].scope='product_interior';
  const partial=compile(s,true);assert.ok(partial.spec.quality.issues.some(x=>x.code==='PRODUCT_EXTERIOR_UNREFERENCED'));
  assert.match(partial.spec.plan.segments[0].prompt,/@图片2 只保留图中可见切面/);
  s.storyboard.references[0].scope='style';assert.ok(codes(compile(s,true)).includes('PRODUCT_REFERENCE_SCOPE_MISSING'));
  s.storyboard.references[0].scope='product_exterior';
  // An unconfirmed image left only as palette/composition guidance must not be
  // described as a product or real-origin reference.
  s.storyboard.references.push({id:'style',kind:'image',role:'reference_image',url:'https://mock.example.test/style.png',source:'unverified'});
  s.storyboard.groups[0].referenceIds.push('style');
  assert.match(compile(s,true).spec.plan.segments[0].prompt,/@图片3 仅作为本段光色与构图倾向参考，不复制其中的商品身份、产地/);
});
