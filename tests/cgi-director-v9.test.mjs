import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {assessCommercialGates,layoutRequested} from '../src/businesses/director/commercial-gates.js';
import {interpretVisualChecks,requiredVisualDimensions} from '../src/businesses/director/visual-review.js';
import {resolveConfig,digest} from '../src/providers/seedance/config.js';
import {assessLayoutSamples,width,height} from '../src/businesses/video/layout-probe.js';
import {probeCommercialLayout} from '../src/businesses/video/frame-sampler.js';
import {createAcceptanceService} from '../src/businesses/video/acceptance.js';
const source=()=>applyCreativeLabFixture(cgiStory());
const {route}=resolveConfig({apiKey:'fixture'},{});
const compile=(s,compilerMode='compact')=>compileDirectorSource(s,route,{compilerMode});

test('民勤人参果 15 秒：滚沙丘、装饰飘带和五秒模糊占位不构成卖点',()=>{
  const s=source().storyboard,d=s.visualDesign,times=[0,2000,6000,10000,15000];
  const request={subject:'民勤人参果',constraints:[],goal:'15秒广告'};
  s.shots.forEach((shot,i)=>Object.assign(shot,{startMs:times[i],endMs:times[i+1],
    action:['沙丘静置','人参果沿沙丘滚动','紫色丝带环绕滚动果实','果实静止'][i]}));
  s.shots[3].camera.composition='右侧大面积留白';
  Object.assign(d.productIdea,{feature:{statement:'黄底紫色纵纹'},mechanism:'沿着沙丘滚动',climaxResult:'滚动后停止'});
  const chosen=d.creativeSelection.candidates.find(c=>c.route===d.creativeSelection.selectedRoute);
  Object.assign(chosen,{concept:'商品滚动经过沙丘',feature:d.productIdea.feature});
  Object.assign(d.effects[2],{element:'丝带',motion:'丝带环绕',endState:'丝带飘走'});
  d.motionDesign.events[2].causality.response='光带散去';
  const errors=[];
  const result=assessCommercialGates(s,{request},'produce',(code,severity)=>{assert.equal(severity,'error');errors.push(code);});
  assert.equal(result.metrics.travelMs,8000);
  assert.equal(result.metrics.proofMs,0);
  for(const code of ['SWAPPABLE','PLACEHOLDER','TRAVEL_ONLY','EFFECT_ORPHAN','NO_PROOF','LONG_END','EMPTY_PEAK','FOOD_DETAIL'])
    assert(errors.includes('CGI9_'+code),code);
});

test('V21 排版与生成分离，V20 保持旧输出。真实质量门禁阻止占位及纯位移',()=>{
  const s=source(),d=s.storyboard.visualDesign;
  d.motionDesign.art.typographyZone='右侧预留模糊色块供后期排版';
  const {spec}=compile(s),text=spec.plan.segments[0].prompt;
  assert.equal(spec.compilerVersion,'seedance-storyboard-v21');
  assert.equal(spec.quality.readyForReview,true);
  assert.match(text,/全程满幅/);assert.match(text,/从果实外缘换焦/);
  assert(!text.includes(d.motionDesign.art.typographyZone));
  assert(compile(s,'v20').spec.plan.segments[0].prompt.includes(d.motionDesign.art.typographyZone));
  assert.equal(spec.quality.cgiDirector3.commercial.direction.candidates.find(c=>c.selected).swapTest,'linked');
  s.storyboard.shots[3].camera.composition='左侧果实，右侧模糊占位';
  s.storyboard.shots[1].action='商品沿斜面滚动';
  const q=compile(s).spec.quality;
  assert.equal(q.readyForReview,false);
  assert(q.issues.some(x=>x.code==='CGI9_PLACEHOLDER'&&x.shotIds.includes('s4')));
  assert(q.issues.some(x=>x.code==='CGI9_NO_PROOF'));
});
test('指定分屏与禁用分屏区分，极简只放宽速度，不能绕过商品证据',async()=>{
  const s=source();
  assert(!layoutRequested({goal:'不要分屏'}));
  s.creative.request.constraints=['左右分屏','极简'];
  const {spec}=compile(s);
  assert.doesNotMatch(spec.plan.segments[0].prompt,/全程满幅/);
  assert.equal(await probeCommercialLayout('unused',spec.quality.cgiDirector3.commercial),undefined);
  s.storyboard.shots[1].action='商品旋转';
  assert(compile(s).spec.quality.issues.some(x=>x.code==='CGI9_NO_PROOF'));
});
test('尾镜检测需要连续直边和低细节侧栏，单帧、纯色、正常渐变、无解码器不误报',async()=>{
  const raw=Buffer.alloc(width*height*6);
  const scan=()=>assessLayoutSamples(raw).status;
  assert.equal(scan(),'no_signal');
  for(let i=0;i<raw.length;i++)raw[i]=i%width;
  assert.equal(scan(),'no_signal');
  const panel=i=>{
    for(let y=0;y<height;y++)raw.fill(230,(i*height+y)*width+119,(i*height+y+1)*width);
  };
  panel(5);assert.equal(scan(),'no_signal');
  panel(4);panel(3);
  assert.equal(scan(),'check_panel');assert.equal(assessLayoutSamples(raw).side,'right');
  assert.equal((await probeCommercialLayout('unavailable',{version:9},{env:{METAONTIC_CGI_FFMPEG_PATH:'relative'}})).status,'unavailable');
});
function reviewed(changes={}){
  const {spec,digest:projectDigest}=compile(source());
  const commercial=spec.quality.cgiDirector3.commercial;
  const frames=[['s1',10],['s2',3000],['s3',5100],['s3',7700],['s4',9700]].map(([plannedShotId,timeMs],i)=>({plannedShotId,timeMs,frameId:'f'+i}));
  const receipt={frames,references:[{referenceId:'ref',identityComparable:true}],projectId:'p',segmentId:'seg1',projectDigest,videoHash:'hash'};
  receipt.evidenceId=digest(receipt);
  const checks=Object.keys(requiredVisualDimensions(true)).map(dimension=>({dimension,
    status:'no_issue_seen',observation:'抽样测试观察',frameIds:frames.map(f=>f.frameId),
    ...(dimension==='identity'?{referenceIds:['ref']}:{}),...changes[dimension]}));
  const review=interpretVisualChecks(receipt,checks,{commercial,productIdea:true});
  return {review,receipt,spec,projectDigest};
}
test('八项抽样编辑分：缺证不打分，85 分仍需人工复核，重大问题一票拦截',()=>{
  const minor={status:'issue',severity:'minor'};
  const at=reviewed({product_appeal:minor,action:minor}).review.commercialReview;
  assert.equal(at.items.length,8);assert.equal(at.score,85);assert.equal(at.status,'manual_review');
  assert.equal(reviewed({identity:{status:'uncertain'}}).review.commercialReview.score,null);
  assert.equal(reviewed({artifacts:{frameIds:['f0']}}).review.commercialReview.score,null);
  const major=reviewed({artifacts:{status:'issue',severity:'major'}}).review.commercialReview;
  assert.equal(major.score,95);assert.equal(major.status,'rework');
});
test('验收对多项轻微缺陷累积低于 85 分的原片返回 quality_hold，不发起确认或重拍',async()=>{
  const minor={status:'issue',severity:'minor'};
  const {review,receipt,spec,projectDigest}=reviewed({product_appeal:minor,story:minor});
  const job={state:'succeeded',videoUrl:'fixture',localPath:'fixture',bytes:100,visualEvidence:receipt,
    visualReview:{...review,evidenceId:receipt.evidenceId}};
  const store={lock:(_,fn)=>fn(),read:()=>({id:'p',jobs:{seg1:job},spec,digest:projectDigest,route}),
    outputPath:()=>job.localPath,hasOutput:()=>true};
  const accept=createAcceptanceService({store,ask:()=>assert.fail(),fingerprint:async()=>'hash',inspect:async()=>({status:'match'})});
  const result=await accept({action:'review',projectId:'p',segmentId:'seg1'},'owner');
  assert.equal(result.commercialReview.score,82.5);assert.equal(result.status,'quality_hold');
});

test('人参果滚动时背景换焦、否定细节和镜头标签均不能作为商品证据',()=>{
  const s=source().storyboard,shot=s.shots[1];
  s.visualDesign.productIdea.feature.statement='黄底紫色纵纹';
  s.shots[0].action='果实静置';
  const assess=action=>{
    shot.action=action;
    const codes=[];
    const {metrics}=assessCommercialGates(s,{request:{subject:'民勤人参果'}},'produce',code=>codes.push(code));
    return {codes,metrics};
  };
  for(const text of ['背景逐渐清晰','对焦远处沙丘','不展示果皮纹理','背景纹理逐渐清晰','微距呈现']){
    const {codes,metrics}=assess('果实沿沙坡滚动，'+text);
    assert(codes.includes('CGI9_NO_PROOF'),text);
    assert.equal(metrics.proofMs,0);assert.equal(metrics.travelMs,3000);
  }
  assert.equal(assess('人参果滚动，墨紫纵纹随果身旋转依次进入光束，每条纹路由暗到亮').metrics.proofMs,3000);
  assert.equal(assess('果实沿沙坡滚动，露出果皮上的紫色纵纹').metrics.proofMs,3000);
  for(const text of ['背景逐渐清晰','紫色纵纹的果实沿沙坡滚动','人参果沿沙坡滚动时背景纹理清晰'])
    assert.equal(assess(text).metrics.proofMs,0,text);
});
test('人参果尾镜渐变占位被拦截，自然留白保留满幅保护，否定只作用于对应要求',()=>{
  for(const goal of ['右侧留白供后期排字','避免分屏，右侧不要留白','不要分屏但要留白','禁止左右分屏','右侧模糊色块'])assert(!layoutRequested({goal}),goal);
  for(const goal of ['不要水滴但要分屏','不要水滴，左右分栏','split-screen'])assert(layoutRequested({goal}),goal);
  const s=source();
  s.creative.request.constraints=['右侧留白供后期排字'];
  s.storyboard.visualDesign.motionDesign.art.graphicSpace='纯摄影暗场，满幅纹理逐渐让位于居中整果的大面积留白。';
  s.storyboard.shots[3].camera.composition='右侧自然留白，沙丘延伸至画面边缘';
  const {spec}=compile(s);
  assert(spec.quality.readyForReview);
  assert.match(spec.plan.segments[0].prompt,/全程满幅/);
  s.storyboard.shots[3].camera.composition='右侧约38%为干净暖紫金渐变留白，远丘柔焦。';
  const q=compile(s).spec.quality;
  assert(!q.readyForReview);assert(q.issues.some(i=>i.code==='CGI9_PLACEHOLDER'));
});

test('具体元素允许短名称，通用占位和模糊轨迹仍拦截',()=>{
  const s=source(),e=s.storyboard.visualDesign.motionDesign.events[0];
  const invalid=()=>compile(s).spec.quality.issues.some(i=>i.code==='MOTION_EVENT_GENERIC');
  e.element='金沙绸带';assert(!invalid());
  e.element='光效';assert(invalid());
  e.element='金沙绸带';e.trajectory='飘动';assert(invalid());
});
test('五秒尾镜含商品揭晓时按实际留停检查，纯后撤和超长留停仍拦截',()=>{
  const s=source().storyboard,d=s.visualDesign,h=s.shots.at(-1),e=d.motionDesign.events.at(-1);
  h.startMs=s.shots.at(-2).endMs=10000;h.endMs=15000;h.camera.movement='pull_out';
  h.entryState='绸带遮挡果身';h.exitState='果身清晰可见';
  d.climaxShotId=h.id;d.heroHoldMs=2200;
  Object.assign(e,{kind:'reveal',tempo:'burst_release',turnMs:11700,causality:{driver:'绸带掀起',response:h.exitState}});
  const blocked=()=>{
    const errors=[];
    assessCommercialGates(s,{request:{subject:'民勤人参果',constraints:[],goal:'15秒广告'}},'produce',code=>errors.push(code));
    return errors.includes('CGI9_LONG_END');
  };
  assert(!blocked());d.heroHoldMs=3700;assert(blocked());
  d.heroHoldMs=2200;e.kind='hold';assert(blocked());
});

test('同一商品纹理可用镜头动作和可见变化共同证明，背景和纯位移不计入',()=>{
  const s=source().storyboard,shot=s.shots[1];
  s.visualDesign.productIdea.feature.statement='淡金果皮带紫色纵纹';
  const check=(action,visibleChange)=>{
    shot.action=action;shot.beat.visibleChange=visibleChange;
    return assessCommercialGates(s,{request:{subject:'民勤人参果'}},'produce',()=>{}).metrics.proofMs;
  };
  assert.equal(check('紫纹依次接住晨光，淡金果皮留在原位','亮线逐根离面，悬在原有紫纹上方'),3000);
  assert.equal(check('偏光沿果皮纹理掠过','果皮纹理逐渐清晰'),3000);
  assert.equal(check('果实滚动','紫纹逐渐清晰'),0);
  assert.equal(check('果实表面紫纹保持原样','背景纹理逐渐清晰'),0);
  assert.equal(check('紫纹依次接住晨光','不展示紫纹逐渐清晰的过程'),0);
});

test('商品抽帧提示首尾相似和尾部静止，不能冒充商品身份判断',async()=>{
  const {assessProductSamples}=await import('../src/businesses/video/layout-probe.js');
  const raw=Buffer.concat([30,140,90,30,30,30,30,30].map(x=>Buffer.alloc(width*height,x)));
  assert.deepEqual(assessProductSamples(raw),{status:'sampled',sampleCount:8,similarEnds:true,lowChangeTailMs:2000,largeChanges:3});
  assert.deepEqual(assessProductSamples(raw.subarray(1)),{status:'unavailable'});
});
