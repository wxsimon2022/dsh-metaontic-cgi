import {ImageReadError} from '../src/providers/seedream/errors.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {cgiStory} from './fixtures/cgi-story.mjs';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {resolveImageConfig,SEEDREAM_MODEL} from '../src/providers/seedream/config.js';
import {createSeedreamClient,buildImageBody} from '../src/providers/seedream/client.js';
import {downloadImageBytes,publicIpv4} from '../src/providers/seedream/artifact.js';
import {createKeyframeService} from '../src/businesses/keyframe/service.js';
import {inspectImageBytes} from '../src/businesses/keyframe/image-file.js';
import {createKeyframeHost,keyframeImageOutput} from '../src/platform/keyframe-tools.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9HcAAAAASUVORK5CYII=','base64');
const owner='fixture-owner',exec={};
const cfg=resolveConfig({apiKey:'fixture-video-key',referenceImages:true,inlineImages:true},{});
const icfg=resolveImageConfig(cfg,{});
async function setup(t,{story=cgiStory(),host,download,materials,pause,artifact}={}){
  const dir=await mkdtemp(join(tmpdir(),'cgi-keyframes-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const videoStore=createStore(dir),store=createStore(join(dir,'keyframes'));
  const video=createVideoService({store:videoStore,configSource:()=>cfg,clientFactory:()=>{throw Error('must not create video client');}});
  const compiled=compileDirectorSource(story,cfg.route);
  assert.equal(compiled.spec.quality.readyForReview,true,JSON.stringify(compiled.spec.quality));
  const p=await video.prepare({...story,previewDigest:compiled.digest},owner);
  const calls={posts:[],statuses:0,artifacts:0,downloads:0,asks:[]};
  let allow=true,state='succeeded',artifactFail=false,submitFail=false,config=icfg;
  const service=createKeyframeService({videoStore,store,configSource:()=>config,host,materials,pause,
    ask:async(_e,q)=>{calls.asks.push(q);return {approved:allow};},
    download:async(...args)=>{calls.downloads++;return download?download(...args):png;},
    clientFactory:()=>({async submit(body){calls.posts.push(body);if(submitFail)throw Error('timeout');return {taskId:'image-'+calls.posts.length};},
      async status(){calls.statuses++;return {state};},async artifact(){calls.artifacts++;if(artifact)return artifact(calls.artifacts);if(artifactFail)throw Error('not ready');return png;}})});
  return {service,store,videoStore,p,calls,plan:(includeProof=false)=>service.plan({projectId:p.projectId,includeProof},owner),
    allow:x=>allow=x,state:x=>state=x,artifactFail:x=>artifactFail=x,submitFail:x=>submitFail=x,config:x=>config=x};
}
function withReference(){
  const s=cgiStory();
  s.storyboard.references=[{id:'actual',kind:'image',role:'reference_image',source:'user_confirmed',scope:'product_exterior',url:'https://example.com/actual.jpg'}];
  Object.assign(s.storyboard.visualBible.subjects[0],{basis:'reference',referenceIds:['actual']});
  s.storyboard.groups=[{id:'seg1',shotIds:s.storyboard.shots.map(s=>s.id),referenceIds:['actual']}];
  return s;
}
test('关键帧默认三张、可追加证据镜头，原分镜摘要、静态瞬间及真实比例保留',async t=>{
  const f=await setup(t),b=await f.plan();
  assert.equal(b.imageCount,3);
  assert.deepEqual(b.frames.map(x=>x.role),['opening','climax','hero']);
  assert.equal(b.size,'1424x800');assert.equal(b.sourceDigest,f.p.digest);
  assert.equal(b.frames[0].prompt,undefined);
  const detailed=await f.service.read(b.boardId,owner,true);
  assert.match(detailed.frames[0].prompt,/单一画面/);
  assert.match(detailed.frames[1].prompt,/高潮动态事件中间关键转折/);
  assert.match(detailed.frames[1].prompt,/天水花牛苹果/);
  assert.match(b.warnings.join(' '),/AI 示意/);
  assert.equal((await f.plan()).boardId,b.boardId);
  const expanded=await f.plan(true);assert.equal(expanded.imageCount,4);
  assert.deepEqual(expanded.frames.map(x=>x.role),['opening','proof','climax','hero']);
  assert.equal(f.calls.posts.length,0);assert.equal(f.calls.asks.length,0);
  await assert.rejects(f.service.read(b.boardId,'other'),/不存在|没有/);
  const record=await f.store.read(b.boardId,owner);record.plan.frames[0].prompt='tampered';await f.store.write(record);
  await assert.rejects(f.service.read(b.boardId,owner),/可验证/);
});
test('真实参考在一批费用确认后才读取；同一原分镜跨方案防止重复收费',async t=>{
  const f=await setup(t,{story:withReference()}),b=await f.plan();
  const input={boardId:b.boardId,frameIds:b.frames.map(x=>x.id)};
  f.allow(false);await f.service.submit(input,owner,exec);
  assert.equal(f.calls.downloads,0);assert.equal(f.calls.posts.length,0);
  f.allow(true);const submitted=await f.service.submit(input,owner,exec);
  assert.equal(f.calls.asks.length,2);assert.match(f.calls.asks[1].question,/3 张/);
  assert.equal(f.calls.downloads,1);assert.equal(f.calls.posts.length,3);
  assert.ok(submitted.frames.every(x=>x.state==='submitted'));
  for(const body of f.calls.posts){assert.equal(body.model,SEEDREAM_MODEL);assert.equal(body.n,1);assert.equal(body.size,'1424x800');assert.equal(body.image[0],'data:image/png;base64,'+png.toString('base64'));assert.equal(body.watermark,false);}
  await f.service.submit(input,owner,exec);assert.equal(f.calls.posts.length,3);assert.equal(f.calls.asks.length,2);
  const expanded=await f.plan(true);
  await assert.rejects(f.service.submit({boardId:expanded.boardId,frameIds:['kf_opening']},owner,exec),/重复付费/);
  await f.service.submit({boardId:expanded.boardId,frameIds:['kf_proof']},owner,exec);
  assert.equal(f.calls.posts.length,4);
});
test('任务查询、产物延迟、原图恢复、宿主真实附件及尺寸不符提示',async t=>{
  const meta=inspectImageBytes(png);
  const ref={attachmentId:'generated-attachment',name:'cgi-kf_opening.png',...meta};
  const host=createKeyframeHost(()=>({async saveImage({data}){assert.deepEqual(data,png);return ref;},async readImage(){return {ref,data:png};}}));
  const f=await setup(t,{host}),b=await f.plan(),args={boardId:b.boardId,frameId:'kf_opening'};
  await f.service.submit({boardId:b.boardId,frameIds:[args.frameId]},owner,exec);
  f.state('running');assert.equal((await f.service.status(args,owner,exec)).frames[0].state,'running');
  f.state('succeeded');f.artifactFail(true);
  assert.equal((await f.service.status(args,owner,exec)).frames[0].state,'artifact_pending');
  f.artifactFail(false);assert.equal((await f.service.status(args,owner,exec)).frames[0].state,'succeeded');
  const result=await f.service.getImage(args,owner,exec);
  assert.equal(result.status,'image_ready');assert.equal(result.source,'generated_keyframe');
  assert.equal(result.metadata.sha256,meta.sha256);assert.equal(result.metadata.sizeMismatch,true);assert.equal(result.metadata.ratioMismatch,true);
  assert.deepEqual(await readFile(result.localPath),png);
  assert.equal(keyframeImageOutput.render({},result).at(-1).type,'image');
  await rm(result.localPath);assert.equal((await f.service.status(args,owner,exec)).frames[0].state,'succeeded');
  assert.deepEqual(await readFile(result.localPath),png);
  await writeFile(result.localPath,Buffer.alloc(png.length));
  await assert.rejects(f.service.getImage(args,owner,exec));
  assert.equal((await f.service.status(args,owner,exec)).frames[0].state,'artifact_pending');
  assert.equal(f.calls.posts.length,1);
});
test('未知提交停止后续请求，重入不重复提交；更换账号不能继续旧任务',async t=>{
  const f=await setup(t),b=await f.plan(),input={boardId:b.boardId,frameIds:b.frames.map(x=>x.id)};
  f.submitFail(true);const r=await f.service.submit(input,owner,exec);
  assert.equal(r.frames[0].state,'submission_unknown');assert.equal(r.frames[1].state,'draft');
  assert.equal(f.calls.posts.length,1);
  await f.service.submit({...input,frameIds:['kf_opening']},owner,exec);
  await assert.rejects(f.service.submit(input,owner,exec),/混合授权/);
  f.config(resolveImageConfig(cfg,{METAONTIC_CGI_IMAGE_API_KEY:'other'}));
  await assert.rejects(f.service.submit({...input,frameIds:['kf_climax']},owner,exec),/账户或渠道/);
  assert.equal(f.calls.posts.length,1);
});
test('Seedream SDK 使用核实的请求路径、单图请求、独立产物取件；密钥不进图片下载',async()=>{
  const calls=[],downloads=[],replies=[{task_id:'abc'},{task_id:'abc',status:'running'},{task_id:'abc',status:'succeeded'},{artifacts:[{type:'image',content_url:'https://cdn.example.com/image.png'}]}];
  const client=createSeedreamClient(icfg,{fetcher:async(url,options)=>{calls.push({url,options});return Response.json(replies.shift());},download:async(...a)=>{downloads.push(a);return png;}});
  const body=buildImageBody({prompt:'静止商品',referenceIds:[]},'9:16');
  assert.equal(body.size,'800x1424');assert.deepEqual(await client.submit(body),{taskId:'abc'});
  assert.equal((await client.status('abc')).state,'running');assert.equal((await client.status('abc')).state,'succeeded');
  assert.deepEqual(await client.artifact('abc'),png);
  assert.deepEqual(calls.map(x=>[x.options.method,x.url]),[['POST','https://ai.bileego.com/v1/tasks/doubao'],['GET','https://ai.bileego.com/v1/tasks/abc'],['GET','https://ai.bileego.com/v1/tasks/abc'],['GET','https://ai.bileego.com/v1/tasks/abc/artifacts']]);
  assert.ok(calls.every(x=>x.options.headers.Authorization==='Bearer fixture-video-key'&&x.options.redirect==='error'));
  assert.equal(downloads.length,1);assert.equal(downloads[0][0],'https://cdn.example.com/image.png');assert.equal(downloads[0][1].apiKey,undefined);
  await assert.rejects(client.status('../private'),/ID/);
  const ark=resolveImageConfig({route:{provider:'ark'},apiKey:'ark-key'},{});
  assert.equal(ark.configured,false);
  assert.equal(resolveImageConfig({route:{provider:'ark'},apiKey:'ark-key'},{METAONTIC_CGI_IMAGE_API_KEY:'explicit'}).apiKey,'explicit');
});
test('安全取件拒绝非公网与不合法图片，宿主未验证附件时不返回图片块',async()=>{
  for(const ip of ['10.0.0.1','127.0.0.1','169.254.169.254','172.16.1.1','192.168.1.1','100.64.0.1','::1'])assert.equal(publicIpv4(ip),false);
  assert.equal(publicIpv4('8.8.8.8'),true);
  await assert.rejects(downloadImageBytes('https://example.com/a',{resolve:async()=>[{address:'127.0.0.1'}],request:()=>{throw Error('network prohibited');}}),/非公网/);
  await assert.rejects(downloadImageBytes('http://example.com/a'),/HTTPS/);
  assert.throws(()=>inspectImageBytes(Buffer.from('<html>fake</html>')),/图片|格式/);
  assert.throws(()=>inspectImageBytes(png.subarray(0,-3)));
  const host=createKeyframeHost(()=>({saveImage:async()=>({attachmentId:'fake'}),readImage:async()=>{throw Error('must not read');}}));
  assert.equal(await host.deliver({data:png,...inspectImageBytes(png)},{id:'kf_opening'},{}),null);
  assert.equal(keyframeImageOutput.render({},{status:'local_file_ready'}).some(x=>x.type==='image'),false);
});
test('实际 DSH 工具入口：单 Agent、宿主费用确认与生成图素材隔离',async t=>{
  const {makeTools}=await import('../src/platform/dsh.js');
  const {sessionOwner}=await import('../src/businesses/video/store.js');
  const dir=await mkdtemp(join(tmpdir(),'cgi-kf-dsh-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=createStore(dir),meta=inspectImageBytes(png),ref={attachmentId:'generated-keyframe-1',name:'cgi-kf_opening.png',...meta};
  let posts=0,approvals=0,approve=false;
  const events=[{type:'tool/result',data:{role:'tool',content:[{type:'image',attachment:ref}]}}];
  const session={id:'keyframe-session',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>events};
  const e={agent:{session}};
  const attachments={saveImage:async()=>ref,readImage:async()=>({ref,data:png})};
  const ctx={get(name){if(name==='attachments')return attachments;if(name==='approval')return {config:{policy:'ask'}};if(name==='userQuestions')return {ask:async({questions})=>{approvals++;const q=questions[0];assert.equal(q.id,'cgi_keyframe_cost');return {answers:[{id:q.id,selected:[q.options[approve?0:1].label]}]};}};}};
  const project=await createVideoService({store,configSource:()=>cfg}).prepare({...cgiStory(),previewDigest:compileDirectorSource(cgiStory(),cfg.route).digest},sessionOwner(e));
  const tools=new Map(makeTools(ctx,{}, {store,configSource:()=>cfg,imageConfigSource:()=>icfg,
    imageClientFactory:()=>({submit:async()=>({taskId:'task-'+(++posts)}),status:async()=>({state:'succeeded'}),artifact:async()=>png})}).map(x=>[x.name,x]));
  const invoke=(name,args)=>tools.get(name).execute(args,e);
  assert.throws(()=>tools.get('cgi_keyframes_config').execute({},{agent:{session:{id:'other',header:{agentPreset:'ordinary'}}}}),/切换/);
  const b=await invoke('cgi_keyframes_plan',{projectId:project.projectId});
  const input={boardId:b.boardId,frameIds:['kf_opening']};
  await invoke('cgi_keyframes_submit',input);assert.equal(posts,0);
  approve=true;const delivered=await invoke('cgi_keyframes_submit',input);assert.equal(posts,1);assert.equal(approvals,2);
  assert.equal(delivered.deliveries[0].status,'image_ready');
  assert.equal(tools.get('cgi_keyframes_submit').output.render({},delivered).at(-1).type,'image');
  const args={boardId:b.boardId,frameId:'kf_opening'};
  await invoke('cgi_keyframes_status',args);const result=await invoke('cgi_keyframes_get',args);
  assert.equal(result.status,'image_ready');assert.equal(tools.get('cgi_keyframes_get').output.render({},result).at(-1).type,'image');
  const catalog=await invoke('cgi_materials',{});
  assert.ok(!JSON.stringify(catalog).includes(ref.attachmentId));
});

test('一批关键帧共享查询窗口，延迟取件不重提；完成帧再次查询不请求渠道',async t=>{
 const f=await setup(t),b=await f.plan(),args={boardId:b.boardId,frameIds:b.frames.map(x=>x.id)};
 await f.service.submit(args,owner,exec);
 f.state('running');const running=await f.service.status(args,owner,exec);
 assert.ok(running.frames.every(x=>x.state==='running'));assert.equal(f.calls.statuses,3);
 f.state('succeeded');f.artifactFail(true);
 const pending=await f.service.status(args,owner,exec);assert.ok(pending.frames.every(x=>x.state==='artifact_pending'));
 f.artifactFail(false);const done=await f.service.status(args,owner,exec);assert.ok(done.frames.every(x=>x.state==='succeeded'));
 const counts=[f.calls.statuses,f.calls.artifacts];await f.service.status(args,owner,exec);assert.deepEqual([f.calls.statuses,f.calls.artifacts],counts);
 assert.equal(f.calls.posts.length,3);assert.equal(f.calls.asks.length,1);
 await assert.rejects(f.service.status({...args,frameId:args.frameIds[0]},owner,exec),/二选一/);
 await assert.rejects(f.service.status({...args,frameIds:[args.frameIds[0],args.frameIds[0]]},owner,exec),/不同 ID/);
});

test('原任务延迟产物、下载中断后在同一窗口自动恢复，不再提交和查询已成功任务',async t=>{
  const waits=[];
  const f=await setup(t,{pause:async ms=>waits.push(ms),artifact:n=>{
    if(n<3)throw new ImageReadError(n===1?'ARTIFACT_PENDING':'IMAGE_DOWNLOAD');
    return png;
  }});
  const {boardId}=await f.plan(),args={boardId,frameIds:['kf_hero']};
  await f.service.submit(args,owner,exec);
  const result=await f.service.status({...args,waitSeconds:90},owner,exec);
  assert.equal(result.frames.find(x=>x.id==='kf_hero').state,'succeeded');
  assert.equal(result.reason,undefined);
  assert.deepEqual(waits,[2000,4000]);
  assert.equal(f.calls.statuses,1);assert.equal(f.calls.posts.length,1);
});
test('无效原图立即停，网络异常退避有上限，不暴露错误原文',async t=>{
  for(const invalid of [true,false]){
    const f=await setup(t,{pause:async()=>{},artifact:()=>{
      if(invalid)return Buffer.from('not an image');
      throw Error('sensitive private failure');
    }});
    const {boardId}=await f.plan(),args={boardId,frameIds:['kf_hero']};
    await f.service.submit(args,owner,exec);
    const result=await f.service.status({...args,waitSeconds:90},owner,exec);
    const job=result.frames.find(x=>x.id==='kf_hero');
    assert.equal(job.queryError,invalid?'IMAGE_INVALID':'IMAGE_DOWNLOAD');
    assert.equal(job.retryable,!invalid);
    assert.equal(f.calls.artifacts,invalid?1:4);
    assert.doesNotMatch(JSON.stringify(result),/sensitive/);
  }
});
test('查询取消保留原任务，恢复后取件且无重复费用',async t=>{
  const abort=new AbortController();
  const f=await setup(t,{pause:async()=>abort.abort()});
  const {boardId}=await f.plan(),args={boardId,frameIds:['kf_hero']};
  await f.service.submit(args,owner,exec);
  f.state('running');
  const result=await f.service.status({...args,waitSeconds:90},owner,{signal:abort.signal});
  assert.match(result.reason,/取消/);
  f.state('succeeded');
  assert.equal((await f.service.status(args,owner,exec)).frames.find(x=>x.id==='kf_hero').state,'succeeded');
  assert.equal(f.calls.posts.length,1);
});
test('渠道返回未就绪、歧义、权限与错误格式分别处理',async()=>{
  for(const [data,code] of [[{artifacts:[]},'ARTIFACT_PENDING'],[{artifacts:[{type:'image'},{type:'image'}]},'IMAGE_AMBIGUOUS'],[null,'IMAGE_ACCESS'],[{},'IMAGE_RESPONSE']]){
    const client=createSeedreamClient(icfg,{fetcher:async()=>Response.json(data,{status:data?200:403})});
    await assert.rejects(client.artifact('task'),{code});
  }
});

test('多图共享窗口，永久错误不重试，另一张延迟后正常取回',async t=>{
  const f=await setup(t,{pause:async()=>{},artifact:n=>{
    if(n===1)throw new ImageReadError('IMAGE_ACCESS');
    if(n===2)throw new ImageReadError('ARTIFACT_PENDING');
    return png;
  }});
  const {boardId}=await f.plan(),args={boardId,frameIds:['kf_opening','kf_hero']};
  await f.service.submit(args,owner,exec);
  const board=await f.service.status({...args,waitSeconds:90},owner,exec);
  assert.equal(board.frames.find(x=>x.id==='kf_opening').retryable,false);
  assert.equal(board.frames.find(x=>x.id==='kf_hero').state,'succeeded');
  assert.equal(f.calls.artifacts,3);assert.equal(f.calls.posts.length,2);
});
test('产物接口暂时无内容时按待就绪处理，不触发下载',async()=>{
  for(const status of [202,204,404]){
    const client=createSeedreamClient(icfg,{fetcher:async()=>new Response(null,{status}),download:()=>assert.fail()});
    await assert.rejects(client.artifact('existing'),{code:'ARTIFACT_PENDING'});
  }
});

test('代理虚拟地址仅用于同任务官方签名原图，拒绝参考图、混合解析及重定向',async()=>{
  const taskId='task_demo',host='ai.bileego.com';
  const url='https://'+host+'/v1/tasks/'+taskId+'/artifacts/image-1/content?access=fixture';
  const resolve=async()=>[{address:'198.18.0.5'},{address:'198.19.0.7'}];
  const deny=()=>assert.fail('禁止发起连接');
  for(const value of [url.replace(host,'other.example.com'),url.replace(taskId,'task_other'),
    url.replace('image-1','image-2'),url.split('?')[0],url.replace('fixture',''),url+'&access=other']){
    await assert.rejects(downloadImageBytes(value,{taskId,resolve,request:deny}),{code:'IMAGE_DNS'});
  }
  await assert.rejects(downloadImageBytes(url,{resolve,request:deny}),{code:'IMAGE_DNS'});
  for(const address of ['127.0.0.1','8.8.8.8','10.0.0.1']){
    await assert.rejects(downloadImageBytes(url,{taskId,resolve:async()=>[...await resolve(),{address}],request:deny}),{code:'IMAGE_DNS'});
  }
  await assert.rejects(downloadImageBytes(url,{taskId,resolve,request:(_,opts,cb)=>{
    assert.equal(opts.rejectUnauthorized,true);assert.equal(opts.servername,host);
    assert.equal(opts.headers,undefined);
    opts.lookup(host,{},(_,ip)=>assert.equal(ip,'198.18.0.5'));
    cb({statusCode:302,headers:{},destroy(){}});return {on(){}};
  }}),{code:'IMAGE_REDIRECT'});
  const {Readable}=await import('node:stream');
  const client=createSeedreamClient(icfg,{
    fetcher:async(_,opts)=>{
      assert.equal(opts.method,'GET');
      return Response.json({task_id:taskId,artifacts:[{type:'image',content_url:url}]});
    },
    download:(value,opts)=>downloadImageBytes(value,{...opts,resolve,request:(_,options,cb)=>{
      cb(Object.assign(Readable.from([png]),{statusCode:200,headers:{}}));return {on(){}};
    }})
  });
  assert.deepEqual(await client.artifact(taskId),png);
});
