import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {soundBrief,segmentSound,soundPolicy} from '../src/businesses/director/sound-direction.js';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {createAcceptanceService} from '../src/businesses/video/acceptance.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {buildBody} from '../src/businesses/video/spec.js';
const {route}=resolveConfig({apiKey:'fixture'},{});
function source(...constraints){
  const s=applyCreativeLabFixture(cgiStory());
  Object.assign(s.creative.request,{constraints,generateAudio:true});
  s.creative.treatment.soundDesign='木质拨奏配乐，水滴声';
  s.storyboard.shots[2].sound='水珠轻触果皮，鼓点';
  return s;
}
const compile=(s,compilerMode='compact')=>compileDirectorSource(s,route,{compilerMode});
const audio=s=>buildBody(compile(s).spec,'seg1',route).content[0].text.split('【声音 AUDIO】')[1].split('【执行边界')[0];
test('商品和情绪影响配乐，用户要求优先，V21 可对照',()=>{
  const s=source(),{spec}=compile(s),p=audio(s);
  assert.equal(spec.compilerVersion,'seedance-storyboard-v22');
  assert.equal(spec.quality.readyForReview,true);
  assert.match(p,/木质拨奏.*细节处收薄.*同步转折.*尾镜回收/s);
  assert.ok(p.includes(spec.quality.cgiDirector3.commercial.audioTurnMs/1000+'秒同步转折'));
  assert.notEqual(soundBrief({},'automotive').style,soundBrief({},'produce').style);
  assert.match(audio(source('舒缓爵士配乐')),/爵士风格.*和声舒展/);
  assert.doesNotMatch(audio(source('舒缓爵士配乐')),/木质拨奏/);
  assert.match(audio(source('热血')),/切分脉冲/);
  const prior=compile(s,'previous').spec;
  assert.equal(prior.compilerVersion,'seedance-storyboard-v21');
  assert.doesNotMatch(prior.plan.segments[0].prompt,/尾镜回收/);
});
test('静音、纯配乐、环境声和旁白严格分开',()=>{
  const s=source('全片静音');
  delete s.creative.request.generateAudio;
  assert.equal(recommendBrief(s.creative.request,route).decision.generateAudio,false);
  assert.equal(soundPolicy({goal:'不要静音'}).silent,false);
  delete s.storyboard.shots[2].sound;
  assert.equal(compile(s).spec.generateAudio,false);
  assert.doesNotMatch(compile(s).spec.plan.segments[0].prompt,/声音 AUDIO/);
  assert.doesNotMatch(audio(source('纯音乐')),/水滴声|水珠|现场声音/);
  for(const constraint of ['不要BGM','无配乐','只要环境声']){
    const p=audio(source(constraint));
    assert.match(p,/水珠轻触/);
    assert.doesNotMatch(p,/原创配乐|木质拨奏|鼓点|重拍/);
  }
  const v=source('只要旁白');
  v.creative.request.narration=v.storyboard.shots[0].narration='天水花牛。';
  assert.match(audio(v),/天水花牛。/);
  assert.doesNotMatch(audio(v),/水珠|木质拨奏|同步转折/);
  v.creative.request.constraints=['纯音乐'];
  assert.equal(compile(v).spec.quality.readyForReview,false);
  v.creative.request.constraints=[];
  assert.match(audio(v),/其余声部让位/);
});
test('多段按段内时间编排，前段不提前收束，后段不重复开场',()=>{
  const {spec}=compile(source()),plan=spec.quality.cgiDirector3.commercial.sound,shots=spec.storyboard.shots;
  const a=segmentSound(plan,shots.slice(0,2),''),b=segmentSound(plan,shots.slice(2),'');
  assert.doesNotMatch(a,/同步转折|尾镜/);
  assert.doesNotMatch(b,/开场/);
  assert.ok(b.includes((plan.turnMs-shots[2].startMs)/1000+'秒同步转折'));
});
test('无台词广告也检查音轨，信号提示不能自动验收',async()=>{
  const {spec,digest}=compile(source());
  const job={state:'succeeded',videoUrl:'fixture',localPath:'fixture',bytes:100};
  const store={lock:(_,fn)=>fn(),read:()=>({id:'p',jobs:{seg1:job},spec,digest,route}),outputPath:()=>job.localPath,hasOutput:()=>true};
  const review=async signal=>{
    const accept=createAcceptanceService({store,ask:()=>assert.fail(),fingerprint:async()=>'hash',
      inspect:async()=>({status:'match'}),audioInspector:async()=>signal});
    return accept({action:'read',projectId:'p',segmentId:'seg1'},'owner');
  };
  const r=await review({status:'signal_measured',intervals:[{startMs:0,endMs:10000}]});
  assert.equal(r.audioStatus,'sound_review_pending');
  assert.match(r.reviewPrompts.join(),/转折落在低电平/);
  assert.match((await review({status:'unavailable'})).reviewPrompts.join(),/播放原片/);
  assert.equal(job.acceptance,undefined);
});

test('仅导演填写弦乐时，审核结果不含 undefined，宿主能无损接收',()=>{
  const s=source();
  s.creative.treatment.soundDesign='原创木质拨奏与轻脉冲弦乐';
  const sound=compile(s).spec.quality.cgiDirector3.commercial.sound;
  assert.match(sound.style,/弦乐/);
  assert.equal(Object.hasOwn(sound,'requested'),false);
  assert.deepEqual(JSON.parse(JSON.stringify(sound)),sound);
});
