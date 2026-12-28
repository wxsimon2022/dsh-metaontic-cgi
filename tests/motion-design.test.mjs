import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createReferenceVideoAnalysis,REFERENCE_TECHNIQUES} from '../src/platform/reference-video.js';
import {visualEvidenceOutput} from '../src/platform/visual-host.js';
import {sessionOwner,createStore} from '../src/businesses/video/store.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {planKeyframes} from '../src/businesses/keyframe/planner.js';
import {cgiStory} from './fixtures/cgi-story.mjs';
import {metadataMp4} from './fixtures/mp4-metadata.mjs';
import {loadRules} from '../src/core/prompt-loader.js';
const cfg=resolveConfig({apiKey:'test-only',referenceImages:true},{});
const compile=(s,opts)=>compileDirectorSource(s,cfg.route,opts);
const codes=r=>r.spec.quality.issues.map(i=>i.code);
const userEvent=ref=>({type:'user/message',data:{source:{kind:'user'},role:'user',content:[{type:'file',attachment:ref}]}});
function fakeHost(){
 const bytes=metadataMp4({ms:10000}),ref={attachmentId:'opaque-user-video',name:'reference.mov',bytes:bytes.length};
 const events=[userEvent(ref),{...userEvent({...ref,attachmentId:'foreign'}),data:{...userEvent(ref).data,source:{kind:'tool'}}}];
 const makeExec=(id='s1')=>({agent:{session:{id,readEvents:async()=>id==='s1'?events:[]}},callId:'real-call'});
 let delivered=false,model='vision',calls=0;
 const store={async *readFileStream(selected){assert.equal(selected.attachmentId,ref.attachmentId);calls++;yield bytes.subarray(0,10);yield bytes.subarray(10);}};
 const host={async capabilities(){return {available:true,provider:'p',model,maxImages:6,maxBytes:1000,maxImageBytes:1000};},async saveFrame(data,name){return {attachmentId:name,mediaType:'image/jpeg',bytes:data.length,width:8,height:8};},async delivered(){return delivered;}};
 const analysis=createReferenceVideoAnalysis({getAttachments:()=>store,host,extract:async(file,targets)=>{assert.deepEqual(await readFile(file),bytes);return targets.map(timeMs=>({timeMs,data:Buffer.from([255,216,255,217])}));}});
 return {analysis,ref,makeExec,events,deliver:()=>{delivered=true;},model:v=>{model=v;},reads:()=>calls};
}
function observations(r){
 const ids=r.frames.map(f=>f.frameId);
 return {evidenceId:r.evidenceId,checks:Object.keys(REFERENCE_TECHNIQUES).map(techniqueId=>({techniqueId,status:'observed',frameIds:ids.slice(0,2),observation:'合成测试观察：可见不同空间状态',reusablePrinciple:'测试用抽象图形沿统一运动方向连接'})),beats:[
 {frameIds:ids.slice(0,2),visibleChange:'合成测试第一段画面主体出现',handoff:'开场主体进入空间'},
 {frameIds:ids.slice(2),visibleChange:'合成测试后段画面主体呈现',handoff:'未知具体转场方式，需标注限制'}]};
}
test('真实本会话文件流、真实采样渲染及同模型投递凭据；拒绝伪造/越权/少帧',async()=>{
 const f=fakeHost(),ex=f.makeExec();
 assert.equal((await f.analysis.list(ex)).videos.length,1);
 assert.equal((await f.analysis.sample({attachmentId:'foreign'},ex)).status,'unavailable');
 assert.equal((await f.analysis.sample({attachmentId:f.ref.attachmentId},f.makeExec('other'))).status,'unavailable');
 assert.equal(f.reads(),0);
 const r=await f.analysis.sample({attachmentId:f.ref.attachmentId},ex);assert.equal(r.status,'evidence_ready');assert.equal(r.frames.length,6);
 assert.equal(f.reads(),1);assert.equal(visualEvidenceOutput.render({},r).filter(b=>b.type==='image').length,6);
 const req=observations(r);await assert.rejects(f.analysis.report(req,ex),/投递/);
 f.deliver();f.model('other-model');await assert.rejects(f.analysis.report(req,ex),/投递/);f.model('vision');
 const bad=structuredClone(req);bad.checks.find(c=>c.techniqueId==='handoff').frameIds=[r.frames[0].frameId];
 await assert.rejects(f.analysis.report(bad,ex),/证据无效/);
 const invalid=structuredClone(req);invalid.beats.reverse();await assert.rejects(f.analysis.report(invalid,ex),/顺序冲突/);
 await assert.rejects(f.analysis.report(req,f.makeExec('other')),/本会话/);
 const profile=await f.analysis.report(req,ex);assert.equal(profile.status,'profile_ready');assert.equal(profile.techniques.length,7);assert.equal(profile.beats.length,2);
 assert.equal(f.analysis.lookup(sessionOwner(f.makeExec('other')),profile.profileId),null);assert.equal(f.analysis.lookup(sessionOwner(ex),profile.profileId).profileId,profile.profileId);
 f.analysis.clear();assert.equal(f.analysis.lookup(sessionOwner(ex),profile.profileId),null);
});
test('老式悬浮广告缺少动效链时不可保存，重复节奏/商品载体/交接失败可解释',async t=>{
 const s=cgiStory();delete s.storyboard.visualDesign.motionDesign;
 const r=compile(s);assert.ok(codes(r).includes('CGI_MOTION_GRAPH_MISSING'));
 const root=await mkdtemp(join(tmpdir(),'cgi-motion-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(root),configSource:()=>cfg,clientFactory:()=>{throw Error('不得生成');}});
 await assert.rejects(service.prepare({...s,previewDigest:r.digest},'owner'),/CGI_MOTION_GRAPH_MISSING/);
 assert.deepEqual(await service.list('owner'),[]);
 const flat=cgiStory(),m=flat.storyboard.visualDesign.motionDesign;
 for(const e of m.events.slice(0,-1)){e.kind='graphic';e.carrier='environment';e.tempo='steady';}
 assert.ok(codes(compile(flat)).includes('MOTION_PRODUCT_EVENT_MISSING'));assert.ok(codes(compile(flat)).includes('MOTION_RHYTHM_FLAT'));
 m.events[1].handoff.via='independent_cut';assert.ok(codes(compile(flat)).includes('MOTION_HANDOFF_CONFLICT'));
 m.events[0].shotId='unknown';assert.throws(()=>compile(flat),/镜头 ID/);
});
test('商品特定事件、段内相对时间与中间状态关键帧真正进入请求与冻结摘要',()=>{
 const s=cgiStory(),r=compile(s);assert.equal(r.spec.quality.readyForReview,true,JSON.stringify(r.spec.quality.issues));
 const prompt=r.spec.plan.segments[0].prompt;assert.match(prompt,/动态品牌美术/);assert.match(prompt,/6.5 秒达到中间可见状态/);assert.match(prompt,/视觉交接（形状匹配）/);assert.match(prompt,/快速爆发后释放/);
 assert.equal(r.spec.plan.segments.length,1);assert.equal(r.spec.resolution,'480p');
 const board=planKeyframes({id:'mock',digest:r.digest,spec:r.spec,route:cfg.route}).plan;
 const peak=board.frames.find(f=>f.role==='climax');assert.equal(peak.timeMs,6500);assert.equal(peak.state,s.storyboard.visualDesign.productionDesign.peak.turn);
 assert.equal(board.frames.length,3);assert.match(peak.prompt,/中间关键转折/);
 s.storyboard.visualDesign.motionDesign.events[0].trajectory='产品轮廓引导原创几何曲线从左侧进入';
 const changed=compile(s);assert.notEqual(changed.digest,r.digest);assert.match(changed.spec.plan.segments[0].prompt,/原创几何曲线从左侧进入/);
 assert.ok(loadRules({scene:'product',visualApproach:'cgi_tvc'}).modules.includes('knowledge/motion-design.md'));
 assert.ok(!loadRules({scene:'product',visualApproach:'natural'}).modules.includes('knowledge/motion-design.md'));
});
test('参考片原创迁移必须有真实本会话报告，指定镜头才编译，草案冻结报告',async t=>{
 const f=fakeHost(),ex=f.makeExec(),r=await f.analysis.sample({attachmentId:f.ref.attachmentId},ex);f.deliver();
 const profile=await f.analysis.report(observations(r),ex);
 const s=cgiStory(),m=s.storyboard.visualDesign.motionDesign;
 m.referenceTransfer={profileId:profile.profileId,adaptations:[{techniqueId:'scale',shotIds:['s2'],originalDesign:'独特测试设计：用真实产品边缘从宏观过渡到局部微距'}]};
 assert.ok(codes(compile(s)).includes('MOTION_REFERENCE_UNVERIFIED'));
 const lookup=id=>f.analysis.lookup(sessionOwner(ex),id),c=compile(s,{referenceLookup:lookup});
 assert.equal(c.spec.quality.readyForReview,true,JSON.stringify(c.spec.quality.issues));assert.equal(c.spec.referenceProfile.profileId,profile.profileId);
 const frames=planKeyframes({id:'test-source',spec:c.spec,route:cfg.route,digest:c.digest},{mode:'independent',includeProof:true}).plan.frames;
 assert.ok(frames.some(x=>x.shotId==='s2'&&x.prompt.includes('独特测试设计')));
 assert.ok(frames.filter(x=>x.shotId!=='s2').every(x=>!x.prompt.includes('独特测试设计')));
 assert.match(c.spec.plan.segments[0].prompt,/独特测试设计/);assert.doesNotMatch(c.spec.plan.segments[0].prompt,/合成测试观察/);
 const root=await mkdtemp(join(tmpdir(),'cgi-reference-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(root),configSource:()=>cfg,referenceLookup:(owner,id)=>f.analysis.lookup(owner,id)});
 const p=await service.prepare({...s,previewDigest:c.digest},sessionOwner(ex),[],ex);assert.equal(p.status,'draft');
 await assert.rejects(service.prepare({...s,previewDigest:c.digest},'other'),/已变化/);
 f.analysis.clear();
 const revised=await service.reviseShot({projectId:p.projectId,action:'preview',shotId:'s2',changes:{camera:{focus:'微距真实商品轮廓边缘'}}},sessionOwner(ex),ex);
 assert.equal(revised.quality.readyForReview,true);
 const prepared=await service.reviseShot({projectId:p.projectId,action:'prepare',shotId:'s2',changes:{camera:{focus:'微距真实商品轮廓边缘'}},previewDigest:revised.previewDigest},sessionOwner(ex),ex);assert.equal(prepared.status,'draft');
 s.creative.request.durationSeconds=20;s.creative.request.goal='生成20秒天水花牛苹果宣传大片';s.storyboard.shots.forEach(sh=>{sh.startMs*=2;sh.endMs*=2;});
 s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2'],referenceIds:[],reason:'表面证据独立段'},{id:'seg2',shotIds:['s3','s4'],referenceIds:[],reason:'高潮独立段'}];
 const multi=compile(s,{referenceLookup:()=>c.spec.referenceProfile});
 assert.match(multi.spec.plan.segments[0].prompt,/独特测试设计/);assert.doesNotMatch(multi.spec.plan.segments[1].prompt,/独特测试设计/);
});
test('精确文字与动态排版是明确的后期设计而非模型文本，离线板实际渲染且转义',async t=>{
 const s=cgiStory();s.storyboard.visualDesign.motionDesign.typographyPlan=[{shotId:'s4',copy:'品牌测试<script>',hierarchy:'brand',placement:'末镜主体上方保留清晰安全区',motion:'从上方减速进入最终文字位置'}];
 const r=compile(s);assert.equal(r.spec.quality.readyForReview,true,JSON.stringify(r.spec.quality.issues));
 assert.doesNotMatch(r.spec.plan.segments[0].prompt,/品牌测试<script>/);
 const dir=await mkdtemp(join(tmpdir(),'cgi-type-plan-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(dir),configSource:()=>cfg});
 const p=await service.prepare({...s,previewDigest:r.digest},'owner');
 const preview=await service.keyframePreview({projectId:p.projectId,mode:'design'},'owner');
 const html=await readFile(preview.localPath,'utf8');
 assert.match(html,/动态品牌美术/);assert.match(html,/动态事件/);assert.match(html,/后期文字设计 · 未合成/);assert.match(html,/品牌测试&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 s.storyboard.visualDesign.typography='none';assert.ok(codes(compile(s)).includes('MOTION_TYPE_PLAN_INVALID'));
});

test('V4 明确参考片约束：冻结所选档案，所有观察手法绑定关键镜头，统一全片美术',async t=>{
 const f=fakeHost(),ex=f.makeExec(),r=await f.analysis.sample({attachmentId:f.ref.attachmentId},ex);f.deliver();
 const p=await f.analysis.report(observations(r),ex);
 assert.equal(p.styleFingerprint.version,'reference-style-v4');
 assert.equal(p.styleFingerprint.phases.length,2);
 const s=cgiStory(),m=s.storyboard.visualDesign.motionDesign;
 s.creative.request.referenceStyleRequired=true;
 assert.throws(()=>compile(s),/REFERENCE_STYLE_PROFILE_REQUIRED/);
 s.creative.request.referenceStyleProfileId=p.profileId;
 assert.ok(codes(compile(s)).includes('REFERENCE_STYLE_PROFILE_MISSING'));
 const lookup=id=>f.analysis.lookup(sessionOwner(ex),id),options={referenceLookup:lookup};
 assert.ok(codes(compile(s,options)).includes('REFERENCE_STYLE_TRANSFER_REQUIRED'));
 const map={art_direction:['s1','s2','s3','s4'],product_event:['s3'],scale:['s1','s2'],handoff:['s2','s3'],rhythm:['s1','s3'],graphic:['s1'],hero:['s4']};
 m.referenceTransfer={profileId:p.profileId,adaptations:[{techniqueId:'scale',shotIds:['s2'],originalDesign:'转译真实苹果轮廓，由完整轮廓推进至自然微纹理'}]};
 const partial=compile(s,options);
 assert.ok(codes(partial).includes('REFERENCE_STYLE_COVERAGE'));assert.ok(codes(partial).includes('REFERENCE_STYLE_ROLE_COVERAGE'));
 assert.equal(partial.spec.quality.readyForReview,false);
 m.referenceTransfer.adaptations=Object.entries(map).map(([techniqueId,shotIds])=>({techniqueId,shotIds,originalDesign:techniqueId==='art_direction'?'测试原创美术：深红苹果原色、侧后柔光、暗部仍有自然果皮细节':'测试原创动态：按实际苹果真实轮廓和当前镜头设计 '+techniqueId}));
 const c=compile(s,options);
 assert.equal(c.spec.quality.readyForReview,true,JSON.stringify(c.spec.quality.issues));
 assert.equal(c.spec.quality.referenceStyle.status,'mapped');
 assert.equal(c.spec.quality.referenceStyle.mapped.length,7);
 assert.equal(c.spec.referenceProfile.profileId,p.profileId);
 assert.match(c.spec.plan.segments[0].prompt,/全片参考风格美术锁定/);
 assert.doesNotMatch(c.spec.plan.segments[0].prompt,/合成测试观察/);
 const frames=planKeyframes({id:'source-v4',spec:c.spec,digest:c.digest,route:cfg.route},{mode:'independent'}).plan.frames;
 assert.ok(frames.every(x=>x.prompt.includes('全片参考风格美术锁定')));
 assert.ok(loadRules({scene:'product',visualApproach:'cgi_tvc'}).modules.includes('knowledge/reference-style.md'));
 const root=await mkdtemp(join(tmpdir(),'cgi-ref-v4-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(root),configSource:()=>cfg,referenceLookup:(owner,id)=>f.analysis.lookup(owner,id)});
 const saved=await service.prepare({...s,previewDigest:c.digest},sessionOwner(ex),[],ex);assert.equal(saved.status,'draft');
 await assert.rejects(service.prepare({...s,previewDigest:c.digest},'different-owner'),/已变化/);
 f.analysis.clear();
 const rev=await service.reviseShot({projectId:saved.projectId,action:'preview',shotId:'s2',changes:{camera:{focus:'真实果皮纹理与轮廓边缘'}}},sessionOwner(ex),ex);
 assert.equal(rev.quality.readyForReview,true);
});

test('参考风格锁跨轮继续，不因简报重试而丢失；独立新片不自动继承',async()=>{
 const {createDirectorIntent}=await import('../src/platform/director-intent.js');
 const {recommendBrief}=await import('../src/businesses/director/brief.js');
 const i=createDirectorIntent(),exec=fakeHost().makeExec(),request=cgiStory().creative.request;
 const profileId='b'.repeat(64),selected={...request,referenceStyleRequired:true,referenceStyleProfileId:profileId};
 i.capture(exec,recommendBrief(selected,cfg.route),1);
 assert.equal(i.inheritReferenceStyle(exec,request,'continue').referenceStyleProfileId,profileId);
 assert.equal(i.inheritReferenceStyle(exec,request,'new').referenceStyleProfileId,undefined);
 assert.equal(i.inheritReferenceStyle(exec,{...request,subject:'其他商品'},'continue').referenceStyleProfileId,undefined);
 assert.equal(i.inheritReferenceStyle(exec,{...request,referenceStyleRequired:true},'continue').referenceStyleProfileId,undefined);
 assert.throws(()=>i.capture(exec,recommendBrief(request,cfg.route),1),/取消用户要求/);
 assert.throws(()=>i.assertSource(exec,cgiStory(),cfg.route),/参考风格/);
 i.capture(exec,recommendBrief({...request,referenceStyleRequired:false},cfg.route),2);
 assert.equal(i.inheritReferenceStyle(exec,request,'continue').referenceStyleProfileId,undefined);
});
