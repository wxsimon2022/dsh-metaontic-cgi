import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {sampleTargets,extractVideoFrames,videoFingerprint} from '../src/businesses/video/frame-sampler.js';
import {createVisualHost,visualEvidenceOutput} from '../src/platform/visual-host.js';
import {createVisualReviewService} from '../src/businesses/video/visual-review-service.js';
import {interpretVisualChecks,VISUAL_DIMENSIONS,CGI_VISUAL_DIMENSIONS,requiredVisualDimensions} from '../src/businesses/director/visual-review.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {makeTools} from '../src/platform/dsh.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {exampleStory} from './fixtures/storyboard.mjs';
import {cgiStory} from './fixtures/cgi-story.mjs';
import {metadataMp4} from './fixtures/mp4-metadata.mjs';

const cfg=resolveConfig({apiKey:'fixture-key'},{});
const sha=data=>createHash('sha256').update(data).digest('hex');
const hasFfmpeg=spawnSync('ffmpeg',['-version'],{windowsHide:true,stdio:'ignore'}).status===0;
const mockFrame=Buffer.from([255,216,255,224,0,16,255,217]); // mocked attachment store, NOT a valid image
function harness({vision=true,limit=16}={}){
  const events=[],images=new Map(),counters={saved:0,read:0,decoded:0};let enabled=vision;
  const attachments={imageLimits:{mediaTypes:['image/jpeg','image/png'],maxImagesPerMessage:limit,maxImageBytes:4*1024*1024,maxMessageImageBytes:20*1024*1024},
    async saveImage({data,mediaType,name}){counters.saved++;const ref={attachmentId:'host:'+sha(data),mediaType,bytes:data.length,width:320,height:180,name};images.set(ref.attachmentId,{ref,data});return ref;},
    async readImage(ref){counters.read++;return images.get(ref.attachmentId);}};
  const llm={async resolveModelInfo(){return {inputModalities:enabled?['text','image']:['text']};}};
  const exec={callId:'visual-sample-call',agent:{session:{id:'visual-session',header:{agentPreset:'metaontic-cgi-director'},requestHeader:()=>({config:{provider:'test-provider',model:'test-vision'}}),readEvents:async()=>events}}};
  const host=createVisualHost(()=>attachments,()=>llm);
  const deliver=(result,callId=exec.callId,content=visualEvidenceOutput.render({},result))=>events.push({type:'tool/result',data:{message:{role:'tool',source:{kind:'tool',callId},toolCallId:callId,content}}});
  return {exec,host,events,counters,deliver,images,attachments,llm,setVision:v=>enabled=v};
}
async function fixture(t,{media=metadataMp4(),store,source=exampleStory(),hostHarness=harness(),rawFile,config=cfg,attachmentLookup,referenceLookup}={}){
  const root=await mkdtemp(join(tmpdir(),'film-visual-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
  store=store??createStore(root);
  const {spec,digest}=compileDirectorSource(source,config.route,{attachmentLookup,referenceLookup});
  const owner=sessionOwner(hostHarness.exec),id=sha(owner+':'+digest),segmentId=spec.plan.segments[0].id;
  const file=store.outputPath(id,segmentId);await mkdir(dirname(file),{recursive:true});
  if(rawFile)media=await readFile(rawFile);
  await writeFile(file,media);
  const record={schemaVersion:1,id,owner,binding:config.binding,route:config.route,digest,spec,review:{digest,at:new Date().toISOString()},
    jobs:{[segmentId]:{state:'succeeded',taskId:'fixture-task',videoUrl:'https://example.test/video.mp4',localPath:file,bytes:media.length}},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  await store.write(record);
  const input={projectId:id,segmentId,action:'sample'};
  return {root,store,record,input,owner,file,media,...hostHarness};
}
function observations(evidence){
  return Object.keys(VISUAL_DIMENSIONS).map(dimension=>({dimension,status:dimension==='identity'?'uncertain':'no_issue_seen',frameIds:dimension==='identity'?[]:evidence.frames.slice(0,2).map(f=>f.frameId),observation:dimension==='identity'?'无可直接比较的实物参考':'测试观察：抽样中未见指定瑕疵。'}));
}
const fakeDecode=h=>async(_file,targets)=>{h.counters.decoded++;return targets.slice(0,4).map((timeMs,i)=>({timeMs,data:Buffer.concat([mockFrame,Buffer.from([i])])}));};

test('时间采样覆盖头尾与镜头中心，限制最多12帧并适配短片',()=>{
  const shots=[{startMs:0,endMs:2500},{startMs:2500,endMs:5000},{startMs:5000,endMs:7500},{startMs:7500,endMs:10000}];
  const times=sampleTargets(10000,shots);
  assert.equal(times[0],0);assert.equal(times.at(-1),9800);assert.ok(times.length<=12);
  for(const shot of shots)assert.ok(times.some(t=>t>=shot.startMs&&t<shot.endMs));
  assert.equal(sampleTargets(10000,shots,2).length,2);
  assert.throws(()=>sampleTargets(61000,shots),/60秒/);
});
test('真实 FFmpeg 解码合成测试视频并提供实际 PTS，不假写请求时间', {skip:!hasFfmpeg},async t=>{
  const root=await mkdtemp(join(tmpdir(),'film-ffmpeg-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const path=join(root,'test.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=17:duration=4','-an','-c:v','mpeg4','-threads','1',path],{windowsHide:true});
  const frames=await extractVideoFrames(path,[0,151,1175,3222]);
  assert.equal(frames.length,4);assert.equal(frames[0].timeMs,0);
  assert.ok(frames[1].timeMs>151);assert.ok(frames[1].timeMs-151<65);
  assert.ok(frames.every(f=>f.data[0]===255&&f.data[1]===216&&f.data.length>100));
  assert.notEqual(sha(frames[0].data),sha(frames[3].data));
  assert.equal(await videoFingerprint(path,(await stat(path)).size),sha(await readFile(path)));
  await assert.rejects(extractVideoFrames(path,[0,1000],{env:{METAONTIC_CGI_FFMPEG_PATH:join(root,'missing-ffmpeg')}}),/未安装 FFmpeg/);
});
test('原成片真实图片输出、发送凭据和七维报告：必须先有独立已投递工具结果，再记录审查',async t=>{
  const h=await fixture(t),service=createVisualReviewService({store:h.store,host:h.host,extract:fakeDecode(h)});
  const e=await service.inspect(h.input,h.owner,h.exec);
  assert.equal(e.status,'evidence_ready');assert.equal(e.frames.length,4);assert.equal(e.frames[0].timeMs,0);assert.equal(e.frames[0].plannedShotId,'s1');assert.equal(e.actualDurationMs,15000);
  assert.equal(h.counters.decoded,1);
  const content=visualEvidenceOutput.render({},e);assert.equal(content.filter(b=>b.type==='image').length,4);assert.equal(content.filter(b=>b.type==='image')[0].attachment.attachmentId,e.frames[0].image.attachmentId);
  const checks=observations(e);checks[0]={dimension:'appearance',status:'issue',severity:'major',frameIds:[e.frames[1].frameId],observation:'测试：果皮纹理与计划不符'};
  const request={projectId:h.input.projectId,segmentId:h.input.segmentId,evidenceId:e.evidenceId,checks};
  await assert.rejects(service.report(request,h.owner,h.exec),/未找到宿主实际投递/);
  h.deliver(e,'wrong-call-id');await assert.rejects(service.report(request,h.owner,h.exec),/未找到宿主实际投递/);
  h.deliver(e,h.exec.callId,content.filter(b=>b.type!=='image'));await assert.rejects(service.report(request,h.owner,h.exec),/未找到宿主实际投递/);
  h.deliver(e);
  const report=await service.report(request,h.owner,{...h.exec,callId:'later-report'});
  assert.equal(report.status,'issues_observed');assert.equal(report.issues[0].dimension,'appearance');
  assert.equal(report.issues[0].frames[0].timeMs,e.frames[1].timeMs);assert.equal(report.nextStep,'review_identity_or_story_then_replan');
  assert.equal((await service.inspect({...h.input,action:'read'},h.owner,h.exec)).reviewStatus,'issues_observed');
  assert.equal((await service.inspect(h.input,h.owner,h.exec)).status,'review_available');assert.equal(h.counters.decoded,1);
  const p=await h.store.read(h.input.projectId,h.owner);assert.equal(p.jobs[h.input.segmentId].taskId,'fixture-task');assert.equal(p.review.digest,p.digest);
  assert.ok(p.jobs[h.input.segmentId].visualReview);assert.ok(!JSON.stringify(p).includes('base64,'));
});
test('重复抽样复用已验证的持久图片，生成新投递凭据；跨会话、失效摘要、伪造帧/身份均拒绝',async t=>{
  const h=await fixture(t),service=createVisualReviewService({store:h.store,host:h.host,extract:fakeDecode(h)});
  const first=await service.inspect(h.input,h.owner,h.exec),secondExec={...h.exec,callId:'second'};
  const second=await service.inspect(h.input,h.owner,secondExec);
  assert.equal(h.counters.decoded,1);assert.equal(h.counters.saved,4);assert.notEqual(first.evidenceId,second.evidenceId);assert.deepEqual(first.frames,second.frames);
  await assert.rejects(service.inspect(h.input,'other-owner',h.exec),/当前会话/);
  const request={projectId:h.input.projectId,segmentId:h.input.segmentId,evidenceId:first.evidenceId,checks:observations(first)};
  await assert.rejects(service.report(request,h.owner,h.exec),/过期/);
  h.deliver(second,'second');const current={...request,evidenceId:second.evidenceId,checks:observations(second)};
  current.checks[0].frameIds=['imaginary'];await assert.rejects(service.report(current,h.owner,h.exec),/帧编号/);
  current.checks=observations(second);current.checks[1]={dimension:'identity',status:'no_issue_seen',frameIds:[second.frames[0].frameId],observation:'假定真实品种'};
  await assert.rejects(service.report(current,h.owner,h.exec),/没有实际身份参考/);
  current.checks=observations(second);current.checks[3].frameIds=[second.frames[0].frameId];await assert.rejects(service.report(current,h.owner,h.exec),/两个不同真实采样帧/);
  const altered=Buffer.from(h.media);altered[altered.length-1]^=1;await writeFile(h.file,altered);
  await assert.rejects(service.report({...current,checks:observations(second)},h.owner,h.exec),/视频发生变化/);
  assert.equal((await service.inspect({...h.input,action:'read'},h.owner,h.exec)).status,'not_reviewed');
});
test('无视觉模型、无宿主、错误解码及无可验证视频只返回限制，不保存虚构证据',async t=>{
  const h=await fixture(t,{hostHarness:harness({vision:false})});
  const service=createVisualReviewService({store:h.store,host:h.host,extract:fakeDecode(h)});
  assert.equal((await service.inspect(h.input,h.owner,h.exec)).status,'unavailable');assert.equal(h.counters.decoded,0);
  h.setVision(true);
  const failing=createVisualReviewService({store:h.store,host:h.host,extract:async()=>{throw Error('无法可靠解码成片');}});
  assert.match((await failing.inspect(h.input,h.owner,h.exec)).reason,/解码/);
  assert.equal((await h.store.read(h.input.projectId,h.owner)).jobs[h.input.segmentId].visualEvidence,undefined);
  assert.equal((await createVisualReviewService({store:h.store}).inspect(h.input,h.owner,h.exec)).status,'unavailable');
  await rm(h.file);await assert.rejects(service.inspect(h.input,h.owner,h.exec),/先下载/);
});
test('精确身份结论只接受实际可比的已绑定参考；单张或无证据不能确认动作',()=>{
  const receipt={frames:[{frameId:'f01',timeMs:100,plannedShotId:'s1'},{frameId:'f02',timeMs:2500,plannedShotId:'s2'}],references:[{referenceId:'photo',identityComparable:true}]};
  const checks=observations(receipt);
  checks[1]={dimension:'identity',status:'issue',severity:'major',frameIds:['f01'],referenceIds:['photo'],observation:'真实对比：参考外观与抽样外观尺寸结构不符。'};
  const report=interpretVisualChecks(receipt,checks);assert.equal(report.issues[0].referenceIds[0],'photo');assert.deepEqual(report.affectedShotIds,['s1']);
  checks[1].referenceIds=['other'];assert.throws(()=>interpretVisualChecks(receipt,checks),/未实际提供/);
});
test('通过 DSH 工具入口的实际图片结果渲染与已记录报告，不自动调用视频渠道',async t=>{
  const h=await fixture(t),tools=makeTools({}, {},{store:h.store,configSource:()=>cfg,visualHost:h.host,visualSampler:{extract:fakeDecode(h)},clientFactory:()=>{throw Error('不应调用视频渠道');}});
  const evidenceTool=tools.find(t=>t.name==='cgi_video_visual_evidence'),reportTool=tools.find(t=>t.name==='cgi_video_visual_report');
  const evidence=await evidenceTool.execute(h.input,h.exec);
  assert.equal(evidence.status,'evidence_ready');const content=evidenceTool.output.render({},evidence);h.deliver(evidence,h.exec.callId,content);
  const report=await reportTool.execute({...h.input,action:undefined,evidenceId:evidence.evidenceId,checks:observations(evidence)},h.exec).catch(()=>null);
  assert.equal(report,null); // action is not allowed on the report contract
  const actual=await reportTool.execute({projectId:h.input.projectId,segmentId:h.input.segmentId,evidenceId:evidence.evidenceId,checks:observations(evidence)},h.exec);
  assert.equal(actual.status,'no_issue_seen_in_samples');
});
test('真实视频抽样集成（本地合成测试片+模拟DSH附件；不调用实际视觉或视频模型）',{skip:!hasFfmpeg},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'film-visual-real-'));t.after(()=>rm(temp,{recursive:true,force:true}));
  const path=join(temp,'real-test.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=17:duration=10','-an','-c:v','mpeg4','-threads','1',path],{windowsHide:true});
  const h=await fixture(t,{rawFile:path});
  const service=createVisualReviewService({store:h.store,host:h.host});
  const result=await service.inspect(h.input,h.owner,h.exec);
  assert.equal(result.status,'evidence_ready');assert.equal(result.actualDurationMs,10000);assert.ok(result.frames.length>=8);
  assert.ok(result.frames.at(-1).timeMs>9500);assert.ok(result.frames.every(f=>h.images.get(f.image.attachmentId).data.length>100));
  assert.ok(result.context.expectedDurationMs!==result.actualDurationMs);
});

test('实际绑定的本会话身份附件作为图像块提供，URL及未绑定图片不自动进入审查',async t=>{
  const hostHarness=harness();
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9HcAAAAASUVORK5CYII=','base64');
  const photo=await hostHarness.attachments.saveImage({data:bytes,mediaType:'image/png',name:'product.png'});
  const source=exampleStory();
  source.storyboard.references=[{id:'photo',kind:'image',role:'reference_image',attachmentId:photo.attachmentId,scope:'product_full'},
    {id:'mood',kind:'image',role:'reference_image',url:'https://example.test/mood.png',source:'unverified',scope:'style'}];
  source.storyboard.visualBible.subjects[0].basis='reference';source.storyboard.visualBible.subjects[0].referenceIds=['photo'];
  source.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['photo','mood']}];
  const config=resolveConfig({apiKey:'fixture-key',inlineImages:true,referenceImages:true},{});
  const h=await fixture(t,{source,config,hostHarness,attachmentLookup:id=>id===photo.attachmentId?photo:null});
  const resolved=[];
  const materials={async resolve(ids){resolved.push(...ids);return new Map([[photo.attachmentId,{...photo,data:bytes}]]);}};
  const service=createVisualReviewService({store:h.store,host:h.host,materials,extract:fakeDecode(h)});
  const evidence=await service.inspect(h.input,h.owner,h.exec);
  assert.equal(evidence.status,'evidence_ready');assert.equal(evidence.references.length,1);assert.equal(evidence.references[0].referenceId,'photo');
  assert.equal(evidence.references[0].identityComparable,true);assert.deepEqual(resolved,[photo.attachmentId]);
  const blocks=visualEvidenceOutput.render({},evidence);
  assert.equal(blocks.filter(b=>b.type==='image').at(-1).attachment.attachmentId,photo.attachmentId);
  h.deliver(evidence);
  const checks=observations(evidence);checks[1]={dimension:'identity',status:'issue',severity:'major',frameIds:[evidence.frames[1].frameId],referenceIds:['photo'],observation:'模拟比对：该样本与参考图片的可见外观有差异。'};
  const result=await service.report({projectId:h.input.projectId,segmentId:h.input.segmentId,evidenceId:evidence.evidenceId,checks},h.owner,h.exec);
  assert.equal(result.status,'issues_observed');assert.equal(result.issues[0].dimension,'identity');
});

test('商品 CGI 抽样优先高潮两时点；真实交付的报告要求十维，旧报告仍七维且不自动重拍',async t=>{
 const shots=[{id:'s1',startMs:0,endMs:2500},{id:'s2',startMs:2500,endMs:5500},{id:'s3',startMs:5500,endMs:8000},{id:'s4',startMs:8000,endMs:10000}];
 const points=sampleTargets(10000,shots,8,{climaxShotId:'s3'});
 assert.ok(points.includes(6125));assert.ok(points.includes(7375));assert.ok(points.length<=8);
 assert.equal(points[0],0);assert.equal(points.at(-1),9800);
 const f=await fixture(t,{source:cgiStory()});
 const visual=createVisualReviewService({store:f.store,host:f.host,extract:fakeDecode(f)});
 const e=await visual.inspect(f.input,f.owner,f.exec);
 assert.equal(e.status,'evidence_ready');assert.equal(Object.keys(e.context.requiredReviewDimensions).length,10);
 assert.equal(e.context.commercialVisual.proofShotId,'s2');assert.equal(e.context.commercialVisual.climaxShotId,'s3');assert.equal(e.context.commercialVisual.heroShotId,'s4');
 assert.equal(e.context.commercialVisual.feature.aspect,'exterior');
 assert.equal(e.context.commercialVisual.productionDesign.peak.target,'product_feature');
 assert.ok(e.context.commercialVisual.productionDesign.heroComposition);
 f.deliver(e);
 const base=observations(e),args={projectId:f.input.projectId,segmentId:f.input.segmentId,evidenceId:e.evidenceId};
 await assert.rejects(visual.report({...args,checks:base},f.owner,f.exec),/10 个视觉维度/);
 const extended=[...base,...Object.keys(CGI_VISUAL_DIMENSIONS).map(dimension=>({dimension,status:'uncertain',frameIds:[],observation:'测试：当前样本证据不足'}))];
 const effect=extended.find(x=>x.dimension==='effect_relevance');Object.assign(effect,{status:'issue',severity:'major',frameIds:[e.frames[0].frameId],observation:'测试：背景光环取代产品动作'});
 await assert.rejects(visual.report({...args,checks:extended},f.owner,f.exec),/至少需要两个/);
 effect.frameIds=e.frames.slice(0,2).map(x=>x.frameId);
 const report=await visual.report({...args,checks:extended},f.owner,f.exec);
 assert.equal(report.checks.length,10);assert.equal(report.status,'issues_observed');assert.match(report.issues.at(-1).reviewFocus,/产品创意机制/);
 assert.equal(report.nextStep,'review_identity_or_story_then_replan');
 const same=await f.store.read(f.record.id,f.owner);assert.equal(same.jobs.seg1.taskId,'fixture-task');assert.equal(same.jobs.seg1.state,'succeeded');
 assert.equal(Object.keys(requiredVisualDimensions()).length,7);
 assert.equal(interpretVisualChecks({frames:e.frames,references:[]},base).checks.length,7);
});

test('CGI Director 2.0 实际样本整改及只读 A/B 对照：同原分镜独立任务，文件变更立即拒绝',async t=>{
 const f=await fixture(t,{source:cgiStory()}),visual=createVisualReviewService({store:f.store,host:f.host,extract:fakeDecode(f)});
 const first=await visual.inspect(f.input,f.owner,f.exec);f.deliver(first);
 const checks=e=>[...observations(e),...Object.keys(CGI_VISUAL_DIMENSIONS).map(dimension=>({dimension,status:'uncertain',frameIds:[],observation:'合成测试：证据不足'}))];
 const ca=checks(first),issue=ca.find(x=>x.dimension==='appearance');Object.assign(issue,{status:'issue',severity:'major',frameIds:[first.frames[0].frameId],observation:'合成测试：用户商品轮廓存在可见差异'});
 const r=await visual.report({projectId:f.record.id,segmentId:'seg1',evidenceId:first.evidenceId,checks:ca},f.owner,f.exec);
 assert.equal(r.revisionPlan.disposition,'identity_rework_before_delivery');assert.equal(r.revisionPlan.tasks[0].strategy,'verify_product_and_replan_source');
 assert.equal(r.revisionPlan.tasks[0].automaticSubmit,false);assert.equal(r.revisionPlan.tasks[0].sampledFrames[0].frameId,first.frames[0].frameId);
 const second=structuredClone(f.record);second.id=sha(f.record.id+':second-independent');second.jobs.seg1.taskId='fixture-task-b';
 second.jobs.seg1.localPath=f.store.outputPath(second.id,'seg1');
 await mkdir(dirname(second.jobs.seg1.localPath),{recursive:true});await writeFile(second.jobs.seg1.localPath,await readFile(f.file));await f.store.write(second);
 const args={projectA:f.record.id,projectB:second.id};
 await assert.rejects(visual.compare(args,f.owner,f.exec),/视觉报告/);
 const other=await visual.inspect({projectId:second.id,segmentId:'seg1',action:'sample'},f.owner,f.exec);f.deliver(other);
 await visual.report({projectId:second.id,segmentId:'seg1',evidenceId:other.evidenceId,checks:checks(other)},f.owner,f.exec);
 const comparison=await visual.compare(args,f.owner,f.exec);
 assert.equal(comparison.status,'samples_compared');assert.equal(comparison.identicalVideoBytes,true);assert.equal(comparison.dimensions.length,10);
 assert.equal(comparison.a.taskId,'fixture-task');assert.equal(comparison.b.taskId,'fixture-task-b');
 assert.equal(comparison.dimensions.find(x=>x.dimension==='appearance').a.status,'issue');assert.equal(comparison.winner,undefined);
 assert.equal((await f.store.read(f.record.id,f.owner)).jobs.seg1.state,'succeeded');
 const broken=await readFile(second.jobs.seg1.localPath);broken[broken.length-1]^=1;await writeFile(second.jobs.seg1.localPath,broken);
 await assert.rejects(visual.compare(args,f.owner,f.exec),/视觉报告/);
 await assert.rejects(visual.compare({projectA:f.record.id,projectB:f.record.id},f.owner,f.exec),/不同项目/);
});

test('冻结参考风格专项报告：对应实际抽样、证据不足、差异与整改候选，拒绝伪造覆盖',async t=>{
 const s=cgiStory(),profileId='a'.repeat(64);
 const p={profileId,techniques:['art_direction','rhythm','hero'].map(techniqueId=>({techniqueId,status:'observed',reusablePrinciple:'测试观察：由材质细节进入高辨识的主视觉',frames:[{id:'r1',timeMs:0},{id:'r2',timeMs:8000}]})),uncertainTechniques:['graphic']};
 s.creative.request.referenceStyleRequired=true;s.creative.request.referenceStyleProfileId=profileId;
 s.storyboard.visualDesign.motionDesign.referenceTransfer={profileId,adaptations:[
  {techniqueId:'art_direction',shotIds:['s1','s2','s3','s4'],originalDesign:'全片采用符合真实果皮的侧后柔光和深色背景'},
  {techniqueId:'rhythm',shotIds:['s1','s3'],originalDesign:'开场迅速显露主体，高潮空间运动收束减速'},
  {techniqueId:'hero',shotIds:['s4'],originalDesign:'最终可辨完整苹果与其自然果皮色泽'}]};
 const h=await fixture(t,{source:s,media:metadataMp4({ms:10000}),referenceLookup:id=>id===profileId?p:null});
 assert.equal(h.record.spec.quality.readyForReview,true,JSON.stringify(h.record.spec.quality.issues));
 const service=createVisualReviewService({store:h.store,host:h.host,extract:async(_file,targets)=>targets.map((timeMs,i)=>({timeMs,data:Buffer.concat([mockFrame,Buffer.from([i])])}))});
 const e=await service.inspect(h.input,h.owner,h.exec);
 assert.equal(e.context.referenceStyle.profileId,profileId);
 assert.equal(Object.keys(e.context.requiredReviewDimensions).length,13);
 const checks=Object.keys(e.context.requiredReviewDimensions).map(dimension=>({dimension,status:'uncertain',frameIds:[],observation:'测试：当前未核实对应证据'}));
 const relevant=e.frames.filter(f=>['s1','s3'].includes(f.plannedShotId));
 assert.ok(relevant.length>=2);
 checks.find(c=>c.dimension==='reference_motion').status='issue';
 Object.assign(checks.find(c=>c.dimension==='reference_motion'),{severity:'major',frameIds:relevant.slice(0,2).map(f=>f.frameId),observation:'测试：实际样本只有反复缓慢滚动，缺少预定的速度转折'});
 const req={projectId:h.input.projectId,segmentId:h.input.segmentId,evidenceId:e.evidenceId,checks};
 await assert.rejects(service.report(req,h.owner,h.exec),/未找到宿主实际投递/);
 h.deliver(e);
 const invalid=structuredClone(req);invalid.checks.find(c=>c.dimension==='reference_motion').frameIds=[relevant[0].frameId];
 await assert.rejects(service.report(invalid,h.owner,h.exec),/对应计划镜头/);
 const report=await service.report(req,h.owner,h.exec);
 assert.equal(report.referenceStyleAudit.status,'style_deviation_observed');
 assert.equal(report.referenceStyleAudit.profileId,profileId);
 assert.equal(report.revisionPlan.tasks[0].strategy,'review_reference_style_and_replan');
 assert.equal(report.revisionPlan.automaticSubmit,false);
 assert.equal((await service.inspect({...h.input,action:'read'},h.owner,h.exec)).referenceStyleAudit.status,'style_deviation_observed');
});
