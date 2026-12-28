import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cgiStory} from './fixtures/cgi-story.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {buildBody} from '../src/businesses/video/spec.js';
import {createStore} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {sampleTargets} from '../src/businesses/video/frame-sampler.js';
import {loadRules} from '../src/core/prompt-loader.js';
const cfg=resolveConfig({apiKey:'mock-cgi',referenceImages:true},{});
const compile=s=>compileDirectorSource(s,cfg.route);
const codes=r=>r.spec.quality.issues.map(i=>i.code);
test('新版商品 CGI 必须有可执行美术与三阶段高潮；旧光环悬浮和重复状态不得准备',async t=>{
 const s=cgiStory();delete s.storyboard.visualDesign.productionDesign;
 const r=compile(s);assert.ok(codes(r).includes('CGI_PRODUCTION_DESIGN_MISSING'));
 const dir=await mkdtemp(join(tmpdir(),'cgi-execution-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(dir),configSource:()=>cfg,clientFactory:()=>{throw Error('不得付费')}});
 await assert.rejects(service.prepare({...s,previewDigest:r.digest},'owner'),/CGI_PRODUCTION_DESIGN_MISSING/);
 assert.deepEqual(await service.list('owner'),[]);
 const repeated=cgiStory(),d=repeated.storyboard.visualDesign;
 d.effects[2].technique='suspension';d.productIdea.climaxType='product_motion';
 d.productionDesign.peak.target='product_body';
 assert.ok(codes(compile(repeated)).includes('CGI_PEAK_REPEATED_SUSPENSION'));
 d.productionDesign.peak.turn=d.productionDesign.peak.start;
 assert.ok(codes(compile(repeated)).includes('CGI_PEAK_NO_PROGRESS'));
 d.productionDesign.peak.end='未曾安排的产品状态';assert.ok(codes(compile(repeated)).includes('CGI_PEAK_STATE_CONFLICT'));
 d.productionDesign.peak.target='environment';assert.ok(codes(compile(repeated)).includes('CGI_PEAK_TARGET_MISMATCH'));
 d.productionDesign.art.surface='高级感';assert.ok(codes(compile(repeated)).includes('CGI_PRODUCTION_GENERIC'));
 d.productionDesign.heroComposition=d.productionDesign.openingImage;assert.ok(codes(compile(repeated)).includes('CGI_HERO_REPEATED_OPENING'));
});
test('有实物图时真实身份绑定优先：范围、当前段实际编号、实际 API 图片内容与风格图隔离',()=>{
 const s=cgiStory(),story=s.storyboard,p=story.visualBible.subjects[0];
 story.references=[
  {id:'style',kind:'image',role:'reference_image',source:'user_confirmed',scope:'style',url:'https://example.com/style.jpg'},
  {id:'actual',kind:'image',role:'reference_image',source:'user_confirmed',scope:'product_exterior',url:'https://example.com/actual.jpg'}
 ];
 p.basis='reference';p.referenceIds=['actual'];
 story.groups=[{id:'seg1',shotIds:story.shots.map(s=>s.id),referenceIds:['style','actual']}];
 const r=compile(s),q=r.spec.quality.cgiProduction;
 assert.equal(r.spec.quality.readyForReview,true,JSON.stringify(r.spec.quality.issues));
 assert.deepEqual(q.references.exterior,['actual']);assert.deepEqual(q.references.interior,[]);assert.deepEqual(q.references.declaredUrlIds,['actual']);
 const body=buildBody(r.spec,'seg1',cfg.route),prompt=body.content[0].text;
 assert.match(prompt,/商品整品身份优先锁定：@图片2/);
 assert.doesNotMatch(prompt,/商品整品身份优先锁定：@图片1/);
 assert.match(prompt,/@图片1 仅作为本段光色与构图倾向参考/);
 assert.match(prompt,/高潮三阶段.*5秒入镜.*6.5秒关键转折.*8秒前揭示完成/);
 assert.match(prompt,/执行美术（商品优先）/);assert.match(prompt,/最终商业构图/);
 assert.equal(body.content.length,3);assert.equal(body.duration,10);assert.equal(body.resolution,'480p');assert.equal(body.ratio,'16:9');
 assert.equal(r.spec.plan.segments.length,1);
 const b=compile(cgiStory());assert.ok(codes(b).includes('CGI_EXTERIOR_ANCHOR_MISSING'));assert.equal(b.spec.quality.cgiProduction.references.mode,'documented_text');
 assert.ok(loadRules({scene:'product',visualApproach:'cgi_tvc'}).modules.includes('knowledge/cgi-production-design.md'));
});
test('三阶段及美术真正参与冻结摘要，仅有当前段对应高潮与末镜字段',()=>{
 const s=cgiStory(),a=compile(s);s.storyboard.visualDesign.productionDesign.peak.turn='尺度拉开，产品自然棱线与轮廓清晰显露';
 const b=compile(s);assert.notEqual(a.digest,b.digest);assert.match(b.spec.plan.segments[0].prompt,/尺度拉开，产品自然棱线与轮廓清晰显露/);
 s.creative.request.ratio='9:16';s.creative.request.durationSeconds=20;s.creative.request.goal='生成20秒天水花牛苹果宣传大片';
 for(const shot of s.storyboard.shots){shot.startMs*=2;shot.endMs*=2;}
 s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2'],referenceIds:[],reason:'第一段表面证据'},{id:'seg2',shotIds:['s3','s4'],referenceIds:[],reason:'第二段商品高潮'}];
 const c=compile(s);assert.equal(c.spec.quality.readyForReview,true,JSON.stringify(c.spec.quality.issues));
 const [f,g]=c.spec.plan.segments;assert.match(f.prompt,/开场构图目标/);assert.doesNotMatch(f.prompt,/高潮三阶段|最终商业构图/);
 assert.match(g.prompt,/高潮三阶段.*0秒入镜.*3秒关键转折.*6秒前揭示完成/);assert.match(g.prompt,/最终商业构图/);assert.doesNotMatch(g.prompt,/开场构图目标/);
 assert.equal(c.spec.ratio,'9:16');
});
test('无附件可选择离线设计预演，不伪造图片，不改变原项目',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'cgi-design-board-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service=createVideoService({store:createStore(dir),configSource:()=>cfg,clientFactory:()=>{throw Error('不得调用渠道')}});
 const s=cgiStory();s.title='构图<script>测试</script>';const c=compile(s);
 const p=await service.prepare({...s,previewDigest:c.digest},'owner');
 const r=await service.keyframePreview({projectId:p.projectId,mode:'design'},'owner');
 assert.equal(r.status,'design_preview');assert.equal(r.images,0);assert.equal(r.previewDigest,p.digest);
 const page=await readFile(r.localPath,'utf8');assert.match(page,/构图文字示意 · 非生成图/);assert.match(page,/高潮三阶段/);assert.match(page,/镜头时间线/);assert.match(page,/商业美术/);
 assert.match(page,/&lt;script&gt;/);assert.doesNotMatch(page,/<script>|<img src=/);
 const after=await service.read(p.projectId,'owner');assert.equal(after.status,'draft');assert.deepEqual(after.references,[]);
 await assert.rejects(service.keyframePreview({projectId:p.projectId},'owner'),/暂无真实上传图片/);
});
test('三阶段计划优先抽前中后，但仍使用有限真实帧预算',()=>{
 const shots=cgiStory().storyboard.shots;
 const pts=sampleTargets(10000,shots,6,{climaxShotId:'s3',threePhase:true});
 for(const t of [5450,6500,7550])assert.ok(pts.includes(t),String(t));
 assert.ok(pts.length<=6);
});
