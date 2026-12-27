import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {deflateSync} from 'node:zlib';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {productionDigest,buildBody} from '../src/businesses/video/spec.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {resolveImageConfig} from '../src/providers/seedream/config.js';
import {createKeyframeService} from '../src/businesses/keyframe/service.js';
import {createKeyframeWorkflow,keyframeCheckDimensions} from '../src/businesses/keyframe/workflow.js';
import {inspectImageBytes} from '../src/businesses/keyframe/image-file.js';
import {createKeyframeHost,keyframeEvidenceOutput} from '../src/platform/keyframe-tools.js';
import {createVisualHost} from '../src/platform/visual-host.js';
import {makeTools} from '../src/platform/dsh.js';
import {cgiStory} from './fixtures/cgi-story.mjs';

// Valid encoded synthetic test pixels, not actual generated product photos.
function png(color=20,w=1424,h=800){
  const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
  const chunk=(type,data)=>{const body=Buffer.concat([Buffer.from(type),data]),head=Buffer.alloc(4),tail=Buffer.alloc(4);head.writeUInt32BE(data.length);tail.writeUInt32BE(crc(body));return Buffer.concat([head,body,tail]);};
  const hdr=Buffer.alloc(13);hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=2;
  const raw=Buffer.alloc((w*3+1)*h,color);for(let i=0;i<h;i++)raw[i*(w*3+1)]=0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const cfg=resolveConfig({apiKey:'fixture-video-key',inlineImages:true,referenceImages:true},{}),icfg=resolveImageConfig(cfg,{});
const selectionEntry=(b,f)=>({boardId:b.boardId,frameId:f.id,assetId:f.asset.assetId});
function storyWithRealReference(){
  const s=cgiStory();s.storyboard.references=[{id:'actual',kind:'image',role:'reference_image',source:'user_confirmed',scope:'product_exterior',url:'https://example.com/actual.jpg'}];
  Object.assign(s.storyboard.visualBible.subjects[0],{basis:'reference',referenceIds:['actual']});
  s.storyboard.groups=[{id:'seg1',shotIds:s.storyboard.shots.map(s=>s.id),referenceIds:['actual']}];return s;
}
async function setup(t,{story=cgiStory(),configuration=cfg,wrongRatio=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'cgi-kf-workflow-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=createStore(dir);
  const calls={image:[],video:[],questions:[]},events=[],attachments=new Map();
  let approve=true,model='vision-test',state='succeeded',fail=false,config=configuration;
  const hostAttachments={imageLimits:{mediaTypes:['image/png','image/jpeg'],maxImagesPerMessage:8,maxMessageImageBytes:24*1024*1024,maxImageBytes:8*1024*1024},
    async saveImage({data,name}){const meta=inspectImageBytes(Buffer.from(data));const ref={attachmentId:'image-'+(attachments.size+1),name,...meta};attachments.set(ref.attachmentId,{ref,data:Buffer.from(data)});return ref;},
    async readImage(ref){return attachments.get(ref.attachmentId);}};
  const host=createKeyframeHost(()=>hostAttachments),visualHost=createVisualHost(()=>hostAttachments,()=>({resolveModelInfo:async()=>({inputModalities:['image']})}));
  const session={id:'workflow-test',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>events,requestHeader:()=>({config:{provider:'test',model}})};
  const e={callId:'sample-1',agent:{session}};
  const owner=sessionOwner(e),ask=async(_e,q)=>{calls.questions.push(q);return {approved:approve};};
  const videoClient=()=>({submit:async body=>{calls.video.push(body);return {taskId:'video-task-'+calls.video.length};}});
  const imageClient=()=>({submit:async body=>{calls.image.push(body);if(fail)throw Error('timeout');return {taskId:'task-'+calls.image.length};},
    status:async()=>({state}),artifact:async id=>png(Number(id.split('-').at(-1))*17,wrongRatio?16:1424,wrongRatio?16:800)});
  const video=createVideoService({store,configSource:()=>config,ask,clientFactory:videoClient});
  const compile=compileDirectorSource(story,config.route);assert.equal(compile.spec.quality.readyForReview,true,JSON.stringify(compile.spec.quality));
  const original=await video.prepare({...story,previewDigest:compile.digest},owner);
  const keys=createKeyframeService({videoStore:store,configSource:()=>resolveImageConfig(configuration,{}),ask,clientFactory:imageClient,host,download:async()=>png(150)});
  const workflow=createKeyframeWorkflow({videoStore:store,keyframes:keys,configSource:()=>config,keyframeHost:host,visualHost,ask});
  const plan=(includeProof=false)=>keys.plan({projectId:original.projectId,includeProof},owner);
  const generate=async(b,ids=b.frames.map(f=>f.id))=>{await keys.submit({boardId:b.boardId,frameIds:ids},owner,e);
    for(const frameId of ids)await keys.status({boardId:b.boardId,frameId},owner,e);
    return keys.read(b.boardId,owner);};
  const select=async(b,frames=b.frames.map(f=>selectionEntry(b,f)))=>workflow.select({baseBoardId:b.boardId,frames},owner);
  const deliver=evidence=>{
    const content=keyframeEvidenceOutput.render({},evidence);
    events.push({type:'tool/result',data:{message:{role:'tool',source:{kind:'tool'},toolCallId:e.callId,content}}});return content;
  };
  const checks=()=>keyframeCheckDimensions.map(d=>({dimension:d,status:'consistent',observation:'模拟视觉观察：所选合成测试图外观色调及设计对照。',frameIds:['kf_opening','kf_climax']}));
  return {store,keys,workflow,video,original,owner,e,plan,generate,select,deliver,checks,calls,events,host,visualHost,hostAttachments,
    imageClient,videoClient,approve:v=>approve=v,model:v=>model=v,state:v=>state=v,fail:v=>fail=v,config:v=>config=v,
    ctx:{get(name){if(name==='attachments')return hostAttachments;if(name==='approval')return {config:{policy:'ask'}};if(name==='userQuestions')return {ask:async({questions})=>{const q=questions[0];calls.questions.push(q);return {answers:[{id:q.id,selected:[q.options[approve?0:1].label]}]};}};}}};
}
test('单帧重绘保留版本，费用确认后才发送真实上一版，原参考优先且同草案防重复',async t=>{
  const f=await setup(t,{story:storyWithRealReference()}),base=await f.generate(await f.plan());
  const input={boardId:base.boardId,frameId:'kf_climax',change:'减少背景光环，突出真实表面微纹理'};
  const draft=await f.keys.revise(input,f.owner);assert.equal(draft.imageCount,1);assert.equal(draft.revision.number,2);
  assert.equal(draft.revision.usesParentImage,true);assert.equal(f.calls.image.length,3);
  assert.equal((await f.keys.revise(input,f.owner)).boardId,draft.boardId);
  f.approve(false);await f.keys.submit({boardId:draft.boardId,frameIds:['kf_climax']},f.owner,f.e);assert.equal(f.calls.image.length,3);
  f.approve(true);const revised=await f.generate(draft);assert.equal(f.calls.image.length,4);
  const previous=await f.keys.readAsset(selectionEntry(base,base.frames[1]),f.owner);
  const body=f.calls.image.at(-1);assert.equal(body.image.length,2);assert.equal(body.image[1],'data:image/png;base64,'+previous.saved.data.toString('base64'));
  assert.match(body.prompt,/上一版 AI 设计图/);assert.match(body.prompt,/减少背景光环/);
  assert.equal((await f.keys.read(base.boardId,f.owner)).frames[1].asset.assetId,base.frames[1].asset.assetId);
  const v3=await f.keys.revise({boardId:revised.boardId,frameId:'kf_climax',change:'改用柔和轮廓光',useParentImage:false},f.owner);
  assert.equal(v3.revision.number,3);const p=(await f.keys.read(v3.boardId,f.owner,true)).frames[0].prompt;
  assert.match(p,/减少背景光环/);assert.match(p,/改用柔和轮廓光/);assert.doesNotMatch(p,/上一版 AI 设计图/);
  await f.generate(v3);assert.equal(f.calls.image.at(-1).image.length,1);
  assert.equal(f.calls.video.length,0);
});
test('提交未知禁止重绘，明确失败允许新版本但不读不存在上一版',async t=>{
  const f=await setup(t),b=await f.plan();f.fail(true);
  await f.keys.submit({boardId:b.boardId,frameIds:['kf_opening']},f.owner,f.e);
  await assert.rejects(f.keys.revise({boardId:b.boardId,frameId:'kf_opening',change:'重新构图'},f.owner),/未知提交/);
  f.fail(false);f.state('failed');const r=await f.generate(b,['kf_climax']);
  assert.equal(r.frames[1].state,'failed');
  const revision=await f.keys.revise({boardId:b.boardId,frameId:'kf_climax',change:'减弱光效'},f.owner);
  assert.equal(revision.revision.usesParentImage,false);
});
test('同源多版本选择可混合原方案和扩充证据，拒绝错误资产、遗漏及跨会话',async t=>{
  const f=await setup(t),base=await f.generate(await f.plan()),child=await f.generate(await f.keys.revise({boardId:base.boardId,frameId:'kf_hero',change:'更大商品留白'},f.owner));
  const extra=await f.generate(await f.plan(true),['kf_proof']);
  const entries=[selectionEntry(base,base.frames[0]),selectionEntry(extra,extra.frames[1]),selectionEntry(base,base.frames[1]),selectionEntry(child,child.frames[0])];
  const s=await f.select(extra,entries);assert.deepEqual(s.frames.map(x=>x.version),[1,1,1,2]);
  assert.equal((await f.select(extra,entries)).selectionId,s.selectionId);
  await assert.rejects(f.select(extra,entries.slice(0,-1)),/每个镜头/);
  await assert.rejects(f.select(extra,entries.map((e,i)=>i?e:{...e,assetId:'a'.repeat(64)})),/资产/);
  await assert.rejects(f.workflow.read(s.selectionId,'other-owner'),/不存在/);
});
test('画幅不符的真实图片可以交付但不能选择绑定',async t=>{
  const f=await setup(t,{wrongRatio:true}),base=await f.generate(await f.plan());
  await assert.rejects(f.select(base),/画幅不匹配/);
});
test('真实多图证据及同模型检查：必须实际投递后才能保存四维可见性报告',async t=>{
  const f=await setup(t),base=await f.generate(await f.plan()),s=await f.select(base);
  const evidence=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(evidence.status,'evidence_ready');assert.equal(evidence.frames.length,3);
  const request={selectionId:s.selectionId,evidenceId:evidence.evidenceId,checks:f.checks()};
  await assert.rejects(f.workflow.report(request,f.owner,f.e),/实际接收/);
  const output=f.deliver(evidence);assert.equal(output.filter(b=>b.type==='image').length,3);
  f.model('other');await assert.rejects(f.workflow.report(request,f.owner,f.e),/同一模型/);f.model('vision-test');
  const bad=f.checks();bad[0].frameIds=['kf_opening'];await assert.rejects(f.workflow.report({...request,checks:bad},f.owner,f.e),/观察|依据/);
  const attachment=await f.hostAttachments.readImage(evidence.frames[0].image),originalBytes=Buffer.from(attachment.data);
  attachment.data[attachment.data.length-1]^=1;
  await assert.rejects(f.workflow.report(request,f.owner,f.e),/字节已变化/);
  attachment.data=originalBytes;
  const report=await f.workflow.report(request,f.owner,f.e);assert.equal(report.status,'consistent');
  assert.equal(report.source,'current_agent_keyframes');assert.equal(report.checks.length,4);
  assert.equal((await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e)).status,'review_available');
  assert.equal(f.calls.video.length,0);assert.equal(f.calls.image.length,3);
});
test('绑定真实已选图，生成独立视频草案；独立审核、费用和最终请求严格保留真实参考顺序',async t=>{
  const f=await setup(t,{story:storyWithRealReference()}),base=await f.generate(await f.plan()),selection=await f.select(base);
  const e=await f.workflow.inspect({selectionId:selection.selectionId},f.owner,f.e);f.deliver(e);
  await f.workflow.report({selectionId:selection.selectionId,evidenceId:e.evidenceId,checks:f.checks()},f.owner,f.e);
  f.approve(false);const rejected=await f.workflow.bind({selectionId:selection.selectionId},f.owner,f.e);assert.equal(rejected.status,'not_approved');
  f.approve(true);const draft=await f.workflow.bind({selectionId:selection.selectionId},f.owner,f.e);
  assert.notEqual(draft.projectId,f.original.projectId);assert.equal(draft.status,'draft');assert.equal(draft.reviewDigest,null);assert.equal(draft.resolution,'480p');
  assert.match(draft.segments[0].prompt,/@图片2：AI 设计关键帧/);assert.match(draft.segments[0].prompt,/@图片4：AI 设计关键帧/);
  assert.equal((await f.workflow.bind({selectionId:selection.selectionId},f.owner,f.e)).projectId,draft.projectId);
  assert.equal(f.calls.video.length,0);assert.equal((await f.store.read(f.original.projectId,f.owner)).spec.keyframeBinding,undefined);
  await assert.rejects(f.video.submit(draft.projectId,'seg1',f.owner,f.e),/审核/);
  await f.video.review(draft.projectId,f.owner,f.e);f.approve(false);
  await f.video.submit(draft.projectId,'seg1',f.owner,f.e);assert.equal(f.calls.video.length,0);
  f.approve(true);
  const a=await f.keys.readAsset(selectionEntry(base,base.frames[0]),f.owner),raw=await readFile(a.saved.localPath);
  await writeFile(a.saved.localPath,Buffer.alloc(raw.length));await assert.rejects(f.video.submit(draft.projectId,'seg1',f.owner,f.e));assert.equal(f.calls.video.length,0);
  await writeFile(a.saved.localPath,raw);const result=await f.video.submit(draft.projectId,'seg1',f.owner,f.e);
  assert.equal(result.segments[0].state,'queued');assert.equal(f.calls.video.length,1);
  const body=f.calls.video[0];assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(body.ratio,'16:9');assert.equal(body.content.length,5);
  assert.equal(body.content[1].image_url.url,'https://example.com/actual.jpg');
  for(let i=0;i<3;i++){const source=await f.keys.readAsset(selectionEntry(base,base.frames[i]),f.owner);
    assert.equal(body.content[i+2].role,'reference_image');assert.equal(body.content[i+2].image_url.url,'data:image/png;base64,'+source.saved.data.toString('base64'));}
  assert.match(f.calls.questions.at(-1).question,/3 张已确认 AI 关键帧/);
});
test('人工确认是独立显式模式；渠道参考能力未开启不允许降级',async t=>{
  const f=await setup(t),base=await f.generate(await f.plan()),s=await f.select(base);
  await assert.rejects(f.workflow.bind({selectionId:s.selectionId},f.owner,f.e),/人工确认/);
  const draft=await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e);
  assert.equal(draft.keyframeBinding.approval.mode,'manual_confirmed');assert.match(f.calls.questions.at(-1).question,/未审查/);assert.equal(f.calls.video.length,0);
  const off=await setup(t,{configuration:resolveConfig({apiKey:'fixture-video-key'},{})}),b=await off.generate(await off.plan()),selection=await off.select(b);
  await assert.rejects(off.workflow.bind({selectionId:selection.selectionId,manualReview:true},off.owner,off.e),/本地图片及全参考能力/);
  assert.equal(off.calls.video.length,0);
});
test('实装 DSH 工具链：选择、真实证据、绑定草案和视频费用确认，默认隐藏提示词',async t=>{
  const f=await setup(t),tools=new Map(makeTools(f.ctx,{}, {store:f.store,configSource:()=>cfg,imageConfigSource:()=>icfg,
    imageClientFactory:f.imageClient,clientFactory:f.videoClient,keyframeHost:f.host,visualHost:f.visualHost}).map(x=>[x.name,x]));
  const invoke=(name,args)=>tools.get(name).execute(args,f.e);
  const base=await f.generate(await f.plan());
  const s=await invoke('cgi_keyframes_select',{baseBoardId:base.boardId,frames:base.frames.map(x=>selectionEntry(base,x))});
  const ev=await invoke('cgi_keyframes_consistency',{action:'sample',selectionId:s.selectionId});
  assert.equal(tools.get('cgi_keyframes_consistency').output.render({},ev).filter(x=>x.type==='image').length,3);
  f.deliver(ev);
  await invoke('cgi_keyframes_consistency_report',{selectionId:s.selectionId,evidenceId:ev.evidenceId,checks:f.checks()});
  const draft=await invoke('cgi_keyframes_bind',{selectionId:s.selectionId});assert.equal(draft.segments[0].prompt,undefined);
  assert.equal(draft.keyframeBinding.frames.length,3);
  await invoke('cgi_video_review',{projectId:draft.projectId});
  await invoke('cgi_video_submit',{projectId:draft.projectId,segmentId:'seg1'});
  assert.equal(f.calls.video.length,1);
  const catalog=await invoke('cgi_materials',{});assert.ok(!JSON.stringify(catalog).includes(ev.frames[0].image.attachmentId));
});


test('一致性问题不可冒充通过；用户明确人工接受才绑定，仍不触发生成',async t=>{
  const f=await setup(t),b=await f.generate(await f.plan()),s=await f.select(b),e=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  f.deliver(e);const checks=f.checks();checks[0].status='issue';checks[0].observation='模拟：不同设计图中的商品表面不一致';
  const report=await f.workflow.report({selectionId:s.selectionId,evidenceId:e.evidenceId,checks},f.owner,f.e);
  assert.equal(report.status,'issues_found');
  await assert.rejects(f.workflow.bind({selectionId:s.selectionId},f.owner,f.e),/人工确认/);
  f.approve(false);assert.equal((await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e)).status,'not_approved');
  f.approve(true);const draft=await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e);
  assert.equal(draft.keyframeBinding.approval.reviewStatus,'issues_found');assert.equal(draft.keyframeBinding.approval.mode,'manual_confirmed');
  assert.equal(f.calls.video.length,0);
});
test('已绑定草案源摘要、首尾帧互斥和账号冻结；不能覆盖原始约束',async t=>{
  const f=await setup(t,{story:storyWithRealReference()}),base=await f.generate(await f.plan()),s=await f.select(base);
  const draft=await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e),p=await f.store.read(draft.projectId,f.owner);
  const changed=structuredClone(p.spec);changed.plan.references[0].role='first_frame';
  assert.throws(()=>buildBody(changed,'seg1',p.route,{validateOnly:true}),/合同无效/);
  const {keyframeBinding,...source}=changed;keyframeBinding.sourceDigest=productionDigest(source,p.route);
  assert.throws(()=>buildBody(changed,'seg1',p.route,{validateOnly:true}),/首尾帧约束/);
  await assert.rejects(f.video.reviseShots({action:'preview',projectId:draft.projectId,edits:[]},f.owner,f.e),/不可直接改稿/);
  await f.video.review(draft.projectId,f.owner,f.e);
  f.config(resolveConfig({apiKey:'different-fixture-key',inlineImages:true,referenceImages:true},{}));
  await assert.rejects(f.video.submit(draft.projectId,'seg1',f.owner,f.e),/密钥已经变化/);
  assert.equal(f.calls.video.length,0);
});
