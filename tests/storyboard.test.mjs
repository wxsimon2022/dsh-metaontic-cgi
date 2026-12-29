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
const exec={agent:{session:{id:'story-session',header:{agentPreset:'metaontic-cgi-director'}}}};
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
    {id:'photo',kind:'image',role:'reference_image',source:'user_confirmed',scope:'product_exterior',url:'https://cdn.example.test/product.png?sig=example-only'},
    {id:'mood',kind:'image',role:'reference_image',source:'user_confirmed',url:'https://cdn.example.test/mood.png'}];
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
  const compiler=map.get('cgi_director_compile');const s=exampleStory();
  const p=compiler.execute(s,exec);assert.equal(p.configured,false);assert.equal(p.requestCount,1);
  assert.throws(()=>compiler.execute(s,{agent:{session:{header:{agentPreset:'ordinary'}}}}),/CGI广告导演/);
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
  assert.equal(p.status,'draft');assert.equal(p.storyboard.shots.length,3);assert.equal(p.compilerVersion,'seedance-storyboard-v16');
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
test('正常对话默认省略完整执行提示词；主动查看不改变冻结摘要或实际请求',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-prompt-visibility-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const questions=[],posts=[];
  const ctx={get(name){
    if(name==='userQuestions')return {ask:async({questions:q})=>{questions.push(q[0]);return {answers:[{id:q[0].id,selected:[q[0].options[0].label]}]};}};
  }};
  const tools=new Map(makeTools(ctx,{}, {store:createStore(dir),configSource:()=>cfg(),clientFactory:()=>({
    async submit(body){posts.push(body);return {taskId:'mock-visibility-task'};},
    async query(id){return {id,state:'succeeded',videoUrl:'https://cdn.example.test/clip.mp4'};}
  })}).map(tool=>[tool.name,tool]));
  const invoke=(name,input)=>tools.get(name).execute(input,exec);
  assert.deepEqual(await invoke('cgi_video_projects',{action:'list'}),{projects:[]});
  const s=exampleStory(),preview=invoke('cgi_director_compile',s);
  const hidden=result=>{
    assert.ok(result.segments.every(segment=>!Object.hasOwn(segment,'prompt')));
    assert.equal(result.compiledPromptsAvailable,true);
  };
  hidden(preview);assert.equal(preview.storyboard.shots.length,3);assert.ok(preview.quality.readyForReview);
  const explicit=invoke('cgi_director_compile',{...s,includePrompts:true});
  assert.equal(explicit.previewDigest,preview.previewDigest);
  assert.equal(explicit.segments[0].prompt,compile(s).spec.plan.segments[0].prompt);
  assert.throws(()=>invoke('cgi_director_compile',{...s,includePrompts:'true'}),/布尔值/);
  const saved=await invoke('cgi_video_prepare',{...s,previewDigest:preview.previewDigest});
  hidden(saved);assert.equal(saved.digest,preview.previewDigest);
  const id=saved.projectId;
  const list=await invoke('cgi_video_projects',{action:'list'});
  assert.deepEqual(list.projects.map(p=>p.projectId),[id]);
  const missing=await invoke('cgi_video_projects',{action:'read'});
  assert.equal(missing.status,'project_id_required');
  assert.deepEqual(missing.projects,list.projects);
  assert.deepEqual(JSON.parse(JSON.stringify(list)),list);
  hidden(await invoke('cgi_video_projects',{action:'read',projectId:id}));
  const read=await invoke('cgi_video_projects',{action:'read',projectId:id,includePrompts:true});
  assert.equal(read.segments[0].prompt,explicit.segments[0].prompt);
  const change={action:'preview',projectId:id,shotId:'s2',changes:{action:'瓜叶被轻风吹向一侧，露出果皮纹理'}};
  const revised=await invoke('cgi_video_revise_shot',change);hidden(revised);
  const revisedText=await invoke('cgi_video_revise_shot',{...change,includePrompts:true});assert.equal(revisedText.previewDigest,revised.previewDigest);
  assert.equal(typeof revisedText.segments[0].prompt,'string');
  const batch={action:'preview',projectId:id,edits:[{shotId:change.shotId,changes:change.changes},{shotId:'s3',changes:{action:'完整白兰瓜和切开果肉并排呈现'}}]};
  hidden(await invoke('cgi_video_revise_shots',batch));
  hidden(await invoke('cgi_video_review',{projectId:id}));
  assert.doesNotMatch(questions[0].question,/编译提示词|执行提示词/);
  assert.match(questions[0].question,/确认上方方案/);assert.doesNotMatch(questions[0].question,/镜头设计|宣传创意|商品认知/);assert.equal(posts.length,0);
  await invoke('cgi_video_submit',{projectId:id,segmentId:'seg1'});
  assert.equal(posts.length,1);assert.equal(posts[0].content[0].text,explicit.segments[0].prompt);
  assert.equal(posts[0].ratio,'16:9');assert.equal(posts[0].resolution,'480p');
  await invoke('cgi_video_status',{projectId:id,segmentId:'seg1'});
  hidden(await invoke('cgi_video_retake',{projectId:id}));
});

test('无图时省略 references 与空数组等价，错误类型或悬空引用仍拒绝',()=>{
  const source=exampleStory();
  const expected=compile(source);
  delete source.storyboard.references;
  assert.deepEqual(compile(source),expected);
  source.storyboard.references=null;assert.throws(()=>compile(source),/参考素材/);
  delete source.storyboard.references;
  source.storyboard.visualBible.subjects[0].referenceIds=['missing'];
  assert.throws(()=>compile(source));
});

test('视觉一致性档案结构错误给出精确路径，工具返回可修订结果但不会生成或保存',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'cgi-layout-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=createStore(dir),tools=new Map(makeTools({}, {}, {store,configSource:()=>cfg(),clientFactory:()=>{throw Error('不得调用渠道');}}).map(x=>[x.name,x]));
 const invoke=(name,input)=>tools.get(name).execute(input,exec);
 const good=exampleStory(),preview=invoke('cgi_director_compile',good);
 for(const [mutate,path,actual] of [
  [s=>{delete s.storyboard.visualBible},'storyboard.visualBible','missing'],
  [s=>{s.storyboard.visualBible='secret-example-data'},'storyboard.visualBible','string'],
  [s=>{s.storyboard.visualBible=[]},'storyboard.visualBible','array'],
  [s=>{s.storyboard.visualBible.style=[]},'storyboard.visualBible.style','array'],
  [s=>{delete s.storyboard.visualBible.style.palette},'storyboard.visualBible.style.palette','missing'],
  [s=>{s.storyboard.visualBible.subjects={}},'storyboard.visualBible.subjects','object'],
  [s=>{s.storyboard.visualBible.locations=[]},'storyboard.visualBible.locations','array'],
  [s=>{s.storyboard.visualBible.subjects[0].appearance=89},'storyboard.visualBible.subjects[0].appearance','number'],
  [s=>{s.storyboard.visualBible['secret-example-data']='secret-example-data'},'storyboard.visualBible','object'],
 ]){
  const source=structuredClone(good);mutate(source);
  const result=invoke('cgi_director_compile',source);
  assert.equal(result.status,'needs_revision');assert.equal(result.canPrepare,false);assert.equal(result.quality.readyForReview,false);
  assert.equal(result.previewDigest,undefined);assert.ok(result.quality.issues.some(i=>i.path===path&&i.actualType===actual));
  assert.doesNotMatch(JSON.stringify(result),/secret-example-data/);
  if(source.storyboard){
   const result=await invoke('cgi_video_prepare',{...source,previewDigest:preview.previewDigest});
   assert.equal(result.status,'needs_revision');assert.equal(result.projectId,undefined);
  }
 }
 const repaired=structuredClone(good);repaired.storyboard.visualBible.editorial=repaired.storyboard.editorial;delete repaired.storyboard.editorial;
 const completed=invoke('cgi_director_compile',repaired);
 assert.equal(completed.previewDigest,preview.previewDigest);assert.deepEqual(completed.layoutRepairs,[{from:'storyboard.visualBible.editorial',to:'storyboard.editorial'}]);
 assert.equal((await createVideoService({store,configSource:()=>cfg()}).list(owner)).length,0);
});
