import {test} from 'node:test';
import assert from 'node:assert/strict';
import {corePrompt,loadRules} from '../src/core/prompt-loader.js';
import {createPerformanceTracker} from '../src/platform/performance.js';
import {createVideoMonitor} from '../src/platform/video-monitor.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {makeTools} from '../src/platform/dsh.js';

test('生产默认 focused，保留参考和介绍专项、完整知识可显式加载',()=>{
 const args={scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.0',campaignType:'brand_film',visualApproach:'cgi_tvc'};
 const tools=makeTools({},{}),rule=tools.find(t=>t.name==='cgi_director_rules'),exec={agent:{session:{id:'p',header:{agentPreset:'metaontic-cgi-director'}}}};
 const focused=rule.execute(args,exec),full=loadRules({...args,profile:'full'});
 assert.equal(focused.modules.length,6);assert.ok(corePrompt().length<6500);assert.ok(focused.instructions.length<full.instructions.length*.5);
 assert.ok(rule.execute({...args,referenceStyleRequired:true},exec).modules.includes('knowledge/reference-style.md'));
 assert.ok(rule.execute({...args,campaignType:'product_intro',visualApproach:'natural'},exec).modules.includes('knowledge/product-introduction.md'));
 assert.ok(rule.execute({...args,profile:'full'},exec).modules.includes('knowledge/cgi-creative-lab.md'));
 console.log('PERF_RULES',JSON.stringify({core:corePrompt().length,focused:focused.instructions.length,full:full.instructions.length,modules:focused.modules.length,fullModules:full.modules.length}));
});
test('聚合性能指标隔离会话，保持同步/异步结果与错误，不保留原始信息',async()=>{
 let clock=0;const tracker=createPerformanceTracker({clock:()=>clock,capacity:2}),exec=id=>({agent:{session:{id}}});
 const a=exec('a'),b=exec('b');
 const sync=tracker.wrap({name:'cgi_director_rules',execute(x){clock+=10;return x;}}),asyncTool=tracker.wrap({name:'cgi_video_status',async execute(){clock+=20;throw Error('private secret');}});
 const args={key:'secret test'};assert.equal(sync.execute(args,a),args);
 await assert.rejects(asyncTool.execute({},a),/private secret/);sync.execute({},b);
 const report=tracker.report(sessionOwner(a));assert.equal(report.phases.rules.wallMs,10);assert.equal(report.phases.video_io.failures,1);assert.equal(report.phases.video_io.wallMs,20);
 assert.doesNotMatch(JSON.stringify(report),/secret test|private secret/);assert.equal(tracker.report(sessionOwner(b)).phases.rules.calls,1);
 tracker.clear();assert.deepEqual(tracker.report(sessionOwner(a)).phases,{});
});
test('已有视频任务后台去重、只查询和取件、卸载可取消',async()=>{
 let resume,queried=0,downloaded=0;
 const running={segments:[{segmentId:'seg1',taskId:'existing',state:'running'}]},done={segments:[{segmentId:'seg1',taskId:'existing',state:'succeeded',resultAvailable:true}]};
 const monitor=createVideoMonitor({async status(){queried++;return done;},async downloadResult(){downloaded++;}},{pause:()=>new Promise(r=>resume=r)});
 assert.equal((await monitor.start('project','seg1','a',running)).status,'monitoring');
 assert.equal((await monitor.start('project','seg1','a',running)).deduplicated,true);
 resume();await new Promise(r=>setImmediate(r));
 assert.equal(queried,1);assert.equal(downloaded,1);assert.equal(monitor.state('a','project','seg1'),'idle');
 assert.equal((await monitor.start('project','seg1','a',{segments:[{segmentId:'seg1',state:'draft'}]})).status,'not_active');
 await monitor.start('project','seg1','a',running);monitor.close();resume();
 await new Promise(r=>setImmediate(r));assert.equal(queried,1);assert.equal(downloaded,1);
});

test('前台等待结束后保留后台取件，后续等待复用同一个下载',async()=>{
 let resume,downloads=0;
 const view=state=>({segments:[{segmentId:'s',taskId:'t',state,resultAvailable:state==='succeeded'}]});
 const monitor=createVideoMonitor({
   async status(){return view('succeeded');},
   async downloadResult(){downloads++;return {delivery:{bytes:15}};}
 },{pause:()=>new Promise(resolve=>{resume=resolve;})});
 const started=await monitor.start('p','s','a',view('queued'),{waitMs:5});
 assert.equal(started.status,'monitoring');
 const waiting=monitor.wait('a','p','s',1000);
 resume();
 assert.equal((await waiting).delivery.bytes,15);
 assert.equal(downloads,1);
 assert.equal(monitor.state('a','p','s'),'idle');
 monitor.close();
});

test('宿主提示词与按需模块统一使用 LF，Windows 检出不增加提示词预算',()=>{
 const rules=loadRules({scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.0',visualApproach:'cgi_tvc'});
 assert.doesNotMatch(corePrompt(),/\r/);
 assert.doesNotMatch(rules.instructions,/\r/);
});

test('创作时间线从宿主用户消息计时，工具间等待和重复取件不会导致虚报',async()=>{
  let now=100;
  const epoch=1798553463000,tracker=createPerformanceTracker({clock:()=>now,epoch});
  const exec={agent:{session:{id:'timeline',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>[
    {type:'turn/start',seq:2},{type:'user/message',seq:3,time:epoch+10,data:{source:{kind:'user'}}},
    {type:'user/message',seq:4,time:epoch+80,data:{source:{kind:'runtime-context'}}}]}}};
  const tools=makeTools({}, {},{performance:tracker});
  const {creationId}=await tools.find(t=>t.name==='cgi_director_brief').execute({
    scene:'agriculture',subject:'人参果',goal:'商品广告',ratio:'16:9',durationSeconds:15},exec);
  const call=(name,result)=>tracker.wrap({name,execute:()=>result}).execute({},exec);
  now=600;call('cgi_video_status',{creationId,segments:[]});
  now=950;call('cgi_video_download',{creationId,delivery:{bytes:100}});
  now=1200;call('cgi_video_download',{creationId,delivery:{bytes:100}});
  const trace=tracker.report(sessionOwner(exec)).creations[creationId];
  assert.deepEqual(trace.timeline,{from:'user_message',firstBriefMs:90,firstDeliveryMs:940});
  assert.equal(trace.wallMs,0);
});

test('缺少宿主时间从简报起算，方案仅记录首次可审核结果',()=>{
  let now=100;
  const creationId='a'.repeat(36),tracker=createPerformanceTracker({clock:()=>now,creationIdFor:()=>creationId});
  const exec={agent:{session:{id:'brief-only'}}};
  const call=(name,result)=>tracker.wrap({name,execute:()=>result}).execute({},exec);
  call('cgi_director_brief',{creationId});
  for(const readyForReview of [false,true,true]){
    now+=60;
    call('cgi_director_compile_draft',{quality:{readyForReview}});
  }
  assert.deepEqual(tracker.report(sessionOwner(exec)).creations[creationId].timeline,
    {from:'brief',firstBriefMs:0,firstPlanMs:120});
});

test('首份脚本与首份时间轴分开计时，未提交写入不计入',()=>{
  let now=0;
  const creationId='b'.repeat(36),exec={agent:{session:{id:'script-timing'}}};
  const tracker=createPerformanceTracker({clock:()=>now,creationIdFor:()=>creationId});
  const call=(name,result)=>tracker.wrap({name,execute:()=>result}).execute({},exec);
  call('cgi_director_brief',{creationId});
  for(const [time,kind,committed] of [[5,'outline',false],[40,'outline',true],[166,'timeline',true],[180,'timeline',true]]){
    now=time;call('cgi_director_draft_batch',{committed,scriptPreview:{kind}});
  }
  const {timeline}=tracker.report(sessionOwner(exec)).creations[creationId];
  assert.equal(timeline.firstScriptMs,40);
  assert.equal(timeline.briefToScriptMs,40);
  assert.equal(timeline.firstTimelineMs,166);
  assert.equal(timeline.firstPlanMs,undefined);
});

test('分镜和方案三分钟目标分别计数，首轮校验按创作去重，未完成不冒报',()=>{
  let now=0,creationId='a'.repeat(36);
  const tracker=createPerformanceTracker({clock:()=>now,creationIdFor:()=>creationId});
  const exec={agent:{session:{id:'planning'}}};
  const call=(name,result)=>tracker.wrap({name,execute:()=>result}).execute({},exec);
  const report=()=>tracker.report(sessionOwner(exec));
  const compile=readyForReview=>call('cgi_director_compile_draft',{quality:{readyForReview}});
  assert.equal(report().planning.firstPassPercent,null);
  call('cgi_director_brief',{creationId});
  now=180000;
  call('cgi_director_draft_shot',{committed:true,scriptPreview:{kind:'timeline'}});
  call('cgi_director_compile_draft',{status:'needs_revision'});
  now++;
  compile(true);
  assert.deepEqual(report().creations[creationId].checks,{attempts:2,firstPassed:false});
  creationId='b'.repeat(36);
  call('cgi_director_brief',{creationId});
  compile(true);
  compile(false);
  creationId='c'.repeat(36);
  call('cgi_director_brief',{creationId});
  call('cgi_director_draft_patch',{committed:false});
  assert.deepEqual(report().planning,{targetMs:180000,script:{targetMs:45000,completed:1,withinTarget:0},timeline:{completed:1,withinTarget:1},
    reviewable:{completed:2,withinTarget:1},checked:2,firstPassed:1,firstPassPercent:50});
});

test('离线回放仅执行白名单，按宿主时间对比，忽略失败写入与收费工具，不泄露正文',async()=>{
  const {replay,compareReports}=await import('../scripts/replay-director.mjs');
  const lines=[{type:'turn/start',time:1000}],token='private-replay-content';
  let id=0;
  function step(name,args,result,time,kind,isError=false){
    const callId=String(++id);
    lines.push({type:'tool/call',time:time-1,data:{callId,name:'cgi_'+name,arguments:JSON.stringify(args)}},
      {type:'tool/result',time,data:{message:{toolCallId:callId,isError,content:[{text:isError?result:JSON.stringify(result)}]},
        meta:kind?{metaonticCgiScript:{kind}}:{}}});
  }
  const request={goal:'商品广告',scene:'food',subject:'樱桃',ratio:'16:9',durationSeconds:15};
  step('director_brief',request,{request},1500);
  step('director_draft_open',{title:token,hook:'果皮',development:'果肩',ending:'整果'},{draftId:token,committed:true},46000,'outline');
  step('director_draft_open',{title:token},{draftId:token,resumed:true},47000);
  step('director_draft_patch',{draftId:token},{committed:false},48000);
  step('video_submit',{draftId:token},{},49000);
  step('director_compile_draft',{draftId:token},'value is not lossless JSON',50000,null,true);
  const result=await replay(lines.map(e=>JSON.stringify(e)));
  const {observed,replay:run}=result[0];
  assert.equal(observed.calls,5);
  assert.equal(observed.scriptMs,45000);
  assert.equal(observed.invalidOutputs,1);
  assert.equal(run.calls,3);
  assert.equal(run.skipped,2);
  assert.equal(run.invalidOutputs,0);
  assert.ok(!JSON.stringify(result).includes(token));
  const delta=compareReports(observed,{...observed,scriptMs:41000});
  assert.equal(delta.scriptMs,-4000);
  assert.equal(delta.reviewMs,null);
});
