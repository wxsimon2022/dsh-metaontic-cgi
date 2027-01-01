import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMaterials} from '../src/platform/materials.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {createStore} from '../src/businesses/video/store.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {resolveConfig,publicConfig} from '../src/providers/seedance/config.js';
import {makeTools} from '../src/platform/dsh.js';
import {exampleStory} from './fixtures/storyboard.mjs';
import {sessionOwner} from '../src/businesses/video/store.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9HcAAAAASUVORK5CYII=','base64');
const ref={attachmentId:'opaque-host-image:abc',mediaType:'image/png',bytes:png.length,width:1,height:1,name:'folder/photo.png'};
const event=(attachment,source='user')=>({type:'user/message',data:{role:'user',source:{kind:source},content:[{type:'image',attachment}]}});
const cfg=resolveConfig({apiKey:'test-key',inlineImages:true},{});
const noInline=resolveConfig({apiKey:'test-key'},{});
function harness(){
  let reads=0,corrupt=false;
  const attachments={async readImage(r){reads++;return {ref:r,data:corrupt?Buffer.alloc(r.bytes):png};}};
  const events=[event(ref),event({...ref,attachmentId:'injected'},'tool'),event({...ref,attachmentId:'bad-type',mediaType:'text/html'}),event({...ref,attachmentId:'oversized',bytes:99999999})];
  const exec={agent:{session:{id:'one',header:{agentPreset:'metaontic-cgi-director'},async readEvents(){return events;}}}};
  const materials=createMaterials(()=>attachments);
  return {exec,events,materials,reads:()=>reads,corrupt:()=>corrupt=true};
}
function source(){
  const s=exampleStory();
  s.storyboard.references=[{id:'r1',kind:'image',role:'first_frame',attachmentId:ref.attachmentId,scope:'scene'}];
  s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['r1']}];
  return s;
}
test('素材只来自本会话真实用户事件；拒绝注入、跨会话、伪造、本地路径和不支持格式',async()=>{
  const h=harness();
  const list=await h.materials.list(h.exec);
  assert.equal(list.status,'available');assert.equal(list.images.length,1);
  assert.equal(list.images[0].name,'photo.png');assert.equal(h.reads(),0);
  assert.ok(!JSON.stringify(list).includes('base64'));
  await assert.rejects(h.materials.resolve(['injected'],h.exec),/不属于/);
  await assert.rejects(h.materials.resolve(['/etc/passwd'],h.exec),/不属于/);
  const other={agent:{session:{id:'other',async readEvents(){return [];}}}};
  await assert.rejects(h.materials.resolve([ref.attachmentId],other),/不属于/);
  assert.equal(h.reads(),0);
  const image=(await h.materials.resolve([ref.attachmentId],h.exec)).get(ref.attachmentId);
  assert.deepEqual(image.data,png);
  assert.equal(image.base64,png.toString('base64'));
  const frozen=await h.materials.freeze(h.exec,[ref.attachmentId]);
  assert.equal('base64' in frozen(ref.attachmentId),false);
  h.corrupt();await assert.rejects(h.materials.resolve([ref.attachmentId],h.exec),/格式不匹配/);
  assert.equal((await createMaterials(()=>null).list(h.exec)).status,'unavailable');
});
test('编译附件由宿主证据约束，渠道需显式开启，且从不把本地路径或 Base64写进冻结方案',async()=>{
  const h=harness(),s=source(),lookup=await h.materials.lookup(h.exec);
  assert.throws(()=>compileDirectorSource(s,noInline.route,{attachmentLookup:lookup}),/未启用本地附件/);
  assert.throws(()=>compileDirectorSource(s,cfg.route),/未找到/);
  assert.throws(()=>compileDirectorSource({...s,storyboard:{...s.storyboard,references:[{...s.storyboard.references[0],url:'https://example.org/true.png'}]}},cfg.route,{attachmentLookup:lookup}),/只能提供/);
  const compiled=compileDirectorSource(s,cfg.route,{attachmentLookup:lookup});
  assert.equal(compiled.spec.storyboard.references[0].source,'user_provided');
  assert.equal(compiled.spec.plan.references[0].attachmentId,ref.attachmentId);
  assert.ok(!JSON.stringify(compiled).includes('base64,'));
  assert.throws(()=>buildBody(compiled.spec,'seg1',cfg.route),/尚未通过宿主读取/);
  assert.equal(h.reads(),0);
  const tools=makeTools({}, {},{materials:h.materials,configSource:()=>cfg});
  const preview=await tools.find(t=>t.name==='cgi_director_compile').execute(s,h.exec);
  assert.equal(preview.storyboard.references[0].attachmentId,ref.attachmentId);
  assert.equal(preview.previewDigest,compiled.digest);
});
test('先审核后费用授权，拒绝时不读图片；授权后实际读取并且只发送已绑定数据；原项目不写入 Base64',async t=>{
  const h=harness(),root=await mkdtemp(join(tmpdir(),'film-materials-'));t.after(()=>rm(root,{force:true,recursive:true}));
  const store=createStore(root),s=source(),compiled=compileDirectorSource(s,cfg.route,{attachmentLookup:await h.materials.lookup(h.exec)});
  let approved=false,posts=0,question;
  const service=createVideoService({store,configSource:()=>cfg,materials:h.materials,
    ask:async(_e,q)=>{question=q.question;return {approved:q.id==='cgi_review'||approved};},
    clientFactory:()=>({submit:async body=>{posts++;assert.equal(body.content[1].image_url.url,'data:image/png;base64,'+png.toString('base64'));assert.equal(body.content[1].role,'first_frame');return {taskId:'fake-task'};}})});
  const owner=sessionOwner(h.exec),p=await service.prepare({...s,previewDigest:compiled.digest},owner,[],h.exec);
  await service.review(p.projectId,owner,h.exec);
  await service.submit(p.projectId,'seg1',owner,h.exec);
  assert.match(question,/发送 1 张用户图片至MetaOntic AI/);assert.equal(h.reads(),0);assert.equal(posts,0);
  approved=true;
  const result=await service.submit(p.projectId,'seg1',owner,h.exec);
  assert.equal(result.segments[0].taskId,'fake-task');assert.equal(h.reads(),1);assert.equal(posts,1);
  await service.submit(p.projectId,'seg1',owner,h.exec);assert.equal(posts,1);
  const record=await readFile(join(root,'projects',p.projectId+'.json'),'utf8');assert.ok(!record.includes('base64,'));
});
test('读取失败维持 draft，不记提交、不调用渠道；当前会话外附件被拒绝',async t=>{
  const h=harness(),root=await mkdtemp(join(tmpdir(),'film-material-failed-'));t.after(()=>rm(root,{force:true,recursive:true}));
  const store=createStore(root),s=source(),compiled=compileDirectorSource(s,cfg.route,{attachmentLookup:await h.materials.lookup(h.exec)});
  let posts=0;
  const service=createVideoService({store,configSource:()=>cfg,materials:h.materials,ask:async()=>({approved:true}),clientFactory:()=>({submit:async()=>{posts++;}})});
  const owner=sessionOwner(h.exec),p=await service.prepare({...s,previewDigest:compiled.digest},owner,[],h.exec);
  await service.review(p.projectId,owner,h.exec);h.corrupt();
  await assert.rejects(service.submit(p.projectId,'seg1',owner,h.exec),/格式不匹配/);
  assert.equal((await service.read(p.projectId,owner)).segments[0].state,'draft');assert.equal(posts,0);
});
test('离线参考预演只使用实际上传图，未绑定图与首帧明确区分，未改变审批或生产摘要',async t=>{
  const h=harness(),root=await mkdtemp(join(tmpdir(),'film-preview-'));t.after(()=>rm(root,{force:true,recursive:true}));
  const store=createStore(root),s=exampleStory({ratio:'9:16'});s.title='测试 <script>alert(1)</script>';
  const compiled=compileDirectorSource(s,noInline.route);
  const service=createVideoService({store,configSource:()=>noInline,materials:h.materials,ask:async()=>{throw Error('不应弹费用');},clientFactory:()=>{throw Error('不应调用模型');}});
  const owner=sessionOwner(h.exec),p=await service.prepare({...s,previewDigest:compiled.digest},owner,[],h.exec);
  await assert.rejects(service.keyframePreview({projectId:p.projectId},owner,h.exec),/暂无真实上传图片/);
  const r=await service.keyframePreview({projectId:p.projectId,selections:[{shotId:'s2',attachmentId:ref.attachmentId}]},owner,h.exec);
  assert.equal(r.coveredShots,1);assert.equal(r.totalShots,3);assert.equal(r.previewDigest,p.digest);
  const html=await readFile(r.localPath,'utf8');
  assert.match(html,/仅预演选图 · 未绑定制作/);assert.match(html,/此镜头没有本地参考画面/);
  assert.match(html,/aspect-ratio:9 \/ 16/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('data:image/png;base64,'+png.toString('base64')));
  const after=await service.read(p.projectId,owner);assert.equal(after.status,'draft');assert.deepEqual(after.references,[]);
  await assert.rejects(service.keyframePreview({projectId:p.projectId,selections:[{shotId:'invalid',attachmentId:ref.attachmentId}]},owner,h.exec),/不合法/);
});
test('本地附件能力默认关闭，显式配置/环境启用；切换到其他渠道不继承能力',()=>{
  assert.equal(publicConfig(noInline).inlineImages,false);
  assert.equal(publicConfig(cfg).inlineImages,true);
  assert.equal(publicConfig(resolveConfig({}, {METAONTIC_CGI_INLINE_IMAGES:'true'})).inlineImages,true);
  assert.equal(publicConfig(resolveConfig({provider:'ark',model:'ep-test',modelFamily:'seedance-2.0'},{METAONTIC_CGI_INLINE_IMAGES:'true'})).inlineImages,false);
});

test('普通商品简报按本轮原话纠正广告扩写，仅提供当前上传的参考，不读取或泄漏图片字节',async()=>{
  const h=harness(),subject='民勤人参果',text='生成一个15S的民勤人参果视频';
  const current={...ref,attachmentId:'current-image'};
  const message=event(current);
  message.seq=5;message.data.content.unshift({type:'text',text});
  h.events.push({type:'turn/start',seq:4},message);
  const run=async config=>makeTools({}, {},{materials:h.materials,productionTools:true,configSource:()=>config})
    .find(t=>t.name==='cgi_director_brief').execute({scene:'agriculture',subject,goal:'制作产品宣传广告',campaignType:'product_ad',visualApproach:'cgi_tvc',ratio:'16:9',briefMode:'new'},h.exec);
  const result=await run(cfg);
  assert.equal(result.request.goal,text);
  assert.equal(result.visualDirection.approach,'natural');
  assert.equal(result.creativeDirection.type,'standard');
  assert.equal(result.quickPlan.endMs.length,7);
  assert.equal(result.quickRules.status,'loaded');
  assert.deepEqual(result.currentMaterials.images.map(x=>x.attachmentId),[current.attachmentId]);
  assert.equal(result.currentMaterials.inlineEnabled,true);
  assert.equal(result.currentMaterials.canBindProduct,false);
  const both=await run(resolveConfig({apiKey:'fixture',inlineImages:true,referenceImages:true},{}));
  assert.equal(both.currentMaterials.canBindProduct,true);
  assert.equal(h.reads(),0);
  assert.equal((await run(noInline)).currentMaterials.inlineEnabled,false);
  message.data.content[0].text='制作一条民勤人参果 CGI 宣传广告';
  const ad=await run(cfg);
  assert.equal(ad.visualDirection.approach,'cgi_tvc');
  assert.equal(ad.quickPlan,undefined);
});
