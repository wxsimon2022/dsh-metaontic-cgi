import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {execFileSync} from 'node:child_process';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {resolveConfig,hash} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {productVisualContract,recommendPreviewMode} from '../src/businesses/director/product-visual-contract.js';
import {productMechanisms} from '../src/businesses/director/product-mechanisms.js';
import {referenceEventTargets,sampledTemporalFingerprint} from '../src/businesses/video/frame-sampler.js';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {createCreationCheckpoints} from '../src/platform/creation-checkpoints.js';
import {createVideoMonitor} from '../src/platform/video-monitor.js';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {openPublicMedia} from '../src/businesses/video/public-download.js';
import {parseSilence,listeningChecklist,inspectAudioSignal} from '../src/businesses/video/audio-review.js';
import {compilerPair} from '../src/businesses/director/cgi-review-loop.js';
import {buildBody} from '../src/businesses/video/spec.js';
const cfg=resolveConfig({apiKey:'test-only',referenceImages:true,inlineImages:true},{});
const modern=()=>applyCreativeLabFixture(cgiStory());
const sha=hash('fixture-image');
async function temp(t){const dir=await mkdtemp(join(tmpdir(),'cgi-v6-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}

test('CGI 6.0 仅实际绑定整品参考覆盖/冻结字节；风格和切面不得冒充整品',()=>{
  const source=modern(),s=source.storyboard,product=s.visualBible.subjects.find(x=>x.kind==='product');
  s.references=[{id:'ext',kind:'image',role:'reference_image',scope:'product_exterior',attachmentId:'ref-exterior',contentSha256:sha,source:'user_provided'},
    {id:'int',kind:'image',role:'reference_image',scope:'product_interior',url:'https://example.com/interior.jpg',source:'user_confirmed'},
    {id:'style',kind:'image',role:'reference_image',scope:'style',url:'https://example.com/style.jpg',source:'user_confirmed'}];
  product.referenceIds=['ext','int','style'];
  s.groups=[{id:'a',shotIds:s.shots.map(x=>x.id),referenceIds:['ext','int','style']}];
  const v=productVisualContract(s,{request:{productFidelity:'reference_required'}}).products[0];
  assert.equal(v.evidenceState,'byte_locked_exterior');assert.equal(v.interiorEvidence,true);
  assert.deepEqual(v.referenceScopes,['product_exterior','product_interior']);assert.deepEqual(v.coverage[0].frozen,['ext']);
  s.groups[0].referenceIds=['int','style'];
  const partial=productVisualContract(s,{request:{}}).products[0];assert.equal(partial.evidenceState,'illustration_or_partial');
});
test('素材包名称或已明确产地不符绝不绑定；正确名称可编译',()=>{
  const source=modern(),s=source.storyboard,product=s.visualBible.subjects.find(x=>x.kind==='product');
  s.references=[{id:'exterior',kind:'image',role:'reference_image',scope:'product_exterior',attachmentId:'actual-image'}];
  product.basis='reference';product.referenceIds=['exterior'];
  s.groups=[{id:'seg1',shotIds:s.shots.map(x=>x.id),referenceIds:['exterior']}];
  const meta={materialSource:'product_asset_pack',referenceScope:'product_exterior',contentSha256:sha,productName:product.name,productOrigin:source.creative.request.origin};
  const compile=m=>compileDirectorSource(source,cfg.route,{attachmentLookup:()=>m});
  assert.throws(()=>compile({...meta,productName:'其他不相关商品'}),/素材包名称/);
  assert.throws(()=>compile({...meta,productOrigin:'其他产地'}),/素材包产地/);
  assert.equal(compile(meta).spec.quality.productVisualContract.products[0].evidenceState,'byte_locked_exterior');
});
test('动态机制依品类且不声明事实，预演模式需明确同意',()=>{
  assert.notDeepEqual(productMechanisms('produce',{subject:'蜜瓜'}).candidates,productMechanisms('electronics',{subject:'耳机'}).candidates);
  assert.equal(recommendPreviewMode({goal:'高端广告大片'},cfg.route).suggestedMode,'master_only');
  assert.equal(recommendPreviewMode({goal:'广告',referenceStyleRequired:true},cfg.route).suggestedMode,'anchored');
  assert.equal(recommendPreviewMode({goal:'广告大片'},{}).suggestedMode,'quick');
  assert.equal(recommendPreviewMode({goal:'普通广告'},cfg.route).requiresUserSelection,true);
});
test('详细参考事件采样包含前/中/后近邻，覆盖首尾，真实 PTS 统计不声称剪切点',()=>{
  const targets=referenceEventTargets(10000,12,[3200,7700],[5200,5400]);
  assert.equal(targets.length,12);assert.equal(targets[0],0);assert.equal(targets.at(-1),9800);
  for(const t of [3200,7700]){assert(targets.includes(t));assert(targets.some(x=>x<t&&t-x<=220));assert(targets.some(x=>x>t&&x-t<=220));}
  const fingerprint=sampledTemporalFingerprint(targets.map(timeMs=>({timeMs})),10000);
  assert.equal(fingerprint.sampleCount,12);assert(fingerprint.nearbySamplePairs>=4);assert(fingerprint.maxUnobservedGapMs>0);
  assert(referenceEventTargets(10000,8,[],[]).length<=8);
});
test('编译器 v20 分层画面/声音且知情约束、真实转折、逐字话语不丢失，v19 可单变量对照',()=>{
  const s=modern();s.creative.request.generateAudio=true;s.creative.request.narration='天水花牛。';
  s.creative.request.pronunciations=[{term:'花牛',reading:'hua1 niu2'}];s.creative.request.constraints=['不得增加包装'];
  s.storyboard.shots[0].narration='天水花牛。';
  const a=compileDirectorSource(s,cfg.route,{compilerMode:'previous'}),b=compileDirectorSource(s,cfg.route,{compilerMode:'v19'});
  assert.equal(a.spec.compilerVersion,'seedance-storyboard-v20');assert.equal(b.spec.compilerVersion,'seedance-storyboard-v19');
  assert(compilerPair({spec:a.spec,route:cfg.route,binding:cfg.binding},{spec:b.spec,route:cfg.route,binding:cfg.binding}));
  const p=a.spec.plan.segments[0].prompt;for(const label of ['SUBJECT','ART','TIMELINE','CAMERA','AUDIO','GUARDS'])assert(p.includes(label));
  assert.match(p,/花牛 hua1 niu2/);assert(p.includes('“天水花牛。”'));assert(p.includes('不得增加包装'));
  assert(p.includes(s.storyboard.visualDesign.productionDesign.peak.turn));assert.equal(buildBody(a.spec,'seg1',cfg.route).content[0].text,p);
  assert.equal(a.spec.quality.readyForReview,true,JSON.stringify(a.spec.quality.issues));
  console.log('CGI6_COMPILER',JSON.stringify({v20:p.length,v19:b.spec.plan.segments[0].prompt.length}));
});
test('同一创作草稿重复打开及重启恢复不覆盖原字段；预检提示缺项，跨创作隔离',async t=>{
  const root=await temp(t),owner='a'.repeat(64),request=modern().creative.request,title='CGI 6 测试';
  const d=createDirectorDrafts({checkpoints:createCreationCheckpoints(root)}),a=d.open({title,compact:true},request,owner,'creation-1');
  d.patch({draftId:a.draftId,section:'treatment',fields:[{path:'coreMessage',text:'原有商品创意'}]},owner);
  assert.equal(d.open({title,compact:true},request,owner,'creation-1').draftId,a.draftId);
  const restarted=createDirectorDrafts({checkpoints:createCreationCheckpoints(root)});
  assert.equal(restarted.open({title,compact:true},request,owner,'creation-1').resumed,true);
  const status=restarted.execute({action:'status',draftId:a.draftId},owner);
  assert(status.preflight.missing.includes('treatment.hook'));assert(!status.preflight.missing.includes('treatment.coreMessage'));
  assert.equal(restarted.read(a.draftId,owner).creative.treatment.coreMessage,'原有商品创意');
  assert.notEqual(restarted.open({title,compact:true},request,owner,'creation-2').draftId,a.draftId);
});
test('后台对 succeeded 但无产物继续查询，短暂网络错误退避，取件失败刷新一次原任务',async()=>{
  const view=(state,resultAvailable,queryError)=>({segments:[{segmentId:'seg1',taskId:'task1',state,resultAvailable,queryError}]});
  let queried=0,downloads=0;
  const responses=[view('succeeded',false,{code:'NETWORK_UNKNOWN'}),view('succeeded',true),view('succeeded',true)];
  const monitor=createVideoMonitor({async status(){return responses[queried++];},async downloadResult(){downloads++;return downloads===1?{deliveryError:{code:'DOWNLOAD_FAILED'}}:{localPath:'ready.mp4'};}},{pause:async()=>{}});
  assert.equal((await monitor.start('p','seg1','owner',view('succeeded',false))).status,'monitoring');
  await new Promise(r=>setImmediate(r));assert.equal(queried,3);assert.equal(downloads,2);assert.equal(monitor.state('owner','p','seg1'),'idle');monitor.close();
});
test('真实服务持久化后台意图，重启仅原已提交任务恢复；无新 POST、变更绑定不恢复',async t=>{
  const root=await temp(t),store=createStore(root),source=modern(),compiled=compileDirectorSource(source,cfg.route),owner='a'.repeat(64);
  let posts=0,queries=0;
  const service=createVideoService({store,configSource:()=>cfg,ask:async()=>({approved:true}),clientFactory:()=>({async submit(){posts++;return {taskId:'fixture-task'};},async query(id){queries++;return {id,state:'succeeded',videoUrl:null};}})});
  const p=await service.prepare({...source,previewDigest:compiled.digest},owner);
  await service.review(p.projectId,owner);await service.submit(p.projectId,'seg1',owner);
  assert.equal(posts,1);assert.equal((await service.recoverMonitors()).length,0);
  assert.equal(await service.markMonitoring(p.projectId,'seg1',owner),true);
  const recovered=await service.recoverMonitors();assert.equal(recovered.length,1);assert.equal(recovered[0].taskId,'fixture-task');
  const first=await service.status(p.projectId,'seg1',owner);
  assert.equal(first.status,'awaiting_artifact');assert.equal(first.segments[0].deliveryState,'awaiting_artifact');
  const changed=createVideoService({store:createStore(root),configSource:()=>resolveConfig({apiKey:'different'},{})});
  assert.deepEqual(await changed.recoverMonitors(),[]);
  const restarted=createVideoService({store:createStore(root),configSource:()=>cfg});
  assert.equal((await restarted.recoverMonitors()).length,1);assert.equal(posts,1);assert.equal(queries,1);
});
test('真实本地取件固定公网 DNS，无授权头/重定向；混合私网或错误地址不连接',async()=>{
  const signal=AbortSignal.timeout(1000);
  await assert.rejects(openPublicMedia('https://example.com/v.mp4',{signal,resolve:async()=>[{address:'8.8.8.8'},{address:'127.0.0.1'}],request:()=>assert.fail('no network')}),/非公网/);
  await assert.rejects(openPublicMedia('https://127.0.0.1/v.mp4',{signal,request:()=>assert.fail('no network')}),/公网/);
  const response=await openPublicMedia('https://example.com/v.mp4',{signal,resolve:async()=>[{address:'8.8.8.8'}],request:(_url,opts,callback)=>{
    assert.equal(opts.headers,undefined);assert.equal(opts.agent,false);opts.lookup('ignored',{},(_err,ip)=>assert.equal(ip,'8.8.8.8'));
    const req=new EventEmitter();queueMicrotask(()=>callback(Object.assign(new EventEmitter(),{statusCode:200,headers:{'content-type':'video/mp4'}})));return req;
  }});assert.equal(response.headers.get('Content-Type'),'video/mp4');
});
test('音频低电平提示不等于识别语音，真实台词时间段保留原文',()=>{
  const intervals=parseSilence('[silencedetect] silence_start: 0\n[silencedetect] silence_end: 2.95\n',3000);
  const list=listeningChecklist([{shotId:'s1',startMs:0,endMs:3000,spoken:[{line:'民勤'}],pronunciations:[]}],{status:'signal_measured',intervals});
  assert.equal(list[0].signalHint,'mostly_low_signal');assert.equal(list[0].spoken[0].line,'民勤');
  assert.equal(listeningChecklist(list,{status:'unavailable'})[0].signalHint,'not_measured');
});
test('本地 FFmpeg 合成静音 MP4 测得低电平；无FFmpeg时明确不可用',async t=>{
  try{execFileSync('ffmpeg',['-version'],{stdio:'ignore'});}catch{t.skip('local FFmpeg unavailable');return;}
  const file=join(await temp(t),'silence.mp4');
  execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=black:s=160x90:r=10','-f','lavfi','-i','anullsrc=r=22050:cl=mono','-t','2','-c:v','mpeg4','-c:a','aac','-y',file],{stdio:'ignore',timeout:10000});
  const actual=await inspectAudioSignal(file,{durationMs:2000});
  assert.equal(actual.status,'signal_measured');assert(actual.intervals.some(i=>i.endMs-i.startMs>=1500));
  assert.equal((await inspectAudioSignal(file,{durationMs:2000,env:{METAONTIC_CGI_FFMPEG_PATH:'relative'}})).status,'unavailable');
});
test('真实审核结果精简，不重复向模型发送分镜与执行提示词，状态和审核收据保留',async()=>{
  const {summarizeReview}=await import('../src/platform/plan-presentation.js');
  const input={projectId:'p',status:'reviewed',reviewDigest:'r',storyboard:{shots:[{action:'长内部文本'.repeat(60)}]},creative:{},quality:{},segments:[{segmentId:'s',state:'draft',prompt:'执行词'.repeat(100)}]};
  const result=summarizeReview(input);
  assert.equal(result.reviewDigest,'r');assert.equal(result.segments[0].state,'draft');assert.equal(result.storyboard,undefined);
  assert.equal(result.segments[0].prompt,undefined);assert(JSON.stringify(result).length<JSON.stringify(input).length*.3);
});
