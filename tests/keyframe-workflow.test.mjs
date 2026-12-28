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
import {createMaterials} from '../src/platform/materials.js';
import {makeTools} from '../src/platform/dsh.js';
import {cgiStory,applyCreativeLabFixture,applyMotionFixture} from './fixtures/cgi-story.mjs';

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
async function setup(t,{story=cgiStory(),configuration=cfg,wrongRatio=false,localReference=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'cgi-kf-workflow-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=createStore(dir);
  const calls={image:[],video:[],questions:[]},events=[],attachments=new Map();
  let approve=true,model='vision-test',state='succeeded',fail=false,config=configuration;
  const hostAttachments={imageLimits:{mediaTypes:['image/png','image/jpeg'],maxImagesPerMessage:8,maxMessageImageBytes:24*1024*1024,maxImageBytes:8*1024*1024},
    async saveImage({data,name}){const meta=inspectImageBytes(Buffer.from(data));const ref={attachmentId:'image-'+(attachments.size+1),name,...meta};attachments.set(ref.attachmentId,{ref,data:Buffer.from(data)});return ref;},
    async readImage(ref){return attachments.get(ref.attachmentId);}};
  const host=createKeyframeHost(()=>hostAttachments),visualHost=createVisualHost(()=>hostAttachments,()=>({resolveModelInfo:async()=>({inputModalities:['image']})}));
  const session={id:'workflow-test',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>events,requestHeader:()=>({config:{provider:'test',model}})};
  const e={callId:'sample-1',agent:{session}};
  const materials=createMaterials(()=>hostAttachments);
  if(localReference){
    const ref=await hostAttachments.saveImage({name:'user-product.png',data:png(150)});
    const reference=story.storyboard.references[0];
    delete reference.url;Object.assign(reference,{source:'user_provided',attachmentId:ref.attachmentId});
    events.push({type:'user/message',data:{source:{kind:'user'},role:'user',content:[{type:'image',attachment:ref}]}});
  }
  const owner=sessionOwner(e),ask=async(_e,q)=>{calls.questions.push(q);return {approved:approve};};
  const videoClient=()=>({submit:async body=>{calls.video.push(body);return {taskId:'video-task-'+calls.video.length};}});
  const imageClient=()=>({submit:async body=>{calls.image.push(body);if(fail)throw Error('timeout');return {taskId:'task-'+calls.image.length};},
    status:async()=>({state}),artifact:async id=>png(Number(id.split('-').at(-1))*17,wrongRatio?16:1424,wrongRatio?16:800)});
  const video=createVideoService({store,configSource:()=>config,ask,clientFactory:videoClient,materials});
  const compile=compileDirectorSource(story,config.route,{attachmentLookup:await materials.lookup(e)});assert.equal(compile.spec.quality.readyForReview,true,JSON.stringify(compile.spec.quality));
  const original=await video.prepare({...story,previewDigest:compile.digest},owner,[],e);
  const keys=createKeyframeService({videoStore:store,configSource:()=>resolveImageConfig(configuration,{}),ask,clientFactory:imageClient,host,materials,videoConfigSource:()=>config,download:async()=>png(150)});
  const workflow=createKeyframeWorkflow({videoStore:store,keyframes:keys,configSource:()=>config,keyframeHost:host,visualHost,materials,ask});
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

const anchoredChecks=(s,referenceIds=[])=>[
  ...keyframeCheckDimensions.map(d=>({dimension:d,status:'consistent',observation:'合成测试：所有选图均作为比较对象。',frameIds:s.frames.map(x=>x.frameId)})),
  {dimension:'reference_fidelity',status:referenceIds.length?'consistent':'uncertain',observation:referenceIds.length?'合成测试：对照实际上传的测试像素。':'没有可核实的实物附件。',frameIds:s.frames.map(x=>x.frameId),referenceIds},
];
test('视觉母版：先生成已确认主视觉，再按实际图序绑定全套关键帧，重绘保留同一母版',async t=>{
  const f=await setup(t,{story:storyWithRealReference()});
  const b=await f.keys.plan({projectId:f.original.projectId,mode:'anchored',includeProof:true},f.owner);
  assert.equal(b.visualMode,'anchored');assert.equal(b.imageCount,4);
  const ids=b.frames.filter(x=>x.role!=='hero').map(x=>x.id);
  await assert.rejects(f.keys.submit({boardId:b.boardId,frameIds:b.frames.map(x=>x.id)},f.owner,f.e),/单独生成/);
  await assert.rejects(f.keys.submit({boardId:b.boardId,frameIds:ids},f.owner,f.e),/确认实际已完成/);
  f.approve(false);await f.keys.submit({boardId:b.boardId,frameIds:['kf_hero']},f.owner,f.e);assert.equal(f.calls.image.length,0);
  f.approve(true);const heroBoard=await f.generate(b,['kf_hero']);
  const master=selectionEntry(heroBoard,heroBoard.frames.find(x=>x.id==='kf_hero'));
  const asset=await f.keys.readAsset(master,f.owner);
  await assert.rejects(f.keys.submit({boardId:b.boardId,frameIds:ids,master:{...master,assetId:'a'.repeat(64)}},f.owner,f.e),/资产/);
  f.approve(false);await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);
  assert.equal(f.calls.image.length,1);assert.equal((await f.keys.read(b.boardId,f.owner)).master,null);
  f.approve(true);await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);
  for(const id of ids)await f.keys.status({boardId:b.boardId,frameId:id},f.owner,f.e);
  const all=await f.keys.read(b.boardId,f.owner);assert.equal(all.master.assetId,master.assetId);assert.equal(f.calls.image.length,4);
  for(const body of f.calls.image.slice(1)){
    assert.equal(body.image[0],'data:image/png;base64,'+png(150).toString('base64'));
    assert.equal(body.image[1],'data:image/png;base64,'+asset.saved.data.toString('base64'));assert.match(body.prompt,/参考图第2张是用户已确认的 AI 主视觉母版/);
  }
  await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);assert.equal(f.calls.image.length,4);
  const revise=await f.keys.revise({boardId:b.boardId,frameId:'kf_climax',change:'局部减少背景反光'},f.owner);
  const revised=await f.generate(revise);
  assert.equal(revised.frames[0].designMaster.assetId,master.assetId);assert.equal(f.calls.image.at(-1).image.length,3);
  assert.match(f.calls.image.at(-1).prompt,/参考图第3张是上一版/);
  const entries=all.frames.map(x=>x.id==='kf_climax'?selectionEntry(revised,revised.frames[0]):selectionEntry(all,x));
  const s=await f.select(all,entries),e=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(s.designMaster.assetId,master.assetId);assert.equal(e.requiredDimensions.length,5);assert.deepEqual(e.references,[]);
  f.deliver(e);
  const input={selectionId:s.selectionId,evidenceId:e.evidenceId,checks:anchoredChecks(s)};
  await assert.rejects(f.workflow.report({...input,checks:anchoredChecks(s,['actual'])},f.owner,f.e),/依据|维度/);
  const report=await f.workflow.report(input,f.owner,f.e);assert.equal(report.status,'consistent');
  const draft=await f.workflow.bind({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(draft.keyframeBinding.designMaster.assetId,master.assetId);
  assert.match(draft.segments[0].prompt,/统一视觉母版 @图片5/);
  await f.video.review(draft.projectId,f.owner,f.e);f.approve(false);
  await f.video.submit(draft.projectId,'seg1',f.owner,f.e);assert.equal(f.calls.video.length,0);
  f.approve(true);await f.video.submit(draft.projectId,'seg1',f.owner,f.e);
  assert.equal(f.calls.video.length,1);assert.equal(f.calls.video[0].duration,10);assert.equal(f.calls.video[0].resolution,'480p');
});
test('更换主视觉必须新建母版方案，拒绝旧母版与新母版混用，复用新母版无重复费用',async t=>{
  const f=await setup(t),b=await f.keys.plan({projectId:f.original.projectId,mode:'anchored'},f.owner);
  const h=await f.generate(b,['kf_hero']),master=selectionEntry(h,h.frames.find(x=>x.role==='hero'));
  const ids=b.frames.filter(x=>x.role!=='hero').map(x=>x.id);
  await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);
  for(const id of ids)await f.keys.status({boardId:b.boardId,frameId:id},f.owner,f.e);
  const old=await f.keys.read(b.boardId,f.owner);
  const child=await f.generate(await f.keys.revise({boardId:b.boardId,frameId:'kf_hero',change:'主视觉减少背景杂物'},f.owner));
  const newer=selectionEntry(child,child.frames[0]);
  await assert.rejects(f.select(old,old.frames.map(x=>x.role==='hero'?newer:selectionEntry(old,x))),/母版不一致|不同母版/);
  const next=await f.keys.plan({projectId:f.original.projectId,mode:'anchored',master:newer},f.owner);
  assert.notEqual(next.boardId,b.boardId);assert.equal(next.remainingImageCount,2);assert.equal(next.frames.find(x=>x.role==='hero').state,'reused_master');
  await assert.rejects(f.keys.submit({boardId:next.boardId,frameIds:['kf_hero']},f.owner,f.e),/重复生成/);
  await assert.rejects(f.keys.submit({boardId:next.boardId,frameIds:ids,master},f.owner,f.e),/已锁定/);
  const before=f.calls.image.length;const generated=await f.generate(next,ids);
  assert.equal(f.calls.image.length,before+2);
  assert.equal((await f.select(next,generated.frames.map(x=>x.role==='hero'?newer:selectionEntry(generated,x)))).designMaster.assetId,newer.assetId);
  const independent=await f.keys.plan({projectId:f.original.projectId,mode:'independent'},f.owner);
  await assert.rejects(f.select(independent,old.frames.map(x=>selectionEntry(old,x))),/不可混入/);
});
test('真实上传实物图参与母版证据审查，实际字节与观察范围可验证，已观察身份问题不可人工绕过',async t=>{
  const f=await setup(t,{story:storyWithRealReference(),localReference:true});
  const b=await f.keys.plan({projectId:f.original.projectId,mode:'anchored'},f.owner);
  const h=await f.generate(b,['kf_hero']),master=selectionEntry(h,h.frames.find(x=>x.role==='hero'));
  const ids=b.frames.filter(x=>x.role!=='hero').map(x=>x.id);
  await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);
  for(const id of ids)await f.keys.status({boardId:b.boardId,frameId:id},f.owner,f.e);
  const all=await f.keys.read(b.boardId,f.owner),s=await f.select(all);
  const ev=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(ev.references.length,1);assert.equal(ev.references[0].scope,'product_exterior');
  assert.equal(f.deliver(ev).filter(x=>x.type==='image').length,4);
  const checks=anchoredChecks(s,['actual']);checks.at(-1).status='issue';
  const result=await f.workflow.report({selectionId:s.selectionId,evidenceId:ev.evidenceId,checks},f.owner,f.e);
  assert.equal(result.status,'issues_found');
  await assert.rejects(f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e),/商品不一致/);
  assert.equal(f.calls.video.length,0);
});
test('专业 CGI 新方案默认母版模式，旧独立方案不变；未启用视频参考时禁止先付费出图',async t=>{
  const f=await setup(t,{story:applyCreativeLabFixture(applyMotionFixture(cgiStory()))});
  assert.equal((await f.plan()).visualMode,'anchored');
  const off=await setup(t,{configuration:resolveConfig({apiKey:'fixture-video-key'},{})});
  await assert.rejects(off.keys.plan({projectId:off.original.projectId,mode:'anchored'},off.owner),/未明确启用/);
  assert.equal((await off.plan()).visualMode,'independent');assert.equal(off.calls.image.length,0);
});

test('视觉驱动：单张母版不自动付费，真实看图人工批准后才绑定；扩展完整预演复用同一图',async t=>{
  const f=await setup(t,{story:applyCreativeLabFixture(storyWithRealReference())});
  const request={projectId:f.original.projectId,mode:'master_only'};
  const board=await f.keys.plan(request,f.owner);
  assert.equal(board.previewScope,'master_only');assert.equal(board.imageCount,1);assert.equal(f.calls.image.length,0);
  await assert.rejects(f.keys.plan({...request,includeProof:true},f.owner),/不能同时追加/);
  const h=await f.generate(board,['kf_hero']),hero=h.frames[0],master=selectionEntry(h,hero);
  assert.equal(f.calls.image.length,1);
  const s=await f.select(h);assert.equal(s.previewScope,'master_only');
  const ev=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(ev.status,'visual_unavailable');assert.match(ev.reason,/单张主视觉/);
  await assert.rejects(f.workflow.bind({selectionId:s.selectionId},f.owner,f.e),/人工确认/);
  f.approve(false);assert.equal((await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e)).status,'not_approved');
  f.approve(true);const video=await f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e);
  assert.equal(video.keyframeBinding.frames.length,1);assert.equal(video.keyframeBinding.approval.mode,'manual_confirmed');assert.equal(video.reviewDigest,null);
  assert.match(video.segments[0].prompt,/统一视觉母版 @图片2/);
  const expanded=await f.keys.plan({projectId:f.original.projectId,mode:'anchored',master},f.owner);
  assert.equal(expanded.remainingImageCount,expanded.imageCount-1);
  assert.equal(expanded.frames.find(x=>x.role==='hero').state,'reused_master');
  assert.equal(f.calls.image.length,1);assert.equal(f.calls.video.length,0);
});

test('新版完整视觉预演已观察构图问题不可人工跳过，证据含核心创意与分镜视觉目标',async t=>{
  const f=await setup(t,{story:applyCreativeLabFixture(storyWithRealReference())});
  const b=await f.plan(),h=await f.generate(b,['kf_hero']),master=selectionEntry(h,h.frames.find(x=>x.role==='hero'));
  const ids=b.frames.filter(x=>x.role!=='hero').map(x=>x.id);
  await f.keys.submit({boardId:b.boardId,frameIds:ids,master},f.owner,f.e);
  for(const id of ids)await f.keys.status({boardId:b.boardId,frameId:id},f.owner,f.e);
  const all=await f.keys.read(b.boardId,f.owner),s=await f.select(all),ev=await f.workflow.inspect({selectionId:s.selectionId},f.owner,f.e);
  assert.equal(ev.status,'evidence_ready');assert.equal(ev.context.creativeProof.stages.length,4);f.deliver(ev);
  const checks=anchoredChecks(s);checks.find(x=>x.dimension==='planned_composition').status='issue';
  assert.equal((await f.workflow.report({selectionId:s.selectionId,evidenceId:ev.evidenceId,checks},f.owner,f.e)).status,'issues_found');
  await assert.rejects(f.workflow.bind({selectionId:s.selectionId,manualReview:true},f.owner,f.e),/不能用人工确认跳过/);
  assert.equal(f.calls.video.length,0);
});
