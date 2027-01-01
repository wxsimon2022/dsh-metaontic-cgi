import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCreationCheckpoints} from '../src/platform/creation-checkpoints.js';
import {createDirectorIntent} from '../src/platform/director-intent.js';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {createCompilerCache} from '../src/platform/compiler-cache.js';
import {makeTools} from '../src/platform/dsh.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource,reviseShotSource} from '../src/businesses/director/storyboard.js';
import {buildBody,normalizeReferenceLocator} from '../src/businesses/video/spec.js';
import {referenceSampleTargets} from '../src/businesses/video/frame-sampler.js';
import {createVideoMonitor} from '../src/platform/video-monitor.js';
import {cgiStory} from './fixtures/cgi-story.mjs';
import {exampleStory} from './fixtures/storyboard.mjs';
const cfg=resolveConfig({apiKey:'test-only',referenceImages:true,inlineImages:true},{});
const exec=(id,seq)=>({agent:{session:{id,header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>[{type:'turn/start',seq}]}}});
async function tmp(t){const root=await mkdtemp(join(tmpdir(),'cgi-runtime-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}
test('默认生产工具不暴露大 JSON，旧实现可显式兼容且 status-only 拒绝写入',()=>{
  const old=makeTools({},{}),prod=makeTools({}, {},{productionTools:true});
  const size=ts=>JSON.stringify(ts.map(({name,description,parameters})=>({name,description,parameters}))).length;
  assert.ok(size(prod)<size(old)*.45);
  assert.ok(!prod.some(t=>['cgi_director_compile','cgi_video_prepare'].includes(t.name)));
  const status=prod.find(t=>t.name==='cgi_director_draft');assert.deepEqual(status.parameters.properties.action.enum,['status']);
  assert.throws(()=>status.execute({action:'write'},exec('a',1)),/新版短字段/);
  console.log('V5_TOOL_SCHEMA',JSON.stringify({old:size(old),production:size(prod),tools:prod.length}));
});
test('重启后恢复当前创作规格、原始事实、草稿，跨会话及明确新创作隔离；不重复弹窗',async t=>{
  const root=await tmp(t),store=createStore(root),e=exec('a',1);
  function runtime(){
    const checkpoints=createCreationCheckpoints(root);
    const intent=createDirectorIntent({checkpoints}),drafts=createDirectorDrafts({checkpoints});
    const tools=makeTools({get(n){if(n==='userQuestions')throw Error('不应弹窗');return null;}}, {},{productionTools:true,store,intent,drafts,configSource:()=>cfg});
    return {run:(name,args,ex=e)=>tools.find(t=>t.name===name).execute(args,ex),intent,drafts};
  }
  const r=runtime(),request={scene:'agriculture',subject:'测试蜜瓜',goal:'商品广告',ratio:'9:16',durationSeconds:15,facts:['用户描述原图黄色'],constraints:['不展示内部']};
  const first=await r.run('cgi_director_brief',request);
  assert.ok(first.creationId);assert.equal(first.canPrepare,true);
  const d=r.run('cgi_director_draft_open',{title:'测试',compact:false});assert.equal(r.drafts.compactMode(d.draftId,sessionOwner(e)),true);
  r.run('cgi_director_draft_patch',{draftId:d.draftId,section:'treatment',fields:[{path:'coreMessage',text:'测试卖点'}]});
  r.run('cgi_director_draft_patch',{draftId:d.draftId,section:'treatment',path:'hook',chunk:0,more:true,text:'清风'});
  const resumed=exec('a',2);
  resumed.agent.session.readEvents=async()=>[
    {type:'turn/end',data:{reason:{kind:'error',error:{message:'404: {"code":"model_not_found","id":"private-request-id"}'}}}},
    {type:'turn/start',seq:2}];
  const next=runtime(),continued=await next.run('cgi_director_brief',{scene:request.scene,subject:request.subject,goal:request.goal,briefMode:'continue'},resumed);
  assert.match(continued.modelNotice,/分组权限/);assert.doesNotMatch(JSON.stringify(continued),/private-request-id/);
  assert.equal(continued.creationId,first.creationId);assert.equal(continued.request.ratio,'9:16');assert.equal(continued.request.durationSeconds,15);
  assert.equal(continued.durationSelection.status,'fixed');assert.deepEqual(continued.request.constraints,request.constraints);
  assert.equal(continued.resumableDraft.draftId,d.draftId);assert.match(continued.resumeHint,/切换对话模型/);
  const status=next.run('cgi_director_draft',{action:'status',draftId:d.draftId},resumed);
  assert.deepEqual(status.lastWrite,{section:'treatment',paths:['hook']});
  assert.deepEqual(status.nextPatch,{draftId:d.draftId,section:'treatment',path:'hook',chunk:1});
  for(let i=0;i<2;i++)assert.equal(next.run(status.nextTool,{...status.nextPatch,text:'拂过果皮'},resumed).committed,true);
  const treatment=next.drafts.read(d.draftId,sessionOwner(e)).creative.treatment;
  assert.equal(treatment.coreMessage,'测试卖点');
  assert.equal(treatment.hook,'清风拂过果皮');
  assert.throws(()=>next.drafts.read(d.draftId,sessionOwner(exec('b',2))),/找不到/);
  const fresh=await next.run('cgi_director_brief',{...request,briefMode:'new'},exec('a',3));
  assert.notEqual(fresh.creationId,first.creationId);
  assert.throws(()=>next.run('cgi_director_draft_patch',{draftId:d.draftId,section:'treatment',fields:[{path:'coreMessage',text:'错稿'}]},exec('a',3)),/其他创作/);
});
test('真实原图内容哈希冻结、实际字节变更时拒绝发送；外部 URL 不能伪造锁定',()=>{
  const first=Buffer.from('test-original'),sha=createHash('sha256').update(first).digest('hex'),id='host-photo';
  const s=exampleStory();s.storyboard.references=[{id:'r1',kind:'image',role:'first_frame',attachmentId:id,scope:'scene'}];s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['r1']}];
  const c=compileDirectorSource(s,cfg.route,{attachmentLookup:()=>({contentSha256:sha})});
  assert.equal(c.spec.plan.references[0].contentSha256,sha);
  assert.throws(()=>buildBody(c.spec,'seg1',cfg.route,{images:new Map([[id,{mediaType:'image/png',data:Buffer.from('test-modified')}]])}),/已审核版本不一致/);
  assert.throws(()=>normalizeReferenceLocator({url:'https://example.com/a.png',contentSha256:sha},cfg.route,()=>null),/不可声称/);
  assert.doesNotThrow(()=>buildBody(c.spec,'seg1',cfg.route,{images:new Map([[id,{mediaType:'image/png',data:first}]])}));
});
test('编译缓存隔离会话及内容，调用方修改结果不会污染复用，改需求后重新编译',()=>{
  let calls=0;const cache=createCompilerCache({compile:(...a)=>{calls++;return compileDirectorSource(...a);}});
  const s=cgiStory(),a=cache.run('owner1',s,cfg.route),before=a.digest;a.spec.plan.segments[0].prompt='bad';
  assert.equal(cache.run('owner1',s,cfg.route).digest,before);assert.equal(calls,1);
  cache.run('owner2',s,cfg.route);assert.equal(calls,2);
  s.title='重新命名';assert.notEqual(cache.run('owner1',s,cfg.route).digest,before);assert.equal(calls,3);
});
test('关联运动修订保留商品和规格，新摘要、未受影响镜头不变，非法关联拒绝',()=>{
  const c=compileDirectorSource(cgiStory(),cfg.route);
  const source=reviseShotSource(c.spec,'s3',{links:{motionEvent:{trajectory:'完整同一商品沿弧面加速掠过虚拟平面后稳定落位'}}});
  const candidate=compileDirectorSource(source,cfg.route);
  assert.equal(candidate.spec.quality.readyForReview,true,JSON.stringify(candidate.spec.quality.issues));
  assert.notEqual(candidate.digest,c.digest);
  assert.deepEqual(candidate.spec.storyboard.visualBible,c.spec.storyboard.visualBible);
  assert.deepEqual(candidate.spec.storyboard.shots,c.spec.storyboard.shots);
  assert.throws(()=>reviseShotSource(c.spec,'s1',{links:{peak:{turn:'错镜头高潮'}}}),/不属于/);
});
test('任务索引核对另一项目及其他进程的变更，跨会话不泄露绑定',async t=>{
  const root=await tmp(t),a=createStore(root),b=createStore(root),id='a'.repeat(64),other='b'.repeat(64);
  const p={id,owner:'owner',schemaVersion:1,jobs:{seg1:{taskId:'task-a'}},updatedAt:new Date().toISOString()};
  await a.write(p);
  assert.equal(await b.taskConflict('owner',other,'seg1','task-a'),true);
  assert.equal(await b.taskConflict('owner',id,'seg1','task-a'),false);
  assert.equal(await b.taskConflict('other',other,'seg1','task-a'),false);
  p.jobs.seg1.taskId='task-b';await a.write(p);
  assert.equal(await b.taskConflict('owner',other,'seg1','task-a'),false);
  assert.equal(await b.taskConflict('owner',other,'seg1','task-b'),true);
});
test('参考抽样候选覆盖前后帧且总量受控；无变化线索回退均衡',()=>{
  const pts=referenceSampleTargets(10000,8,[1000,5200,8600]);
  assert.ok(pts.includes(0)&&pts.includes(9800)&&pts.length<=8);
  assert.ok(pts.some(x=>[850,1150,5050,5350,8450,8750].includes(x)));
  assert.ok(pts.every((x,i)=>!i||x>pts[i-1]));
  assert.equal(referenceSampleTargets(10000,8,[]).length,8);
});
test('后台仅对真实查询的暂时错误退避，不重提，成功后取件',async()=>{
  const state=(queryError=null)=>({segments:[{segmentId:'seg1',taskId:'original',state:'running',queryError}]});
  const delays=[];let calls=0,downloads=0;
  const monitor=createVideoMonitor({status:async()=>++calls===1?state({httpStatus:429}):{segments:[{segmentId:'seg1',taskId:'original',state:'succeeded',resultAvailable:true}]},downloadResult:async()=>downloads++},
    {pause:async n=>{delays.push(n);}});
  await monitor.start('p','seg1','u',state());await new Promise(r=>setImmediate(r));
  assert.equal(calls,2);assert.equal(downloads,1);assert.ok(delays[1]>delays[0]);monitor.close();
});

test('校验未通过的同一输入只编译一次，改稿立即失效，不能污染原结果',()=>{
  const cache=createCompilerCache();
  const s=cgiStory(),event=s.storyboard.visualDesign.motionDesign.events[0],element=event.element;
  event.element='光效';
  const failed=cache.run('owner',s,cfg.route);
  assert.equal(failed.spec.quality.readyForReview,false);
  failed.spec.quality.readyForReview=true;
  assert.equal(cache.run('owner',s,cfg.route).spec.quality.readyForReview,false);
  assert.equal(cache.stats().misses,1);
  event.element=element;
  assert.equal(cache.run('owner',s,cfg.route).spec.quality.readyForReview,true);
  assert.equal(cache.stats().misses,2);
});

test('生产简报固定 15 秒，只问画幅，明确其他片长或渠道上限不足则暂停',async()=>{
  const calls=[];
  const ctx={get:name=>name==='userQuestions'?{ask:async({questions})=>{
    calls.push(questions.map(q=>q.id));
    return {answers:[{id:'cgi_ratio',selected:[questions[0].options[0].label]}]};
  }}:undefined};
  const tools=makeTools(ctx,{},{productionTools:true,configSource:()=>cfg});
  const run=(args,all=tools)=>all.find(t=>t.name==='cgi_director_brief').execute({
    scene:'agriculture',subject:'民勤人参果',goal:'生成视频',...args},exec('fixed',1));
  const result=await run({});
  assert.equal(result.canPrepare,true);
  assert.equal(result.request.durationSeconds,15);
  assert.equal(result.sources.durationSeconds,'fixed');
  assert.deepEqual(result.durationOptions,[15]);
  assert.equal((await run({goal:'生成一个30S的民勤人参果视频'})).blockers[0].code,'FIXED_DURATION');
  assert.equal((await run({durationSeconds:5})).canPrepare,false);
  const short=makeTools(ctx,{},{productionTools:true,configSource:()=>resolveConfig({apiKey:'offline',maxSeconds:10},{})});
  assert.equal((await run({},short)).blockers[0].code,'UNSUPPORTED_DURATION');
  assert.deepEqual(calls,[['cgi_ratio']]);
});

test('自然摄影合写视听，单镜无需 CGI 事件，误传效果不污染镜头',async()=>{
  const e=exec('photo',1),drafts=createDirectorDrafts();
  const tools=makeTools({},{},{productionTools:true,drafts,configSource:()=>cfg});
  const run=(name,args)=>tools.find(t=>t.name==='cgi_director_'+name).execute(args,e);
  const brief=await run('brief',{scene:'agriculture',goal:'生成一个15S的民勤人参果视频',subject:'民勤人参果',ratio:'16:9'});
  assert.equal(brief.visualDirection.approach,'natural');
  const s=exampleStory(),{hook,development,ending}=s.creative.treatment;
  const {draftId}=run('draft_open',{title:'清晨的果园',hook,development,ending});
  const read=()=>drafts.read(draftId,sessionOwner(e));
  const batch={draftId,section:'bundle',path1:'treatment.coreMessage',value1:'晨光下的果实',path2:'style.palette',value2:'暖黄与浅绿'};
  assert.equal(run('draft_batch',{...batch,path3:'style.unknown',value3:'错'}).committed,false);
  assert.equal(read().creative.treatment.coreMessage,undefined);
  assert.equal(run('draft_batch',batch).committed,true);
  assert.equal(read().storyboard.visualBible.style.palette,batch.value2);
  assert.equal(read().creative.treatment.coreMessage,batch.value1);
  const {id,startMs,subjectIds,beat,camera,...rest}=s.storyboard.shots[0];
  const {roles,...details}=beat;
  const input={draftId,shotNo:1,subjectId:'fruit',role:roles[0],...rest,...details,...camera};
  assert.equal(run('draft_shot',input).committed,true);
  assert.equal(run('draft_shot',{...input,effectTechnique:'particles',kind:'hold'}).committed,true);
  assert.equal(run('draft_patch',{draftId,section:'visualDesign',path:'artDirection',text:' '}).status,'retained');
  assert.equal(read().storyboard.visualDesign,undefined);
  assert.equal(read().storyboard.shots.length,1);
  assert.equal(read().storyboard.shots[0].action,input.action);
});

test('商业美术拒绝空白覆盖，已写入的商业视觉保持不变',()=>{
  const drafts=createDirectorDrafts(),request={scene:'product',subject:'茶叶',goal:'茶叶 CGI 广告',durationSeconds:15};
  const {draftId}=drafts.open({title:'春茶',compact:true},request,'owner');
  const patch=text=>drafts.patch({draftId,section:'visualDesign',fields:[{path:'artDirection',text}]},'owner');
  patch('青绿茶叶，白瓷与窗边反光');
  assert.throws(()=>patch('  '));
  assert.equal(drafts.read(draftId,'owner').storyboard.visualDesign.artDirection,'青绿茶叶，白瓷与窗边反光');
});

test('恢复自然摄影旧稿时过滤未写完的 CGI 字段，保留正文及其断点',()=>{
  const request={scene:'agriculture',subject:'民勤人参果',goal:'生成一个15S的民勤人参果视频',durationSeconds:15,ratio:'16:9'};
  let snapshot;
  const checkpoints={load:()=>structuredClone(snapshot),save:(_,owner,d)=>{snapshot=structuredClone(d);}};
  const drafts=createDirectorDrafts({checkpoints});
  const {draftId}=drafts.open({title:'果园',compact:true},request,'owner','original');
  drafts.patch({draftId,section:'treatment',fields:[{path:'hook',text:'清晨',chunk:0,more:true}]},'owner');
  snapshot.source.storyboard.visualDesign={artDirection:'残留'};
  snapshot.fragments.push([JSON.stringify(['visualDesign','','artDirection']),{chunks:[{text:'残留',more:true}],done:false}]);
  snapshot.lastWrite={section:'visualDesign',paths:['artDirection']};
  const resumed=createDirectorDrafts({checkpoints});
  const status=resumed.execute({action:'status',draftId},'owner');
  assert.equal(status.unfinishedCount,1);
  assert.equal(status.unfinished[0].section,'treatment');
  assert.equal(status.sections.visualDesign,false);
  assert.equal(snapshot.source.storyboard.visualDesign.artDirection,'残留');
  resumed.patch({draftId,section:'treatment',fields:[{path:'hook',text:'果园',chunk:1}]},'owner');
  const source=resumed.read(draftId,'owner');
  assert.equal(source.creative.treatment.hook,'清晨果园');
  assert.equal(source.storyboard.visualDesign,undefined);
});
