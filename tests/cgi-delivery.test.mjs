import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {metadataMp4} from './fixtures/mp4-metadata.mjs';
import {createAcceptanceService} from '../src/businesses/video/acceptance.js';
import {inspectTechnicalResult} from '../src/businesses/video/technical-review.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {exampleStory} from './fixtures/storyboard.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
const cfg=resolveConfig({apiKey:'fixture-only-key'},{}),exec={agent:{session:{id:'delivery-session',header:{agentPreset:'metaontic-cgi-director'}}}},owner=sessionOwner(exec);
const expected={ratio:'16:9',resolution:'480p',durationSeconds:15,generateAudio:false};
async function fileFixture(t){
  const dir=await mkdtemp(join(tmpdir(),'cgi-technical-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'metadata.mp4');
  return {dir,path,async inspect(bytes,overrides={}){await writeFile(path,bytes);return inspectTechnicalResult(path,{...expected,...overrides},{expectedBytes:bytes.length});}};
}
test('容器检查核对时长、显示画幅、编码尺寸及音轨，支持90度旋转',async t=>{
  const f=await fileFixture(t);const match=await f.inspect(metadataMp4());
  assert.equal(match.status,'match');assert.equal(match.metadata.encodedWidth,854);assert.equal(match.metadata.displayHeight,480);assert.equal(match.metadata.durationSeconds,15);
  const rotated=await f.inspect(metadataMp4({rotation:90,audio:true}),{ratio:'9:16',generateAudio:true});
  assert.equal(rotated.status,'match');assert.equal(rotated.metadata.rotation,90);assert.equal(rotated.metadata.displayWidth,480);assert.equal(rotated.metadata.audioTrackCount,1);
  const wrong=await f.inspect(metadataMp4({width:720,height:1280,ms:10000,audio:true}));
  assert.equal(wrong.status,'mismatch');assert.deepEqual(wrong.checks.filter(x=>x.status==='mismatch').map(x=>x.code),['DURATION','ASPECT_RATIO','RESOLUTION','AUDIO_TRACK']);
});
test('不完整、异常元数据、分片/多视频轨和未知编码不过度承诺',async t=>{
  const f=await fileFixture(t);const fake=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(12)]);
  const bad=metadataMp4();bad.writeUInt32BE(0xffffffff,0);
  for(const b of [fake,bad,metadataMp4().subarray(0,-1)]){
    const report=await f.inspect(b);assert.equal(report.status,'inconclusive');assert.equal(report.metadata,null);
  }
  assert.equal((await f.inspect(metadataMp4({fragmented:true}))).checks[0].status,'unknown');
  const multi=await f.inspect(metadataMp4({secondVideo:true}));assert.equal(multi.status,'inconclusive');assert.equal(multi.metadata.videoTrackCount,2);
  const unknown=await f.inspect(metadataMp4({codec:'zzzz'}));assert.equal(unknown.status,'inconclusive');assert.equal(unknown.metadata.encodedWidth,null);
  assert.match(unknown.notice,/不验证完整解码/);
});
async function fixture(t,{media=metadataMp4(),state='succeeded'}={}){
  const f=await fileFixture(t);const store=createStore(f.dir),calls={post:0,query:0,download:0},questions=[];
  let resultState=state,allow=true;
  const service=createVideoService({store,configSource:()=>cfg,ask:async(_e,q)=>{questions.push(q);return {approved:allow};},
    clientFactory:()=>({async submit(){return {taskId:'fixture-task-'+(++calls.post)};},async query(id){calls.query++;return {id,state:resultState,model:cfg.route.model,videoUrl:resultState==='succeeded'?'https://cdn.example.test/'+id+'.mp4':null};}}),
    download:async(_url,dest)=>{calls.download++;await mkdir(dirname(dest),{recursive:true});await writeFile(dest,media);return {localPath:dest,bytes:media.length};}});
  const prepare=async(source=exampleStory())=>service.prepare({...source,previewDigest:compileDirectorSource(source,cfg.route).digest},owner);
  const generate=async(id,segment='seg1')=>{await service.review(id,owner,exec);await service.submit(id,segment,owner,exec);return service.status(id,segment,owner,exec);};
  return {store,service,calls,questions,prepare,generate,setState:s=>{resultState=s;},setApproval:a=>{allow=a;}};
}
test('下载完成自动技术验收；不合规格保留原结果，重新检查仅本地读取',async t=>{
  const media=metadataMp4({width:720,height:1280,ms:10000,audio:true});
  const f=await fixture(t,{media});const p=await f.prepare();const id=p.projectId;
  await assert.rejects(f.service.inspectResult(id,'seg1',owner),/尚无/);
  await f.generate(id);
  const v=await f.service.downloadResult(id,'seg1',owner,exec);
  assert.equal(v.segments[0].technicalReview.status,'mismatch');
  assert.deepEqual(await readFile(v.segments[0].localPath),media);
  const audited=await f.service.inspectResult(id,'seg1',owner);
  assert.equal(audited.metadata.durationSeconds,10);assert.equal(audited.projectId,id);
  const offline=createVideoService({store:f.store,configSource:()=>{throw Error('no channel config');}});
  assert.equal((await offline.inspectResult(id,'seg1',owner)).status,'mismatch');
  assert.deepEqual(f.calls,{post:1,query:1,download:1});
  await f.service.downloadResult(id,'seg1',owner,exec);assert.equal(f.calls.download,1);
  await assert.rejects(f.service.inspectResult(id,'seg1','other-owner'),/不存在/);
});
test('同方案独立重拍：原结果保留、新审核、新费用确认、重复请求复用同一下一版',async t=>{
  const f=await fixture(t);const p=await f.prepare();
  await assert.rejects(f.service.retake({projectId:p.projectId},owner),/明确终态/);
  await f.generate(p.projectId);await f.service.downloadResult(p.projectId,'seg1',owner,exec);
  const next=await f.service.retake({projectId:p.projectId},owner);
  assert.equal(next.take.number,2);assert.equal(next.take.rootProjectId,p.projectId);assert.equal(next.take.previousProjectId,p.projectId);
  assert.notEqual(next.projectId,p.projectId);assert.equal(next.digest,p.digest);assert.equal(next.reviewDigest,null);assert.equal(next.segments[0].taskId,null);
  assert.equal(next.segments[0].prompt,p.segments[0].prompt);assert.equal(next.resolution,'480p');
  assert.equal((await f.service.retake({projectId:p.projectId},owner)).projectId,next.projectId);
  assert.equal(f.calls.post,1);
  await assert.rejects(f.service.retake({projectId:next.projectId},owner),/明确终态/);
  await assert.rejects(f.service.submit(next.projectId,'seg1',owner,exec),/审核/);
  await f.service.review(next.projectId,owner,exec);assert.match(f.questions.at(-1).question,/重拍第 2 版/);
  f.setApproval(false);await f.service.submit(next.projectId,'seg1',owner,exec);assert.equal(f.calls.post,1);
  f.setApproval(true);await f.service.submit(next.projectId,'seg1',owner,exec);assert.equal(f.calls.post,2);
  await f.service.status(next.projectId,'seg1',owner,exec);
  const third=await f.service.retake({projectId:next.projectId},owner);assert.equal(third.take.number,3);assert.equal(third.take.rootProjectId,p.projectId);
  const original=await f.service.read(p.projectId,owner);assert.equal(original.segments[0].taskId,'fixture-task-1');assert.ok(original.segments[0].localPath);
  await assert.rejects(f.service.retake({projectId:p.projectId,approved:true},owner),/不接受/);
  await assert.rejects(f.service.retake({projectId:p.projectId},'other-owner'),/不存在/);
  assert.equal(f.calls.post,2);
});
test('只有确定终态的原任务可受控重拍，运行中和提交不明拒绝',async t=>{
  const f=await fixture(t,{state:'running'}),p=await f.prepare();
  await f.generate(p.projectId);
  await assert.rejects(f.service.retake({projectId:p.projectId},owner),/明确终态/);
  f.setState('failed');await f.service.status(p.projectId,'seg1',owner,exec);
  const retry=await f.service.retake({projectId:p.projectId},owner);
  assert.equal(retry.status,'draft');assert.equal(f.calls.post,1);
});
test('多镜联合修订一次预览/准备，同时验证连续状态，保留未修改镜头与旧计划',async t=>{
  const f=await fixture(t);
  const source=exampleStory(),shots=source.storyboard.shots;
  // s1 and s2 are the same location. A shared state is required across a continuous boundary.
  shots[1].transitionIn='continuous';shots[1].entryState=shots[0].exitState;
  const p=await f.prepare(source);
  const edits=[{shotId:'s1',changes:{exitState:'瓜叶在前景打开'}},{shotId:'s2',changes:{entryState:'瓜叶在前景打开',action:'镜头平移，瓜叶打开，真实果皮出现'}}];
  await assert.rejects(f.service.reviseShot({action:'preview',projectId:p.projectId,...edits[0]},owner),/连续/);
  const preview=await f.service.reviseShots({action:'preview',projectId:p.projectId,edits},owner);
  assert.deepEqual(preview.modifiedShotIds,['s1','s2']);assert.deepEqual(preview.affectedSegmentIds,['seg1']);assert.equal(preview.requestCount,1);
  assert.deepEqual(preview.storyboard.shots[2],p.storyboard.shots[2]);
  assert.equal((await f.service.list(owner)).length,1);
  await assert.rejects(f.service.reviseShots({action:'preview',projectId:p.projectId,edits:[edits[0],edits[0]]},owner),/重复/);
  await assert.rejects(f.service.reviseShots({action:'prepare',projectId:p.projectId,edits,previewDigest:'0'.repeat(64)},owner),/先预览/);
  const revised=await f.service.reviseShots({action:'prepare',projectId:p.projectId,edits,previewDigest:preview.previewDigest},owner);
  assert.notEqual(revised.projectId,p.projectId);assert.equal(revised.status,'draft');assert.equal(f.calls.post,0);
  assert.deepEqual((await f.service.read(p.projectId,owner)).storyboard,p.storyboard);
});
test('重拍拒绝多段及提交未知任务，不另发请求',async t=>{
  const f=await fixture(t),source=exampleStory({durationSeconds:30}),last=source.storyboard.shots.at(-1);
  source.storyboard.shots.push({...last,id:'s4',startMs:15000,endMs:23000,entryState:'完整果实摆放',exitState:'相机停止'},
    {...last,id:'s5',startMs:23000,endMs:30000,entryState:'另一角度产品',exitState:'定格结束'});
  const multi=await f.prepare(source);
  assert.equal(multi.segments.length,2);
  await assert.rejects(f.service.retake({projectId:multi.projectId},owner),/仅支持单段/);
  const p=await f.prepare();let posts=0;
  const uncertain=createVideoService({store:f.store,configSource:()=>cfg,ask:async()=>({approved:true}),clientFactory:()=>({submit:async()=>{posts++;throw Error('simulated timeout');}})});
  await uncertain.review(p.projectId,owner,exec);await uncertain.submit(p.projectId,'seg1',owner,exec);
  assert.equal((await uncertain.read(p.projectId,owner)).status,'submission_unknown');
  await assert.rejects(uncertain.retake({projectId:p.projectId},owner),/明确终态/);
  assert.equal(posts,1);
});

import {serveVideoPlayback,videoDeliveryOutput} from '../src/platform/video-playback.js';
import {playbackUrl,VIDEO_RESULT_KIND} from '../src/shared/video-delivery.js';
import {createVideoResultDefinition,createVideoResultNode,mountVideoResults,videoDeliveryFromEvent} from '../src/ui/video-result.js';

test('成功取件产生可重放的独立聊天播放器元数据，历史取件不新增付费任务',async t=>{
  const f=await fixture(t),p=await f.prepare(),args={projectId:p.projectId,segmentId:'seg1'};
  await f.generate(p.projectId);
  const v=await f.service.downloadResult(p.projectId,'seg1',owner,exec);
  const meta=videoDeliveryOutput.presentationMeta(args,v);
  assert.equal(meta.metaonticCgiVideo.projectId,p.projectId);
  assert.equal(meta.metaonticCgiVideo.owner,owner);
  assert.equal(meta.metaonticCgiVideo.segmentCount,1);
  assert.equal(meta.metaonticCgiVideo.durationMs,15000);
  assert.equal(JSON.parse(videoDeliveryOutput.render(args,v)[0].text).delivery.owner,undefined);
  assert.deepEqual(videoDeliveryOutput.presentationMeta({...args,segmentId:'seg2'},v),{});
  assert.deepEqual(videoDeliveryOutput.presentationMeta(args,{...v,deliveryError:true}),{});
  const event={type:'tool/result',seq:123,data:{turn:1,message:{role:'tool',source:{kind:'tool',callId:'call-1'},toolCallId:'call-1',content:[]},meta}};
  const definition=createVideoResultDefinition(),match=definition.match(event);
  assert.ok(match);const state=definition.start({}, {...match,event});
  const node=definition.buildViewNode({state,key:'node-123',id:match.id});
  assert.equal(node.kind,VIDEO_RESULT_KIND);assert.deepEqual(node.location,{kind:'session'});assert.equal(node.visibility,'visible');
  assert.equal(node.data.delivery.localPath,v.delivery.localPath);
  assert.equal(videoDeliveryFromEvent({...event,data:{...event.data,name:'cgi_video_status'}}).projectId,p.projectId);
  for(const input of [
    {...event,type:'assistant/message'},
    {...event,data:{...event.data,name:'cgi_video_review'}},
    {...event,data:{...event.data,message:{...event.data.message,isError:true}}},
    {...event,data:{...event.data,message:{role:'user'}}},
    {...event,data:{...event.data,meta:{metaonticCgiVideo:{...v.delivery,localPath:'/etc/passwd'}}}},
  ])assert.equal(videoDeliveryFromEvent(input),null);
  const React={createElement:(type,props,...children)=>({type,props,children}),useState:v=>[v,()=>{}],useEffect(){}};
  const Result=createVideoResultNode(React,{getBase:()=> 'dsh-app://app/'});
  const element=Result({node}),card=element.type(element.props);
  const player=card.children.find(c=>c?.type==='video');
  assert.equal(player.props.controls,true);assert.equal(player.props.playsInline,true);
  assert.match(player.props.src,/^dsh-app:\/\/app\/plugins\/dsh-metaontic-cgi\/video\?/);
  assert.equal(Result({node:{data:{delivery:{}}}}),null);
  const registrations=[];
  const scope={effect(fn){registrations.push(fn());},uiConversation:{events:{register:def=>def}},slots:{inject:(_name,fn)=>fn(),register:(slot,component)=>({slot,component})}};
  mountVideoResults({inject:(_names,fn)=>fn(scope)},React);
  assert.equal(registrations[0].kind,VIDEO_RESULT_KIND);assert.equal(registrations[1].slot.key,VIDEO_RESULT_KIND);
  assert.equal(registrations[1].slot.name,'conversation.chat.node');
  const again=await f.service.downloadResult(p.projectId,'seg1',owner,exec);
  assert.deepEqual(again.delivery,v.delivery);assert.deepEqual(f.calls,{post:1,query:1,download:1});
});

test('认证播放器只交付原项目文件：HEAD、部分读取、拖动、附件、越权和失效文件',async t=>{
  const media=metadataMp4(),f=await fixture(t,{media}),p=await f.prepare();
  await f.generate(p.projectId);const v=await f.service.downloadResult(p.projectId,'seg1',owner,exec);
  const url=playbackUrl('https://dsh.test/mount/',v.delivery);
  assert.match(url,/^https:\/\/dsh.test\/mount\/plugins\//);
  assert.match(playbackUrl('dsh-app://app/',v.delivery,{native:true}),/^dsh-app:\/\/app\/api\/file\?path=/);
  assert.equal(playbackUrl('file:///tmp/',v.delivery),null);
  const fetch=(options={},u=url)=>serveVideoPlayback(new Request(u,options),f.store);
  const response=await fetch();
  assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'video/mp4');
  assert.equal(response.headers.get('accept-ranges'),'bytes');assert.deepEqual(Buffer.from(await response.arrayBuffer()),media);
  const head=await fetch({method:'HEAD'});assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),media.length);assert.equal(head.body,null);
  for(const [range,start,end] of [['bytes=3-11',3,11],['bytes=-8',media.length-8,media.length-1],['bytes=12-',12,media.length-1]]){
    const partial=await fetch({headers:{range}});assert.equal(partial.status,206);
    assert.equal(partial.headers.get('content-range'),`bytes ${start}-${end}/${media.length}`);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()),media.subarray(start,end+1));
  }
  for(const range of ['bytes=900000-','bytes=-0','bytes=3-2','bytes=1-2,3-4','bytes=1-999999999999999999999']){
    const r=await fetch({headers:{range}});assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */'+media.length);
  }
  const download=await fetch({},playbackUrl('https://dsh.test/',v.delivery,{download:true}));
  assert.match(download.headers.get('content-disposition'),/^attachment/);await download.arrayBuffer();
  for(const [key,value] of [['owner','f'.repeat(64)],['segmentId','../seg1'],['projectId','a'.repeat(64)]]){
    const u=new URL(url);u.searchParams.set(key,value);assert.equal((await fetch({},u)).status,404);
  }
  assert.equal((await fetch({method:'POST'})).status,405);
  const duplicate=new URL(url);duplicate.searchParams.append('owner',owner);assert.equal((await fetch({},duplicate)).status,404);
  await rm(v.delivery.localPath);assert.equal((await fetch()).status,404);
  if(process.platform!=='win32'){
    const {symlink}=await import('node:fs/promises');const target=join(f.store.root,'outside.mp4');
    await writeFile(target,media);await symlink(target,v.delivery.localPath);
    assert.equal((await fetch()).status,404);
  }
});

test('人参果实测编码仅兼容指定渠道、型号、横屏档位，其他异常照常报告',async t=>{
  const media=metadataMp4({width:864,height:496});
  const f=await fixture(t,{media}),{projectId}=await f.prepare();
  await f.generate(projectId);
  const view=await f.service.downloadResult(projectId,'seg1',owner,exec);
  assert.match(view.deliveryAssessment,/864×496/);
  assert.equal(view.delivery.technicalStatus,'match');
  const report=await f.service.inspectResult(projectId,'seg1',owner);
  assert.equal(report.status,'match');
  const accept=createAcceptanceService({store:f.store,ask:()=>assert.fail()});
  const read=await accept({action:'read',projectId,segmentId:'seg1'},owner,exec);
  assert.equal(read.status,'review_pending');
  assert(read.reviewPrompts.some(note=>note.includes('864×496')));
  const file=view.delivery.localPath;
  for(const route of [undefined,{...cfg.route,provider:'ark'},{...cfg.route,model:'another'}]){
    assert.equal((await inspectTechnicalResult(file,expected,{route})).status,'mismatch');
  }
  for(const override of [{resolution:'720p'},{ratio:'9:16'},{generateAudio:true},{durationSeconds:10}]){
    assert.equal((await inspectTechnicalResult(file,{...expected,...override},{route:cfg.route})).status,'mismatch');
  }
});
