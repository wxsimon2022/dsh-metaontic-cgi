import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {createStore} from '../src/businesses/video/store.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {exampleStory} from './fixtures/storyboard.mjs';

// Synthetic user-described 10s fresh-fruit ad. No real photo URL or verified
// origin claims, no real video generation. The URLs below are test placeholders.
function fruit(){
  const s=exampleStory({durationSeconds:10,scene:'agriculture',subject:'人参果',goal:'展示果实自然质感与用户描述的温室种植环境',facts:['用户描述：温室种植，淡奶黄色果皮有不规则紫纹']});
  const {visualBible:b,shots,editorial}=s.storyboard;
  b.subjects[0]={...b.subjects[0],name:'人参果',appearance:'淡奶黄色果皮与自然紫纹',basis:'user_description',
    lockedDetails:'自然果形及紫纹分布一致；不虚构品种、包装与认证',knowledge:{identityKind:'specific',status:'grounded',facts:[{aspect:'exterior',statement:'淡奶黄色果皮有不规则紫纹',basis:'user',evidence:'用户描述：温室种植，淡奶黄色果皮有不规则紫纹'}],unknowns:['内部切面']},productFidelity:{form:'自然椭圆及近圆轮廓，个体有细微差异，不像带深棱的南瓜',surface:'不规则紫纹、细微不均匀色泽、自然果皮纹理',material:'果皮柔和反光，不似蜡或塑料，不默认喷满水珠',interior:'用户未提供切面依据，本片不拍内部或剖切动作',continuity:'枝头与展示台均为同类果实，保持品类外形；采摘至摆放可合理时间省略',avoid:'不生成模具般深棱、玻璃般反光、虚构切面或夸张汁水'}};
  b.locations[0]={...b.locations[0],name:'温室',basis:'user_description',description:'用户描述的人参果温室，枝叶遮映果实',lockedDetails:'仅表现温室内的果实和枝叶，不虚构露天玉米田或具体地标'};
  s.creative.treatment={coreMessage:'看见人参果的自然质感',hook:'成熟果实挂在枝叶间',development:'靠近观察自然紫纹和果皮',ending:'完整果实的商品主视觉',visualStyle:'自然散射侧光，保留纹理',soundDesign:'无原生音频'};
  editorial.visualMotif='自然紫纹与果实轮廓';
  b.style={mood:'真实果品摄影',palette:'奶黄、淡紫、叶绿',lighting:'温室柔和散射光',texture:'自然果皮纹理'};
  for(const [i,shot] of shots.entries()){
    shot.startMs=[0,3000,6500][i];shot.endMs=[3000,6500,10000][i];shot.subjectIds=['melon'];
    shot.action=['枝叶轻动露出枝头果实','近景观察不规则紫纹与表面纹理','几枚完整果实错落摆于台面'][i];
    shot.entryState=['枝叶遮挡部分果实','同类完整果实可见','展示台已放好完整果实'][i];
    shot.exitState=['枝叶露出果实','紫纹细节清晰','完整果实主视觉'][i];
    shot.purpose=['展示温室与果实','展示果皮','商品主视觉'][i];
    shot.beat={roles:[['hook','context'],['evidence'],['payoff']][i],subjectMotion:i===0?'environment':'still',visibleChange:shot.action,viewerEffect:shot.purpose,emotion:'自然亲切',physicalGuard:'保持自然果皮与形态，不生成切面',...(i?{holdReason:'留时间辨认实际果形和表面'}:{})};
    if(i)shot.transitionDetail=i===1?'由枝头果实切向同类完整果实的表面纹理':'从果皮细节切换到已摆放的同类完整果实，省略采摘过程';
    shot.camera={size:['medium_close','macro','close'][i],angle:'eye_level',movement:i===1?'static':'push_in',path:i===1?'固定机位':'短距离缓慢推进',composition:'果实居中，背景自然虚化',focus:'果实轮廓或表面纹理'};
  }
  return s;
}
const cfg=(referenceImages=false)=>resolveConfig({apiKey:'mock-product-test',referenceImages},{});
const compile=(s,referenceImages=false)=>compileDirectorSource(s,cfg(referenceImages).route);
const codes=r=>r.spec.quality.issues.filter(i=>i.severity==='error').map(i=>i.code);
function bind(s){
  s.storyboard.references=[
    {id:'fruitPhoto',kind:'image',role:'reference_image',source:'user_confirmed',scope:'product_exterior',url:'https://mock.example.test/fruit.png'},
    {id:'greenhousePhoto',kind:'image',role:'reference_image',source:'user_confirmed',scope:'scene',url:'https://mock.example.test/greenhouse.png'},
  ];
  Object.assign(s.storyboard.visualBible.subjects[0],{basis:'reference',referenceIds:['fruitPhoto']});
  Object.assign(s.storyboard.visualBible.locations[0],{basis:'reference',referenceIds:['greenhousePhoto']});
  s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['greenhousePhoto','fruitPhoto']}];
  return s;
}
test('10秒人参果创意示意：默认480p、一次请求、商品形态材质与场景依据均进入真实请求',()=>{
  const s=fruit(),r=compile(s),body=buildBody(r.spec,'seg1',cfg().route);
  assert.deepEqual(codes(r),[]);assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(r.spec.plan.segments.length,1);
  assert.equal(r.spec.quality.productFidelity.products[0].referenceBound,false);
  assert.ok(r.spec.quality.issues.some(i=>i.code==='PRODUCT_REFERENCE_MISSING'&&i.severity==='warning'));
  assert.match(r.spec.quality.productFidelity.notice,/AI 设计示意/);
  for(const p of [/形态与比例/,/不规则紫纹/,/不似蜡或塑料/,/不拍内部/,/跨镜状态与连续性/,/不虚构露天玉米田/,/0–3秒/,/3–6.5秒/,/6.5–10秒/])assert.match(body.content[0].text,p);
  assert.equal(body.content.length,1);assert.doesNotMatch(body.content[0].text,/@图片/);
});
test('缺少商品形态档案或场景来源阻止准备，严格还原不允许文字代替实物参考',async t=>{
  const s=fruit();delete s.storyboard.visualBible.subjects[0].productFidelity;delete s.storyboard.visualBible.locations[0].basis;
  const r=compile(s);assert.ok(codes(r).includes('PRODUCT_PROFILE_MISSING'));assert.ok(codes(r).includes('PRODUCT_SCENE_BASIS_MISSING'));
  const dir=await mkdtemp(join(tmpdir(),'film-product-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const service=createVideoService({store:createStore(dir),configSource:()=>cfg()});
  await assert.rejects(service.prepare({...s,previewDigest:r.digest},'product-owner'),/质量规则未通过/);
  assert.equal((await service.list('product-owner')).length,0);
  const strict=fruit();strict.creative.request.productFidelity='reference_required';
  assert.ok(recommendBrief(strict.creative.request,cfg().route).blockers.some(x=>x.code==='PRODUCT_REFERENCE_UNSUPPORTED'));
  assert.throws(()=>compile(strict),/PRODUCT_REFERENCE_UNSUPPORTED/);
  assert.ok(codes(compile(strict,true)).includes('PRODUCT_REFERENCE_REQUIRED'));
  assert.equal(compile(strict,true).spec.quality.readyForReview,false);
});
test('严格实物参考：素材顺序真实进入请求，场景引用不可替代主体参考，禁止未绑定场景',()=>{
  const s=fruit();s.creative.request.productFidelity='reference_required';bind(s);
  const r=compile(s,true);assert.deepEqual(codes(r),[]);
  const body=buildBody(r.spec,'seg1',cfg(true).route);
  assert.match(body.content[0].text,/@图片1 作为 温室 的真实空间及场景外观参考/);
  assert.match(body.content[0].text,/@图片2 作为 人参果 的身份与外观参考/);
  assert.equal(body.content[1].image_url.url,s.storyboard.references[1].url);
  assert.equal(body.content[2].image_url.url,s.storyboard.references[0].url);
  assert.match(r.spec.quality.productFidelity.notice,/仍未验证/);
  s.storyboard.visualBible.subjects[0].basis='user_description';delete s.storyboard.visualBible.subjects[0].referenceIds;
  assert.ok(codes(compile(s,true)).includes('PRODUCT_REFERENCE_REQUIRED'));
  const missing=bind(fruit());missing.storyboard.groups[0].referenceIds=['fruitPhoto'];
  // Keep the scene photo in another used group to test per-segment enforcement independently.
  missing.storyboard.groups=[
    {id:'a',shotIds:['s1'],referenceIds:['fruitPhoto'],reason:'前镜'},
    {id:'b',shotIds:['s2','s3'],referenceIds:['greenhousePhoto','fruitPhoto'],reason:'后镜'}
  ];
  // Both segments legal at 4+ seconds.
  missing.storyboard.shots[0].endMs=4000;missing.storyboard.shots[1].startMs=4000;
  assert.throws(()=>compile(missing,true),/缺少场景参考/);
});
test('商品模块动态加载、不影响无商品题材；编译拒绝伪造场景参考和非商品档案',()=>{
  for(const scene of ['commercial','product','food','agriculture'])assert.ok(loadRules({scene,task:'storyboard'}).modules.includes('knowledge/product-fidelity.md'));
  assert.ok(!loadRules({scene:'dialogue',task:'storyboard'}).modules.includes('knowledge/product-fidelity.md'));
  const s=fruit();s.storyboard.visualBible.locations[0].basis='reference';
  assert.throws(()=>compile(s,true),/场景依据与参考素材不一致/);
  const bad=fruit();bad.storyboard.visualBible.subjects[0].kind='object';
  assert.throws(()=>compile(bad),/仅用于商品主体/);
});
