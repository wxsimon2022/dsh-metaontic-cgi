import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir,hostname} from 'node:os';
import {join,dirname} from 'node:path';
import {resolveConfig,modelFamily,publicConfig} from '../src/providers/seedance/config.js';
import {createSeedanceClient,parseTask} from '../src/providers/seedance/client.js';
import {buildBody,normalizeSpec} from '../src/businesses/video/spec.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {downloadVideo} from '../src/businesses/video/download.js';
import {createQuestionAdapter,createVideoTools} from '../src/platform/video-tools.js';
import {exampleStory} from './fixtures/storyboard.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
const key='test-key-never-real';
const cfg=()=>resolveConfig({apiKey:key},{});
const exec={agent:{session:{id:'s1',header:{agentPreset:'metaontic-cgi-director'}}}};
const owner=sessionOwner(exec);
const spec=()=>({title:'民勤瓜田',ratio:'16:9',resolution:'720p',generateAudio:false,plan:{
  modelFamily:'seedance-2.0',totalDurationMs:15000,
  shots:[{id:'shot1',startMs:0,endMs:3000,purpose:'建立瓜田'},{id:'shot2',startMs:3000,endMs:15000,purpose:'产品英雄镜头'}],
  segments:[{id:'seg1',startMs:0,endMs:15000,prompt:'航拍瓜田，切到白兰瓜微距特写。',referenceIds:[]}],references:[]}});
const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(12)]);
async function fixture(t,{decisions=[true,true],client,configSource=cfg}={}){
  const dir=await mkdtemp(join(tmpdir(),'film-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=createStore(dir),events=[];
  let submitCount=0,queryCount=0;
  const fetcher=async(url,o)=>{
    events.push({url,method:o.method,body:o.body?JSON.parse(o.body):null});
    assert.equal(o.headers.Authorization,'Bearer '+key);
    if(o.method==='POST'){submitCount++;return json({id:'task-1'});}
    queryCount++;return json({id:'task-1',status:'succeeded',model:cfg().route.model,content:{video_url:'https://cdn.example.test/video.mp4'}});
  };
  const clientFactory=client??(c=>createSeedanceClient(c,fetcher));
  const service=createVideoService({store,configSource,clientFactory,ask:async()=>({approved:decisions.shift()===true}),
    download:(url,file,opts)=>downloadVideo(url,file,{...opts,fetcher:async(_url,o)=>{assert.equal(o.headers,undefined);return new Response(mp4,{headers:{'content-type':'video/mp4','content-length':String(mp4.length)}})}})});
  return {store,service,dir,events,counts:()=>({submitCount,queryCount})};
}
test('MetaOntic 和 Ark 配置：明确渠道，公开配置不泄漏密钥',()=>{
  const c=cfg();assert.equal(c.route.origin,'https://ai.bileego.com');assert.equal(c.route.maxSeconds,15);
  assert.equal(c.route.path,'/doubao/api/v3/contents/generations/tasks');assert.equal(modelFamily(c.route.model),'seedance-2.0');
  assert.ok(!JSON.stringify(publicConfig(c)).includes(key));
  const ark=resolveConfig({provider:'ark',model:'ep-test',modelFamily:'seedance-2.5',apiKey:key},{});assert.equal(ark.route.path,'/api/v3/contents/generations/tasks');assert.equal(ark.route.maxSeconds,30);
  assert.throws(()=>resolveConfig({provider:'ark',apiKey:key},{}));assert.throws(()=>resolveConfig({model:'doubao-seedance-2-0-mini-260615',modelFamily:'seedance-2.5'},{}));
});
test('生成体包含明确参数；仅支持实际绑定的素材和已启用模式',()=>{
  let s=spec();
  let v=normalizeSpec(s,cfg().route);let b=buildBody(v,'seg1',cfg().route);
  assert.equal(b.duration,15);assert.equal(b.generate_audio,false);assert.equal(b.content.length,1);
  s.plan.references=[{id:'i1',kind:'image',role:'first_frame',url:'https://cdn.example.test/in.jpg'}];s.plan.segments[0].referenceIds=['i1'];s.plan.segments[0].prompt='以图片1为首帧，向前推进。';
  v=normalizeSpec(s,cfg().route);b=buildBody(v,'seg1',cfg().route);assert.equal(b.content[1].role,'first_frame');
  s.plan.references[0].role='reference_image';assert.throws(()=>normalizeSpec(s,cfg().route),/全参考/);
  const allow=resolveConfig({apiKey:key,referenceImages:true},{});assert.equal(buildBody(normalizeSpec(s,allow.route),'seg1',allow.route).content[1].role,'reference_image');
  s.plan.references[0].url='https://127.0.0.1/img';assert.throws(()=>normalizeSpec(s,allow.route),/公网/);
});
test('结构生产能力严格校验，拒绝低于渠道上限、虚构素材、自定义字段',()=>{
  const s=spec();s.plan.segments[0].prompt='参考@图片2。';assert.throws(()=>normalizeSpec(s,cfg().route),/不存在/);
  s.plan.segments[0].prompt='测试';s.approved=true;assert.throws(()=>normalizeSpec(s,cfg().route),/未支持/);
  delete s.approved;const low=resolveConfig({apiKey:key,maxSeconds:10},{});assert.throws(()=>normalizeSpec(s,low.route),/时长限制/);
  s.generateAudio=true;const silent=resolveConfig({apiKey:key,allowAudio:false},{});assert.throws(()=>normalizeSpec(s,silent.route),/原生音频/);
});
test('完整流程：保存→审核→费用确认→提交一次→查询→本地下载，重开不重复提交',async t=>{
  const f=await fixture(t);let v=await f.service.prepare(spec(),owner);
  assert.equal(v.status,'draft');const id=v.projectId;
  assert.equal((await f.service.prepare(spec(),owner)).projectId,id);assert.equal(f.events.length,0);
  await assert.rejects(f.service.submit(id,'seg1',owner,exec),/审核/);
  v=await f.service.review(id,owner,exec);assert.equal(v.status,'reviewed');
  v=await f.service.submit(id,'seg1',owner,exec);assert.equal(v.segments[0].taskId,'task-1');
  await f.service.submit(id,'seg1',owner,exec);assert.equal(f.counts().submitCount,1);
  v=await f.service.status(id,'seg1',owner,exec);assert.equal(v.status,'segments_succeeded');
  v=await f.service.downloadResult(id,'seg1',owner,exec);const p=v.segments[0].localPath;
  assert.deepEqual(await readFile(p),mp4);
  assert.equal((await f.service.downloadResult(id,'seg1',owner,exec)).segments[0].localPath,p);
  const saved=await readFile(join(f.dir,'projects',id+'.json'),'utf8');assert.ok(!saved.includes(key));
  assert.equal((await f.service.list(owner)).length,1);
  await assert.rejects(f.service.read(id,'other-owner'),/不存在/);
});
test('审核取消及费用拒绝均不 POST',async t=>{
  const f=await fixture(t,{decisions:[false,true,false]});const {projectId:id}=await f.service.prepare(spec(),owner);
  assert.equal((await f.service.review(id,owner,exec)).status,'draft');
  await f.service.review(id,owner,exec);
  const v=await f.service.submit(id,'seg1',owner,exec);assert.equal(v.segments[0].state,'draft');assert.equal(f.counts().submitCount,0);
});
test('POST 网络异常，保存不确定状态并禁止重复提交；可关联已核实原任务',async t=>{
  let posts=0;
  const f=await fixture(t,{decisions:[true,true,true],client:()=>({async submit(){posts++;throw Error('timeout');},async query(id){return{id,state:'running',model:cfg().route.model,videoUrl:null};}})});
  const {projectId:id}=await f.service.prepare(spec(),owner);await f.service.review(id,owner,exec);
  let v=await f.service.submit(id,'seg1',owner,exec);assert.equal(v.status,'submission_unknown');
  v=await f.service.submit(id,'seg1',owner,exec);assert.equal(posts,1);
  v=await f.service.bindExisting(id,'seg1','task-recovered',owner,exec);assert.equal(v.segments[0].taskId,'task-recovered');assert.equal(v.status,'generating');assert.equal(posts,1);
});
test('密钥或配置改变后拒绝提交，即使已经审核',async t=>{
  let current=cfg();
  const f=await fixture(t,{configSource:()=>current});const {projectId:id}=await f.service.prepare(spec(),owner);await f.service.review(id,owner,exec);
  current=resolveConfig({apiKey:'another-key'},{});
  await assert.rejects(f.service.submit(id,'seg1',owner,exec),/变化/);assert.equal(f.counts().submitCount,0);
});
test('查询异常不能将已提交任务标记为失败或者自动重发',async t=>{
  let posts=0;
  const f=await fixture(t,{client:()=>({async submit(){posts++;return{taskId:'task1'};},async query(){throw Object.assign(Error('rate'),{code:'RATE_LIMIT'});}})});
  const {projectId:id}=await f.service.prepare(spec(),owner);await f.service.review(id,owner,exec);await f.service.submit(id,'seg1',owner,exec);
  const v=await f.service.status(id,'seg1',owner,exec);assert.equal(v.status,'generating');assert.equal(v.segments[0].queryError.code,'RATE_LIMIT');assert.equal(posts,1);
});
test('结果解析仅认任务ID和明确 video_url；不把参考图或输入链接当成成片',()=>{
  const x=parseTask({data:{id:'task',status:'succeeded',input:{video_url:'https://evil.example/ref.mp4'}}},'task');assert.equal(x.videoUrl,null);
  assert.throws(()=>parseTask({id:'other',status:'running'},'task'),/不匹配/);
  assert.throws(()=>parseTask({id:'task',status:'mystery'},'task'),/未知/);
  assert.equal(parseTask({id:'task',status:'failed',error:{code:'bad'}},'task').errorCode,'bad');
});
test('模拟宿主问答：拒绝自定义、无答复、关闭确认，仅接受精确选项',async()=>{
  let response={answers:[{id:'cgi_cost',selected:['同意']}]},policy='ask';
  const h={get(n){return n==='userQuestions'?{ask:async()=>response}:n==='approval'?{config:{policy}}:undefined;}};
  const ask=createQuestionAdapter(h);const q={id:'cgi_cost',header:'费用',question:'授权？',approveLabel:'同意',rejectLabel:'不'};
  assert.equal((await ask(exec,q)).approved,true);
  response={answers:[{id:'cgi_cost',selected:['同意'],custom:'请修改'}]};assert.equal((await ask(exec,q)).approved,false);
  response={answers:[]};assert.equal((await ask(exec,q)).approved,false);
  policy='never';response={answers:[{id:'cgi_cost',selected:['同意']}]};assert.equal((await ask(exec,q)).approved,false);
  assert.equal((await createQuestionAdapter({})(exec,q)).approved,false);
});
test('下载不接受 HTML 或伪装文件，不留下部分成品',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-download-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const target=join(dir,'x.mp4');await assert.rejects(downloadVideo('https://cdn.example.test/x',target,{fetcher:async()=>new Response('<html>bad</html>',{headers:{'content-type':'video/mp4'}})}),/MP4/);
  assert.deepEqual(await readdir(dir),[]);
});
test('重启后从同机死亡进程锁恢复，不重放提交',async t=>{
  const f=await fixture(t);const {projectId:id}=await f.service.prepare(spec(),owner);
  const dir=join(f.dir,'projects',id+'.lock');await mkdir(dir);await writeFile(join(dir,'owner.json'),JSON.stringify({host:hostname(),pid:2147483647}));
  const v=await f.service.review(id,owner,exec);assert.equal(v.status,'reviewed');assert.equal(f.counts().submitCount,0);
});

test('分段规划最小请求数且消除非法尾段；优先合法故事切点',async()=>{
  const {planDurations}=await import('../src/businesses/video/planning.js');
  assert.deepEqual(planDurations(16,{maxSeconds:15}).windows.map(x=>x.durationSeconds),[12,4]);
  assert.deepEqual(planDurations(31,{maxSeconds:15}).windows.map(x=>x.durationSeconds),[15,12,4]);
  assert.deepEqual(planDurations(30,{maxSeconds:15}).windows.map(x=>x.durationSeconds),[15,15]);
  assert.deepEqual(planDurations(16,{maxSeconds:15,preferredCutsSeconds:[8]}).windows.map(x=>x.durationSeconds),[8,8]);
  assert.throws(()=>planDurations(7,{minSeconds:4,maxSeconds:4}),/无法精确/);
  for(let total=4;total<=300;total++){
    const r=planDurations(total,{maxSeconds:15});
    assert.equal(r.windows.reduce((s,x)=>s+x.durationSeconds,0),total);
    assert.equal(r.requestCount,Math.ceil(total/15));
    assert.ok(r.windows.every(x=>x.durationSeconds>=4&&x.durationSeconds<=15));
  }
});
test('同时提交同一生成段只会取得一次费用确认并 POST 一次',async t=>{
  let release,started;const held=new Promise(r=>release=r),didStart=new Promise(r=>started=r);let posts=0;
  const f=await fixture(t,{client:()=>({async submit(){posts++;started();await held;return{taskId:'one'};},async query(){throw Error('unused');}})});
  const {projectId:id}=await f.service.prepare(spec(),owner);await f.service.review(id,owner,exec);
  const first=f.service.submit(id,'seg1',owner,exec);
  await didStart;
  await assert.rejects(f.service.submit(id,'seg1',owner,exec),/锁/);
  release();await first;assert.equal(posts,1);
});
test('同一剧本内容不变时复用项目，改稿创建新审核且旧授权不继承',async t=>{
  const f=await fixture(t);const p=await f.service.prepare(spec(),owner);await f.service.review(p.projectId,owner,exec);
  const edited=spec();edited.plan.segments[0].prompt='修改后的镜头';
  const newer=await f.service.prepare(edited,owner);assert.notEqual(p.projectId,newer.projectId);assert.equal(newer.status,'draft');
  await assert.rejects(f.service.submit(newer.projectId,'seg1',owner,exec),/审核/);
});
test('DSH 工具入口模拟问答服务取得两个确认，未授权时不能调用渠道',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-dsh-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=createStore(dir);
  const labels=[];let posts=0;
  const ctx={get(name){if(name==='approval')return {config:{policy:'ask'}};if(name==='userQuestions')return {ask:async({questions})=>{const q=questions[0];labels.push(q.id);return {answers:[{id:q.id,selected:[q.options[0].label]}]};}};}};
  const ts=createVideoTools(ctx,{},()=>{}, {store,configSource:cfg,clientFactory:()=>({submit:async()=>{posts++;return{taskId:'real-test'};}})});
  const map=new Map(ts.map(x=>[x.name,x]));
  const input=exampleStory();
  const {digest:previewDigest}=compileDirectorSource(input,cfg().route);
  const v=await map.get('cgi_video_prepare').execute({...input,previewDigest},exec);
  await assert.rejects(map.get('cgi_video_submit').execute({projectId:v.projectId,segmentId:'seg1',approved:true},exec),/审核/);
  assert.equal(posts,0);
  await map.get('cgi_video_review').execute({projectId:v.projectId},exec);
  await map.get('cgi_video_submit').execute({projectId:v.projectId,segmentId:'seg1'},exec);
  assert.deepEqual(labels,['cgi_review','cgi_cost']);assert.equal(posts,1);
});
test('多段独立生成：上一段无结果不得继续，下一段仍单独授权',async t=>{
  let posts=0,queries=0;
  const f=await fixture(t,{decisions:[true,true,false],client:()=>({async submit(){return{taskId:'task'+(++posts)};},async query(id){queries++;return{id,state:'succeeded',model:cfg().route.model,videoUrl:'https://cdn.example.test/'+id+'.mp4'};}})});
  const s=spec();s.plan.totalDurationMs=16000;s.plan.shots=[{id:'a',startMs:0,endMs:12000,purpose:'画面A'},{id:'b',startMs:12000,endMs:16000,purpose:'画面B'}];s.plan.segments=[{id:'one',startMs:0,endMs:12000,prompt:'产地',referenceIds:[]},{id:'two',startMs:12000,endMs:16000,prompt:'产品',referenceIds:[]}];
  const {projectId:id}=await f.service.prepare(s,owner);await f.service.review(id,owner,exec);
  await assert.rejects(f.service.submit(id,'two',owner,exec),/上一段/);
  await f.service.submit(id,'one',owner,exec);
  await assert.rejects(f.service.submit(id,'two',owner,exec),/上一段/);
  await f.service.status(id,'one',owner,exec);
  const v=await f.service.submit(id,'two',owner,exec);assert.equal(v.segments[1].state,'draft');assert.equal(posts,1);assert.equal(queries,1);
});
test('供应商 HTTP 及空响应不可伪造任务 ID，重定向被禁用',async()=>{
  const c=cfg();let calls=0;
  const client=createSeedanceClient(c,async(_u,request)=>{calls++;assert.equal(request.redirect,'error');return new Response('bad',{status:503});});
  await assert.rejects(client.submit({model:c.route.model}),/503/);assert.equal(calls,1);
  const missing=createSeedanceClient(c,async()=>json({request_id:'trace-only'}));
  await assert.rejects(missing.submit({model:c.route.model}),/任务 ID/);
});
test('没有密钥时配置可读，创建制作项目被阻止',async t=>{
  const f=await fixture(t,{configSource:()=>resolveConfig({},{} )});
  assert.equal(f.service.config().configured,false);
  await assert.rejects(f.service.prepare(spec(),owner),/尚未配置/);assert.equal(f.events.length,0);
});

import {waitForAnswer} from '../src/platform/question-wait.js';
test('宿主不响应时主动结束等待，迟到确认无效',async()=>{
  let finish,signal;
  const result=await waitForAnswer({ask:p=>{
    signal=p.signal;return new Promise(resolve=>{finish=resolve;});
  }},{},10);
  assert.equal(signal.aborted,true);
  finish({answers:[{selected:['同意']}]});
  assert.deepEqual(result,{timedOut:true});
});
test('审核与费用超时保留草案，恢复时仍须独立确认',async t=>{
  const f=await fixture(t);
  const {projectId:id}=await f.service.prepare(spec(),owner);
  const pending=createVideoService({store:f.store,configSource:cfg,ask:async()=>({timedOut:true})});
  assert.equal((await pending.review(id,owner,exec)).pendingConfirmation,'review');
  await assert.rejects(pending.submit(id,'seg1',owner,exec),/审核/);
  await f.service.review(id,owner,exec);
  assert.equal((await pending.submit(id,'seg1',owner,exec)).pendingConfirmation,'cost');
  assert.equal(f.events.length,0);
  await f.service.submit(id,'seg1',owner,exec);assert.equal(f.counts().submitCount,1);
});

test('生产提交自动查询和取件，单次授权后直接返回播放器，不再次提交',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cgi-auto-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const store=createStore(root),prompts=[];
  const ctx={get(name){if(name==='userQuestions')return {ask:async({questions:[q]})=>{
    prompts.push(q.id);return {answers:[{id:q.id,selected:[q.options[0].label]}]};
  }};}};
  let posts=0,queries=0,downloads=0;
  const tools=createVideoTools(ctx,{},()=>{},{
    productionTools:true,store,configSource:cfg,videoMonitor:{pause:async()=>{}},
    clientFactory:()=>({
      submit:async()=>{posts++;return {taskId:'only-task'};},
      query:async id=>{assert.equal(id,'only-task');return ++queries===1?{id,state:'running'}:{id,state:'succeeded',videoUrl:'https://cdn.example.test/only.mp4'};}
    }),
    download:(url,file,opts)=>downloadVideo(url,file,{...opts,fetcher:async()=>{downloads++;return new Response(mp4);}})
  });
  const tool=name=>tools.find(t=>t.name==='cgi_video_'+name);
  const source=exampleStory();
  const {projectId}=await tool('prepare').execute({...source,previewDigest:compileDirectorSource(source,cfg().route).digest},exec);
  await tool('review').execute({projectId},exec);
  const args={projectId,segmentId:'seg1'};
  const result=await tool('submit').execute(args,exec);
  assert.deepEqual(prompts,['cgi_review','cgi_cost']);
  assert.equal(result.delivery.bytes,mp4.length);
  assert.equal(tool('submit').output.presentationMeta(args,result).metaonticCgiVideo.projectId,projectId);
  await tool('submit').execute(args,exec);
  assert.deepEqual([posts,queries,downloads],[1,2,1]);
});

test('代理虚拟地址只允许固定 TOS 签名成片地址，拒绝混合内网解析和重定向',async()=>{
  const {openPublicMedia}=await import('../src/businesses/video/public-download.js');
  const host='ark-acg-cn-beijing.tos-cn-beijing.volces.com';
  const url='https://'+host+'/doubao-seedance-2-0-mini/demo.mp4?X-Tos-Algorithm=TOS4-HMAC-SHA256&X-Tos-SignedHeaders=host&X-Tos-Signature='+'a'.repeat(64)+'&X-Tos-Credential=test&X-Tos-Date=20261229T121119Z&X-Tos-Expires=86400';
  const resolve=async()=>[{address:'198.18.0.30'}];
  const deny=()=>assert.fail('禁止发起连接');
  for(const value of [url.split('?')[0],url.replace(host,'cdn.example.test'),url.replace('demo.mp4','demo.html')])
    await assert.rejects(openPublicMedia(value,{resolve,request:deny}),{code:'MEDIA_NON_PUBLIC'});
  await assert.rejects(openPublicMedia(url,{resolve:async()=>[...await resolve(),{address:'127.0.0.1'}],request:deny}),{code:'MEDIA_NON_PUBLIC'});
  await assert.rejects(openPublicMedia(url,{resolve,request:(_url,opts,cb)=>{
    assert.equal(opts.rejectUnauthorized,true);assert.equal(opts.servername,host);
    assert.equal(opts.headers,undefined);
    opts.lookup(host,{},(_,ip)=>assert.equal(ip,'198.18.0.30'));
    cb({statusCode:302,destroy(){}});return {on(){}};
  }}),{code:'MEDIA_HTTP',status:302});
});

test('生产模式拒绝其他时长的旧稿审核和提交，保留已提交任务查询',async t=>{
  const f=await fixture(t);
  const old=spec();
  old.plan.totalDurationMs=old.plan.shots[1].endMs=old.plan.segments[0].endMs=10000;
  const {projectId:id}=await f.service.prepare(old,owner);
  let asked=0;
  const service=createVideoService({store:f.store,configSource:cfg,enforceDuration:true,
    ask:async()=>{asked++;return {approved:false};},
    clientFactory:()=>({query:async()=>({id:'task-1',status:'running'})})});
  await assert.rejects(service.prepare(old,owner),/15 秒/);
  await assert.rejects(service.review(id,owner,exec),/15 秒/);
  await f.service.review(id,owner,exec);
  await assert.rejects(service.submit(id,'seg1',owner,exec),/15 秒/);
  assert.equal(asked,0);
  await f.service.submit(id,'seg1',owner,exec);
  await f.service.status(id,'seg1',owner,exec);
  assert.equal((await service.status(id,'seg1',owner,exec)).status,'segments_succeeded');
});
