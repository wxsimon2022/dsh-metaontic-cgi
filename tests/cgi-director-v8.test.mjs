import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {commercialPlan} from '../src/businesses/director/commercial-direction.js';
import {interpretVisualChecks,requiredVisualDimensions} from '../src/businesses/director/visual-review.js';
import {sampleTargets} from '../src/businesses/video/frame-sampler.js';
import {buildBody} from '../src/businesses/video/spec.js';
const cfg=resolveConfig({apiKey:'fixture'},{});
const source=()=>applyCreativeLabFixture(cgiStory());
const compile=(s,compilerMode='compact')=>compileDirectorSource(s,cfg.route,{compilerMode}).spec;

test('15秒车厘子样片节奏回归，慢镜与参考节拍保留用户选择',()=>{
  const s=source(),story=s.storyboard,d=story.visualDesign;
  const times=[0,5700,6500,8200,15000];
  story.shots.forEach((sh,i)=>{
    sh.startMs=times[i];sh.endMs=times[i+1];
    sh.action=['露珠缓慢滑落','水珠离开车厘子','皇冠水花升起','拉远至果盘'][i];
    if(i<3)Object.assign(d.motionDesign.events[i],{turnMs:[3500,6200,7100][i],tempo:'steady'});
  });
  story.shots[3].camera.movement='pull_out';
  const audit=overrides=>{
    const issues=[];
    commercialPlan(story,{request:{subject:'车厘子',goal:'15秒广告',constraints:[],...overrides},decision:{generateAudio:false}},'produce',code=>issues.push(code));
    return issues;
  };
  for(const key of ['LATE_HOOK','EVENT_DRAG','LONG_RELEASE','HERO_RETREAT','FLAT_TEMPO'])assert(audit({}).includes('CGI8_'+key),key);
  for(const opt of [{style:'慢镜头'},{referenceStyleRequired:true}])assert(!audit(opt).includes('CGI8_EVENT_DRAG'));
});
test('商品特征影响创意排序与感官拍法，禁止液体时不优先推荐流体路线',()=>{
  const brief=(subject,facts=[],constraints=[])=>recommendBrief({scene:'product',subject,goal:'商业广告大片',facts,constraints,visualApproach:'cgi_tvc'},cfg.route);
  const cherry=brief('车厘子',['果皮有细小纹理']);
  assert.equal(cherry.cgiCreativeRoutes.shortlist[0],'micro_world');
  assert.match(cherry.qualityProfile.sensory.goal,/食欲/);
  assert.match(brief('汽车').qualityProfile.sensory.goal,/力量/);
  assert.match(brief('面霜').qualityProfile.sensory.goal,/触感/);
  assert(!brief('咖啡',[],['禁止液体']).cgiCreativeRoutes.shortlist.includes('fluid_kinetic'));
});
test('V20 生成正文含商品材质、首尾呼应、高潮声画同步，旧编译对照保留',()=>{
  const s=source();s.creative.request.generateAudio=true;s.creative.treatment.soundDesign='环境声与动作同步';
  const spec=compile(s,'previous'),p=buildBody(spec,'seg1',cfg.route).content[0].text;
  assert.equal(spec.compilerVersion,'seedance-storyboard-v20');
  assert(spec.quality.readyForReview);
  assert.match(p,/母题初现.*\n.*材质：.*蜡塑感/s);
  assert.match(p,/母题回收/);
  const turn=spec.quality.cgiDirector3.commercial.audioTurnMs;
  assert(p.includes(turn/1000+'秒同步转折'));
  for(const [mode,v] of [['v19',19],['v18',18],['v17',17],['legacy',16]]){
    const prior=compile(s,mode);assert.equal(prior.compilerVersion,'seedance-storyboard-v'+v);
    assert.doesNotMatch(prior.plan.segments[0].prompt,/秒同步转折/);
  }
});
test('无音频或只要旁白时不添加声音转折',()=>{
  for(const on of [true,false]){
    const s=source();s.creative.request.generateAudio=on;
    if(on)s.creative.request.constraints=['只要旁白'];
    assert.doesNotMatch(compile(s).plan.segments[0].prompt,/秒同步转折/);
  }
});
test('限六帧优先保留商品证据及高潮前中后帧',()=>{
  const shots=Array.from({length:10},(_,i)=>({id:'s'+i,startMs:i*1000,endMs:(i+1)*1000}));
  const points=sampleTargets(10000,shots,6,{proofShotId:'s2',climaxShotId:'s7',climaxTurnMs:7500,threePhase:true});
  assert.equal(points.length,6);assert(points.includes(2500));assert(points.includes(7500));
  assert(points.some(x=>x>7000&&x<7500));assert(points.some(x=>x>7500&&x<8000));
});
test('引用全部镜头仍需核对正确维度与转折两侧的真实帧',()=>{
  const commercial=compile(source()).quality.cgiDirector3.commercial;
  const frames=[['s1',0],['s2',3000],['s3',5100],['s3',7700],['s4',9700]].map(([plannedShotId,timeMs],i)=>({plannedShotId,timeMs,frameId:'f'+i}));
  const checks=Object.keys(requiredVisualDimensions(true)).map(dimension=>({dimension,status:dimension==='identity'?'uncertain':'no_issue_seen',frameIds:frames.map(f=>f.frameId),observation:'测试观察'}));
  const run=()=>interpretVisualChecks({frames,references:[]},checks,{commercial,productIdea:true});
  assert.equal(run().commercialChecks.length,6);assert(run().commercialChecks.some(x=>x.dimension==='artifacts'&&x.role==='hero'));assert.deepEqual(run().missingShotIds,[]);
  checks.find(c=>c.dimension==='product_appeal').frameIds=['f0'];
  checks.find(c=>c.dimension==='creative_execution').frameIds=['f0','f2'];
  const result=run();assert.equal(result.status,'inconclusive');assert.deepEqual(result.missingShotIds,['s2','s3']);
});
