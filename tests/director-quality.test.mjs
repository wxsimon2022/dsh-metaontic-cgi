import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileDirectorSource,storyboardPreview,reviseShotSource} from '../src/businesses/director/storyboard.js';
import {resolveConfig,hash} from '../src/providers/seedance/config.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {productionDigest} from '../src/businesses/video/spec.js';
import {makeTools} from '../src/platform/dsh.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {lambStory,weakLambStory} from './fixtures/lamb-commercial.mjs';
import {exampleStory} from './fixtures/storyboard.mjs';

const cfg=resolveConfig({apiKey:'fake-quality-test-key'},{});
const exec={agent:{session:{id:'quality-session',header:{agentPreset:'metaontic-cgi-director'}}}};
const owner=sessionOwner(exec);
const compile=s=>compileDirectorSource(s,cfg.route);
const errors=r=>r.spec.quality.issues.filter(i=>i.severity==='error').map(i=>i.code);

test('羊排广告失败回归：迟揭示、缺开场/结尾、空切镜、静止无目的、真实状态缺失可定位',()=>{
  const r=compile(weakLambStory()),q=r.spec.quality;
  assert.equal(q.readyForReview,false);
  for(const code of ['LATE_FOCUS_REVEAL','OPENING_WITHOUT_HOOK','ENDING_WITHOUT_PAYOFF','TRANSITION_WITHOUT_LINK','HOLD_WITHOUT_REASON','REALISM_GUARD_MISSING'])assert.ok(errors(r).includes(code),code);
  assert.ok(q.issues.find(i=>i.code==='TRANSITION_WITHOUT_LINK').shotIds.includes('s2'));
  assert.ok(q.issues.some(i=>i.code==='NO_STATE_CHANGE'&&i.severity==='warning'));
  const p=storyboardPreview(r);
  assert.equal(p.requestCount,1);assert.equal(p.quality.readyForReview,false);assert.match(p.notice,/不可保存制作/);
});
test('整改后的商业短片仍15秒一次请求：主题、局部职能、可见动作、真实烹饪状态进入执行提示词',()=>{
  const s=lambStory(),r=compile(s);
  assert.equal(r.spec.quality.readyForReview,true);assert.deepEqual(errors(r),[]);
  assert.equal(r.spec.plan.segments.length,1);assert.equal(r.spec.plan.totalDurationMs,15000);
  const prompt=r.spec.plan.segments[0].prompt;
  for(const phrase of ['从风土到餐桌，一口看得见的焦香','自然弧线过渡到羊排轮廓','可见目标','夹子翻转羊排','明确烹饪时间省略','成品外观与前镜烹饪过程','有意停留目的'])assert.ok(prompt.includes(phrase),phrase);
  assert.equal(r.digest,compile(s).digest);
  s.storyboard.shots[2].beat.visibleChange='夹子将羊排翻转，清晰露出自然焦化表面';
  assert.notEqual(compile(s).digest,r.digest);
});
test('保守规则：延迟揭示有明确创意理由可走人工审核；静态或单镜不强制多镜/快剪',()=>{
  const s=lambStory();s.storyboard.shots[0].endMs=5000;s.storyboard.shots[1].startMs=5000;
  s.storyboard.editorial.openingReason='先看同一弧线穿过羊群，在羊排轮廓的匹配切镜揭晓主题';
  const r=compile(s);
  assert.equal(r.spec.quality.readyForReview,true);assert.ok(r.spec.quality.issues.some(x=>x.code==='LATE_FOCUS_REVEAL'&&x.severity==='warning'));
  const scenic=exampleStory({scene:'tourism',subject:'绿洲',goal:'安静观察自然风景'});
  scenic.storyboard.editorial={intent:'observational',visualMotif:'风吹绿洲',emotionArc:'安静到辽阔',rhythm:'restrained',focusSubjectIds:[]};
  scenic.storyboard.shots=[{...scenic.storyboard.shots[0],endMs:15000,beat:{roles:['atmosphere'],subjectMotion:'still',visibleChange:'保持视野中的绿洲空间',viewerEffect:'感受大地空间',emotion:'平静',holdReason:'长镜展示自然空间层次'}}];
  assert.equal(compile(scenic).spec.quality.readyForReview,true);
  assert.equal(compile(scenic).spec.plan.segments.length,1);
  const ad=lambStory();
  ad.storyboard.shots=[{...ad.storyboard.shots.at(-1),startMs:0,endMs:15000,transitionIn:'start',beat:{...ad.storyboard.shots.at(-1).beat,roles:['hook','evidence','payoff']}}];
  assert.equal(compile(ad).spec.quality.readyForReview,true);
});
test('旧分镜可预览缺项，不接受虚构核心主体、无效职能或伪造质量结论',()=>{
  const old=lambStory();delete old.storyboard.editorial;old.storyboard.shots.forEach(s=>delete s.beat);
  assert.ok(errors(compile(old)).includes('EDITORIAL_MISSING'));assert.ok(errors(compile(old)).includes('SHOT_BEAT_MISSING'));
  const s=lambStory();s.storyboard.editorial.focusSubjectIds=['fake'];assert.throws(()=>compile(s),/不存在/);
  const bad=lambStory();bad.storyboard.shots[0].beat.roles=['fake'];assert.throws(()=>compile(bad),/叙事职能/);
  assert.throws(()=>compile({...lambStory(),quality:{readyForReview:true}}),/导演制作方案格式无效/);
  const fake=lambStory();fake.storyboard.shots[0].beat.visibleChange='@图片9';assert.throws(()=>compile(fake),/手写素材编号/);
});
test('分段编译只包含本段局部节拍，不重复完整创意叙事或未来镜头',()=>{
  const s=lambStory();s.creative.request.durationSeconds=30;
  const shots=s.storyboard.shots;
  shots[0].endMs=7000;shots[1].startMs=7000;shots[1].endMs=15000;shots[2].startMs=15000;shots[2].endMs=23000;shots[3].startMs=23000;shots[3].endMs=30000;
  s.storyboard.editorial.openingReason='先完成风土意象，第二镜揭示产品';
  s.storyboard.shots[3].beat.visibleChange='成品记忆点乙，仅尾段可见';
  const r=compile(s);assert.equal(r.spec.plan.segments.length,2);
  assert.doesNotMatch(r.spec.plan.segments[0].prompt,/成品记忆点乙/);
  assert.match(r.spec.plan.segments[1].prompt,/成品记忆点乙/);
  assert.match(r.spec.plan.segments[1].prompt,/0–8秒/);
});
test('实际保存重算质量门禁，失败不创建项目、不调用付费工具；新草案保留质量快照',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-quality-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  let calls=0,asks=0;const service=createVideoService({store:createStore(dir),configSource:()=>cfg,clientFactory:()=>{calls++;throw Error('No network');},ask:async()=>{asks++;return {approved:false}}});
  const weak=weakLambStory(),r=compile(weak);
  await assert.rejects(service.prepare({...weak,previewDigest:r.digest},owner),/导演创意质量规则未通过/);
  assert.equal((await service.list(owner)).length,0);assert.equal(calls,0);assert.equal(asks,0);
  const good=lambStory(),a=compile(good);
  await assert.rejects(service.prepare({...good,previewDigest:r.digest},owner),/已变化/);
  const p=await service.prepare({...good,previewDigest:a.digest},owner);
  assert.equal(p.quality.readyForReview,true);assert.equal(p.compilerVersion,'seedance-storyboard-v13');assert.equal(p.status,'draft');
  assert.equal((await service.read(p.projectId,owner)).quality.version,'director-quality-v12');
  await assert.rejects(service.submit(p.projectId,'seg1',owner,exec),/审核/);assert.equal(calls,0);
  const changes={beat:{roles:['atmosphere']}};
  const prev=await service.reviseShot({action:'preview',projectId:p.projectId,shotId:'s4',changes},owner);
  assert.equal(prev.quality.readyForReview,false);
  await assert.rejects(service.reviseShot({action:'prepare',projectId:p.projectId,shotId:'s4',changes,previewDigest:prev.previewDigest},owner),/质量规则未通过/);
  assert.equal((await service.list(owner)).length,1);
  assert.throws(()=>reviseShotSource(a.spec,'s4',{beat:{fake:true}}),/局部节拍修改/);
});
test('DSH工具开放只读质量预览，不带Key仍可设计；普通会话禁用；模块按题材加载',()=>{
  const tools=new Map(makeTools({}, {}, {configSource:()=>resolveConfig({}, {})}).map(t=>[t.name,t]));
  const p=tools.get('cgi_director_compile').execute(lambStory(),exec);
  assert.equal(p.quality.readyForReview,true);assert.equal(p.canPrepare,false);
  const q=tools.get('cgi_director_compile').execute(weakLambStory(),exec);
  assert.equal(q.quality.readyForReview,false);
  assert.throws(()=>tools.get('cgi_director_compile').execute(lambStory(),{agent:{session:{header:{agentPreset:'other'}}}}),/CGI广告导演/);
  const rules=loadRules({scene:'food',task:'storyboard',modelFamily:'seedance-2.0',auxiliaryScenes:['agriculture','commercial']});
  assert.ok(rules.modules.includes('knowledge/creative-direction.md'));assert.match(rules.instructions,/省略时间/);
});
test('已成功段用户反馈映射计划镜头，不读媒体、不改记录、不新增付费；仅当前会话',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'film-feedback-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
  let posts=0,queries=0;const store=createStore(tmp);
  const service=createVideoService({store,configSource:()=>cfg,ask:async()=>({approved:true}),
    clientFactory:()=>({submit:async()=>{posts++;return {taskId:'mock-feedback-task'}},query:async()=>{queries++;return {id:'mock-feedback-task',state:'succeeded',videoUrl:'https://mock.example.test/video.mp4'}}})});
  const source=lambStory(),compiled=compile(source);
  const p=await service.prepare({...source,previewDigest:compiled.digest},owner);
  const input={projectId:p.projectId,segmentId:'seg1',observations:[{startMs:8000,endMs:12000,category:'realism',description:'用户报告：烹饪动作没有表现熟化过程'}]};
  await assert.rejects(service.resultFeedback(input,owner),/尚无确认成功/);
  await service.review(p.projectId,owner,exec);await service.submit(p.projectId,'seg1',owner,exec);
  await service.status(p.projectId,'seg1',owner,exec);
  const before=await store.read(p.projectId,owner);
  const result=await service.resultFeedback(input,owner);
  assert.deepEqual(result.affectedShotIds,['s3','s4']);assert.equal(result.source,'user_report');assert.equal(result.observations[0].revisionCandidate.strategy,'verify_product_and_replan_source');assert.equal(result.observations[0].revisionCandidate.automaticSubmit,false);
  assert.match(result.notice,/未读取或理解视频/);
  assert.deepEqual(await store.read(p.projectId,owner),before);assert.equal(posts,1);assert.equal(queries,1);
  await assert.rejects(service.resultFeedback({...input,observations:[{startMs:15000,endMs:16000,category:'realism',description:'越界'}]},owner),/合法时间/);
  await assert.rejects(service.resultFeedback(input,'other-owner'),/不存在/);
});
test('旧版已保存方案按原冻结摘要保留，可读取而不被新门禁重新编译',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'film-legacy-quality-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
  const store=createStore(tmp),compiled=compile(lambStory());
  const spec=structuredClone(compiled.spec);spec.resolution='720p';spec.creative.decision.resolution='720p';delete spec.creative.request.ratio;spec.creative.sources.ratio='director_proposed';delete spec.quality;delete spec.storyboard.editorial;spec.storyboard.shots.forEach(s=>delete s.beat);spec.compilerVersion='seedance-storyboard-v1';
  const fingerprint=productionDigest(spec,cfg.route),id=hash(owner+':'+fingerprint);
  await store.write({schemaVersion:1,id,owner,binding:cfg.binding,route:cfg.route,digest:fingerprint,spec,review:{digest:fingerprint},jobs:{seg1:{state:'draft',taskId:null}},createdAt:'2026-01-01',updatedAt:'2026-01-01'});
  const service=createVideoService({store,configSource:()=>cfg,ask:async()=>({approved:false})});
  const result=await service.read(id,owner);assert.equal(result.compilerVersion,'seedance-storyboard-v1');assert.equal(result.status,'reviewed');assert.equal(result.resolution,'720p');assert.equal(result.ratio,'16:9');assert.equal(result.quality,undefined);
  await assert.rejects(service.reviseShot({action:'preview',projectId:id,shotId:'s2',changes:{action:'厨师将羊排轻放在砧板上'}},owner),/原方案未记录用户选择的画幅/);
  const denied=await service.submit(id,'seg1',owner,exec);assert.match(denied.reason,/未获得本段费用授权/);
});

test('历史默认720p项目依旧可读/提交原规格；局部改稿不得静默降为480p',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'film-legacy-resolution-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
  const store=createStore(tmp),old=compile(lambStory()).spec;
  const spec=structuredClone(old);spec.resolution='720p';spec.creative.decision.resolution='720p';
  assert.equal(spec.creative.sources.resolution,'director_proposed');
  const fingerprint=productionDigest(spec,cfg.route),id=hash(owner+':'+fingerprint);
  await store.write({schemaVersion:1,id,owner,binding:cfg.binding,route:cfg.route,digest:fingerprint,spec,review:{digest:fingerprint},jobs:{seg1:{state:'draft',taskId:null}},createdAt:'2026-01-01',updatedAt:'2026-01-01'});
  const submitted=[];
  const service=createVideoService({store,configSource:()=>cfg,ask:async()=>({approved:true}),clientFactory:()=>({submit:async body=>{submitted.push(body);return {taskId:'synthetic-old-task'};}})});
  assert.equal((await service.read(id,owner)).resolution,'720p');
  await assert.rejects(service.reviseShot({action:'preview',projectId:id,shotId:'s2',changes:{action:'厨师小心将羊排放在砧板上'}},owner),/默认清晰度已变化/);
  await service.submit(id,'seg1',owner,exec);assert.equal(submitted.length,1);assert.equal(submitted[0].resolution,'720p');
});
