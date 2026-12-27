import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileDirectorSource,storyboardPreview,reviseShotSource} from '../src/businesses/director/storyboard.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {makeTools} from '../src/platform/dsh.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {exampleStory} from './fixtures/storyboard.mjs';
const key='mock-story-key-not-real';
const cfg=(o={})=>resolveConfig({apiKey:key,...o},{});
const exec={agent:{session:{id:'story-session',header:{agentPreset:'metaontic-film-director'}}}};
const owner=sessionOwner(exec);
const compile=(source,config=cfg())=>compileDirectorSource(source,config.route);
function longStory(){
  const s=exampleStory({durationSeconds:30});
  const last=s.storyboard.shots[2];
  s.storyboard.shots.push({...last,id:'s4',startMs:15000,endMs:23000,entryState:'完整果实摆放',exitState:'相机停止',transitionIn:'cut'},
    {...last,id:'s5',startMs:23000,endMs:30000,entryState:'另一角度产品',exitState:'定格结束',transitionIn:'cut'});
  return s;
}
test('15秒三镜头自动编译一个请求，完整相机/光色/身份档案入提示词，digest稳定',()=>{
  const s=exampleStory(),a=compile(s),b=compile(s);
  assert.equal(a.digest,b.digest);
  assert.equal(a.spec.storyboard.shots.length,3);assert.equal(a.spec.plan.segments.length,1);
  const p=a.spec.plan.segments[0].prompt;
  assert.match(p,/0–3秒/);assert.match(p,/3–9秒/);assert.match(p,/9–15秒/);
  assert.match(p,/浅绿与沙金/);assert.match(p,/白兰瓜/);assert.match(p,/水平向右缓慢移动/);assert.match(p,/景深倾向/);
  assert.doesNotMatch(p,/@图片/);
  const body=buildBody(a.spec,'seg1',cfg().route);
  assert.equal(body.content[0].text,p);assert.equal(body.duration,15);assert.equal(body.generate_audio,false);
  assert.equal(a.spec.resolution,'480p');assert.equal(storyboardPreview(a).resolution,'480p');assert.equal(body.resolution,'480p');
  const high=compile(exampleStory({resolution:'720p'}));
  assert.equal(buildBody(high.spec,'seg1',cfg().route).resolution,'720p');
  assert.equal(high.spec.creative.sources.resolution,'user_stated');
});
test('未由用户选择画幅时分镜不能编译/保存；已明确比例传入实际请求',async t=>{
  const s=exampleStory();delete s.creative.request.ratio;
  assert.throws(()=>compile(s),/RATIO_CHOICE_REQUIRED/);
  const dir=await mkdtemp(join(tmpdir(),'film-ratio-gate-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const service=createVideoService({store:createStore(dir),configSource:()=>cfg()});
  await assert.rejects(service.prepare({...s,previewDigest:'0'.repeat(64)},owner),/RATIO_CHOICE_REQUIRED/);
  assert.equal((await service.list(owner)).length,0);
  s.creative.request.ratio='9:16';const vertical=compile(s);
  assert.equal(storyboardPreview(vertical).ratio,'9:16');
  assert.equal(buildBody(vertical.spec,'seg1',cfg().route).ratio,'9:16');
  const saved=await service.prepare({...s,previewDigest:vertical.digest},owner);
  assert.equal(saved.ratio,'9:16');
});
test('镜头时间、未知角色或场景、缺少摄影设计均拦截',()=>{
  for(const [mutate,pattern] of [
    [s=>{s.storyboard.shots[1].startMs=4000},/时间轴/],
    [s=>{s.storyboard.shots[1].subjectIds=['fake']},/不存在/],
    [s=>{s.storyboard.shots[0].locationId='unknown'},/不存在/],
    [s=>{delete s.storyboard.shots[0].camera.focus},/焦点设计/],
    [s=>{s.storyboard.shots[1].camera.movement='unknown'},/主运镜/],
    [s=>{s.storyboard.shots[1].transitionIn='match_cut';delete s.storyboard.shots[1].transitionDetail},/匹配剪辑/],
    [s=>{s.storyboard.shots[1].action='采用@图片1'},/手写素材编号/],
  ]){const s=exampleStory();mutate(s);assert.throws(()=>compile(s),pattern);}
});
test('跨段连续镜头被拒绝；连续镜头必须同一场景与明确首尾状态',()=>{
  let s=exampleStory();s.storyboard.shots[1].transitionIn='continuous';
  assert.throws(()=>compile(s),/首尾状态/);
  s.storyboard.shots[1].entryState=s.storyboard.shots[0].exitState;
  assert.ok(compile(s).spec.plan.segments[0].prompt.includes('连续运动'));
  s=longStory();
  s.storyboard.shots[3].transitionIn='continuous';
  s.storyboard.shots[3].entryState=s.storyboard.shots[2].exitState;
  s.storyboard.groups=[{id:'g1',shotIds:['s1','s2','s3'],referenceIds:[],reason:'段一'},{id:'g2',shotIds:['s4','s5'],referenceIds:[],reason:'段二'}];
  assert.throws(()=>compile(s),/跨生成段/);
  delete s.storyboard.groups;
  // The auto planner can choose another legal cut, not split a continuous sequence.
  const a=compile(s);assert.ok(a.spec.storyboard.groups.every((g,i)=>i===0||g.shotIds[0]!=='s4'));
});
test('30秒按真正镜头切点分组；2.0两段、2.5在配置允许时一段，相对时间独立归零',()=>{
  const s=longStory(),a=compile(s);
  assert.equal(a.spec.plan.segments.length,2);
  assert.match(a.spec.plan.segments[1].prompt,/0–8秒/);
  assert.match(a.spec.plan.segments[1].prompt,/8–15秒/);
  assert.doesNotMatch(a.spec.plan.segments[1].prompt,/15–23秒/);
  const b=compile(s,cfg({model:'doubao-seedance-2-5-test'}));
  assert.equal(b.spec.plan.segments.length,1);assert.match(b.spec.plan.segments[0].prompt,/较长单段/);
  assert.match(a.warnings.join(''),/独立片段/);
});
test('真实身份参考按实际段输入顺序编号，缺失绑定、虚构ID及未启用参考均拒绝',()=>{
  const s=longStory();s.storyboard.references=[
    {id:'photo',kind:'image',role:'reference_image',url:'https://cdn.example.test/product.png?sig=example-only'},
    {id:'mood',kind:'image',role:'reference_image',url:'https://cdn.example.test/mood.png'}];
  const melon=s.storyboard.visualBible.subjects[0];melon.basis='reference';melon.referenceIds=['photo'];
  s.storyboard.groups=[
    {id:'a',shotIds:['s1','s2','s3'],referenceIds:['photo'],reason:'瓜田和产品'},
    {id:'b',shotIds:['s4','s5'],referenceIds:['mood','photo'],reason:'产品主视觉'}];
  const r=compile(s,cfg({referenceImages:true})),p=storyboardPreview(r);
  assert.match(p.segments[0].prompt,/@图片1 作为 白兰瓜/);
  assert.match(p.segments[1].prompt,/@图片2 作为 白兰瓜/);
  assert.doesNotMatch(JSON.stringify(p),/sig=example-only|https:\/\/cdn/);
  assert.equal(buildBody(r.spec,'b',cfg({referenceImages:true}).route).content[2].image_url.url,s.storyboard.references[0].url);
  assert.throws(()=>compile(s),/全参考/);
  s.storyboard.groups[1].referenceIds=['mood'];assert.throws(()=>compile(s,cfg({referenceImages:true})),/缺少主体身份参考/);
  s.storyboard.groups[1].referenceIds=['fake','photo'];assert.throws(()=>compile(s,cfg({referenceImages:true})),/不存在/);
});
test('素材需要真实分组，首尾帧顺序、重复镜头或未使用素材被拦截',()=>{
  const s=exampleStory();s.storyboard.references=[
    {id:'first',kind:'image',role:'first_frame',url:'https://cdn.example.test/start.png'},
    {id:'last',kind:'image',role:'last_frame',url:'https://cdn.example.test/end.png'}];
  assert.throws(()=>compile(s),/必须明确生成段/);
  s.storyboard.groups=[{id:'seg',shotIds:['s1','s2','s3'],referenceIds:['first','last']}];
  assert.match(compile(s).spec.plan.segments[0].prompt,/@图片1 作为本段真实首帧/);
  s.storyboard.groups[0].referenceIds=['last','first'];assert.throws(()=>compile(s),/首尾帧顺序/);
  s.storyboard.groups[0].referenceIds=['first'];assert.throws(()=>compile(s),/未绑定/);
  s.storyboard.groups[0].referenceIds=['first','last'];s.storyboard.groups[0].shotIds=['s1','s3','s2'];assert.throws(()=>compile(s),/原始顺序/);
});
test('台词原文、角色绑定、声音及验证明确，无声方案不擅自加入对白',()=>{
  const s=exampleStory({scene:'dialogue',generateAudio:true,dialogue:[{speaker:'甲',line:'这瓜真甜！'},{speaker:'乙',line:'我们一起尝尝。'}]});
  s.storyboard.visualBible.subjects.push({id:'actorA',kind:'character',name:'甲',appearance:'青年',lockedDetails:'服装和发型一致',basis:'creative_design',voice:'自然普通话'},
    {id:'actorB',kind:'character',name:'乙',appearance:'青年',lockedDetails:'服装不变',basis:'creative_design'});
  s.storyboard.shots[1].subjectIds.push('actorA','actorB');
  s.storyboard.shots[1].dialogue=[{speakerId:'actorA',line:'这瓜真甜！'},{speakerId:'actorB',line:'我们一起尝尝。'}];
  const r=compile(s);assert.match(r.spec.plan.segments[0].prompt,/说话人「甲」：“这瓜真甜！”/);assert.match(r.spec.plan.segments[0].prompt,/自然普通话/);
  s.storyboard.shots[1].dialogue[0].line='改动台词';assert.throws(()=>compile(s),/原始台词/);
  s.storyboard.shots[1].dialogue[0].speakerId='melon';assert.throws(()=>compile(s),/已登记人物/);
  const silent=exampleStory();silent.storyboard.shots[2].sound='风声';assert.throws(()=>compile(silent),/无原生音频/);
});
test('编译与预览只读、普通会话禁用、无密钥仍可预览，不接受 Agent 手写 prompt',async()=>{
  const map=new Map(makeTools({}, {}, {configSource:()=>resolveConfig({}, {})}).map(t=>[t.name,t]));
  const compiler=map.get('film_director_compile');const s=exampleStory();
  const p=compiler.execute(s,exec);assert.equal(p.configured,false);assert.equal(p.requestCount,1);
  assert.throws(()=>compiler.execute(s,{agent:{session:{header:{agentPreset:'ordinary'}}}}),/AI影视导演/);
  assert.throws(()=>compile({...s,plan:{}}),/导演制作方案格式无效/);
  s.storyboard.shots[0].prompt='未审核文本';assert.throws(()=>compile(s),/镜头格式无效/);
});
test('准备时重新编译校验冻结摘要；同一输入复用项目，无审核无提交',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-story-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  let posts=0;
  const service=createVideoService({store:createStore(dir),configSource:()=>cfg(),ask:async()=>({approved:false}),
    clientFactory:()=>({submit:async()=>{posts++;return {taskId:'mock'};}})});
  const s=exampleStory(),preview=compile(s);
  await assert.rejects(service.prepare(s,owner),/previewDigest/);
  await assert.rejects(service.prepare({...s,previewDigest:'0'.repeat(64)},owner),/已变化/);
  const p=await service.prepare({...s,previewDigest:preview.digest},owner);
  assert.equal(p.status,'draft');assert.equal(p.storyboard.shots.length,3);assert.equal(p.compilerVersion,'seedance-storyboard-v2');
  assert.equal((await service.prepare({...s,previewDigest:preview.digest},owner)).projectId,p.projectId);
  await assert.rejects(service.submit(p.projectId,'seg1',owner,exec),/审核/);
  await service.review(p.projectId,owner,exec);assert.equal(posts,0);
  const changed=exampleStory();changed.storyboard.shots[1].action='不同的动作';
  await assert.rejects(service.prepare({...changed,previewDigest:preview.digest},owner),/已变化/);
});
test('局部改稿只修改指定镜头与受影响生成段；新旧项目独立，不沿用审核或任务',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-revision-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const service=createVideoService({store:createStore(dir),configSource:()=>cfg(),ask:async()=>({approved:true})});
  const source=longStory(),initial=compile(source);
  const original=await service.prepare({...source,previewDigest:initial.digest},owner);
  await service.review(original.projectId,owner,exec);
  const change={projectId:original.projectId,shotId:'s2',changes:{camera:{movement:'push_in',path:'轻缓向果皮推进'}}};
  const preview=await service.reviseShot({...change,action:'preview'},owner);
  assert.deepEqual(preview.affectedSegmentIds,['seg1']);
  assert.equal(preview.storyboard.shots[1].camera.movement,'push_in');
  assert.deepEqual(preview.storyboard.shots[0],original.storyboard.shots[0]);
  assert.equal(preview.segments[1].prompt,original.segments[1].prompt);
  assert.notEqual(preview.segments[0].prompt,original.segments[0].prompt);
  assert.equal((await service.list(owner)).length,1);
  await assert.rejects(service.reviseShot({...change,action:'prepare'},owner),/必须先预览/);
  const next=await service.reviseShot({...change,action:'prepare',previewDigest:preview.previewDigest},owner);
  assert.notEqual(next.projectId,original.projectId);assert.equal(next.status,'draft');
  assert.equal((await service.read(original.projectId,owner)).status,'reviewed');
  assert.equal((await service.read(original.projectId,owner)).storyboard.shots[1].camera.movement,'track');
  await assert.rejects(service.reviseShot({...change,action:'preview'},'other-owner'),/不存在/);
  assert.throws(()=>reviseShotSource(initial.spec,'s2',{startMs:4000}),/局部修改/);
  assert.throws(()=>reviseShotSource(initial.spec,'s2',{camera:{movement:'orbit'}}),/路径/);
  assert.throws(()=>reviseShotSource(initial.spec,'s2',{camera:{movement:'track'}}),/没有改变/);
});
