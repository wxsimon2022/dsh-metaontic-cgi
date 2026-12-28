import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resolveConfig,hash} from '../src/providers/seedance/config.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createMaterials} from '../src/platform/materials.js';
import {makeTools} from '../src/platform/dsh.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {assessCgiQualityEngine,prioritizedCgiLines} from '../src/businesses/director/cgi-quality-engine.js';
import {createProductAssetLibrary} from '../src/businesses/director/product-assets.js';
import {routeRules} from '../src/core/manifest.js';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
const cfg=resolveConfig({apiKey:'fixture-not-real',referenceImages:true,inlineImages:true},{});
const modern=()=>applyCreativeLabFixture(cgiStory());
const compile=s=>compileDirectorSource(s,cfg.route);
test('CGI Director 3.0：按真实当前品类给出不同美术倾向，10秒/480p及用户选择比例不被改写',()=>{
  for(const [subject,expected] of [['民勤蜜瓜','produce'],['车厘子','produce'],['香水','beauty'],['耳机','electronics'],['汽车','automotive']]){
    const b=recommendBrief({subject,scene:'product',goal:'生成10秒宣传大片',visualApproach:'cgi_tvc'},cfg.route);
    assert.equal(b.qualityProfile.industry,expected);assert.equal(b.decision.durationSeconds,10);assert.equal(b.decision.resolution,'480p');assert.equal(b.decision.ratio,null);
    assert.ok(b.blockers.some(x=>x.code==='RATIO_CHOICE_REQUIRED'));
  }
  const b=recommendBrief({subject:'苹果',scene:'product',goal:'仅真实展示',visualApproach:'natural'},cfg.route);assert.equal(b.qualityProfile,undefined);
  assert.ok(routeRules({scene:'product',visualApproach:'cgi_tvc'}).modules.includes('knowledge/cgi-quality-engine.md'));
});
test('编译实际镜头优先真实身份与硬约束，不删原始动态阶段、特效、事实，诊断不虚构评分',()=>{
 const source=modern(),compiled=compile(source),q=compiled.spec.quality.cgiDirector3,p=compiled.spec.plan.segments[0].prompt;
 assert.equal(compiled.spec.quality.readyForReview,true);assert.equal(q.version,'cgi-director-quality-v3');assert.equal(q.timeline.durationMs,10000);assert.equal(q.timeline.heroHoldMs,1200);
 assert.equal(q.timeline.focal.climax,'s3');assert.equal(q.timeline.shots.length,4);assert.equal(q.timeline.productVisiblePlannedMs,10000);
 assert.equal(q.promptDiagnostics[0].characters,p.length);assert.equal(q.artChecks.length,3);assert.equal(q.score,undefined);
 assert.ok(p.indexOf('商品「'+source.creative.request.subject+'」实物外观约束')<p.indexOf('选定 CGI 创意路线'));
 assert.match(p,/执行优先级/);assert.ok(p.indexOf('执行优先级')<p.indexOf('视觉风格：'));
 assert.ok(!p.includes('定向布光：'+source.storyboard.visualDesign.productionDesign.art.lighting));assert.match(p,/高潮三阶段/);assert.ok(p.includes(source.creative.request.facts[0]));
 assert.match(p,/0–2秒/);assert.match(p,/8–10秒/);
 assert.deepEqual(prioritizedCgiLines(['开头'],['相同行','相同行'],['身份','约束'],['重复台词','重复台词']).slice(-2),['重复台词','重复台词']);
 const shot=compiled.spec.storyboard.shots[2];shot.camera.movement='orbit';shot.startMs=shot.endMs-1300;
 const warns=[];assessCgiQualityEngine(compiled.spec.storyboard,recommendBrief(source.creative.request,cfg.route),(...args)=>warns.push(args));
 assert.ok(warns.some(x=>x[0]==='CGI2_COMPLEX_MOTION_SHORT'&&x[4].includes('s3')));
 assert.ok(warns.some(x=>x[0]==='CGI2_PRODUCT_EVENT_READABILITY'));
 assert.ok(!compile(cgiStory()).spec.quality.cgiDirector3); // old independent plans remain compatible
});
async function assetFixture(t){
 const root=await mkdtemp(join(tmpdir(),'cgi-quality-assets-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=createStore(root),source=modern();
 const data=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]); // synthetic bytes; host mock only
 const ref={attachmentId:'actual-product-photo',name:'product.png',mediaType:'image/png',bytes:data.length,width:100,height:100};
 const subject=source.storyboard.visualBible.subjects[0];
 subject.basis='reference';subject.referenceIds=['actual'];
 source.storyboard.references=[{id:'actual',kind:'image',role:'reference_image',source:'user_provided',scope:'product_exterior',attachmentId:ref.attachmentId}];
 source.storyboard.groups=[{id:'seg1',shotIds:source.storyboard.shots.map(s=>s.id),referenceIds:['actual']}];
 const current=source.creative.request;
 let bytes=Buffer.from(data),approved=true,mutate=false,questionCount=0;
 const events=[{type:'turn/start',seq:1},{type:'user/message',data:{source:{kind:'user'},role:'user',content:[{type:'image',attachment:ref}]}}];
 const exec={callId:'fixture-call',agent:{session:{id:'cgi-quality-asset',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>events}}};
 const owner=sessionOwner(exec),materials=createMaterials(()=>({readImage:async()=>({ref,data:bytes})}));
 const compiled=compileDirectorSource(source,cfg.route,{attachmentLookup:await materials.lookup(exec)});assert.equal(compiled.spec.quality.readyForReview,true,JSON.stringify(compiled.spec.quality.issues));
 const project={schemaVersion:1,id:hash(owner+compiled.digest),owner,spec:compiled.spec,digest:compiled.digest,route:cfg.route,review:{digest:compiled.digest},updatedAt:new Date().toISOString(),jobs:{seg1:{state:'draft'}}};
 await store.write(project);
 const library=createProductAssetLibrary({store,materials,ask:async()=>{questionCount++;if(mutate)bytes[10]^=1;return {approved};}});
 return {store,source,current,project,ref,exec,events,owner,materials,library,approve:v=>approved=v,mutate:v=>mutate=v,questions:()=>questionCount};
}
test('商品资料复用：仅同会话同品种产地已审核项目，真实上传引用及原用户事实，实际宿主批准与字节复验',async t=>{
 const f=await assetFixture(t),cards=await f.library.list(f.current,f.owner);
 assert.equal(cards.cards.length,1);assert.equal(cards.cards[0].uploadedReferenceCount,1);
 assert.equal((await f.library.list({...f.current,subject:'民勤金红宝蜜瓜'},f.owner)).cards.length,0);
 assert.equal((await f.library.list({...f.current,origin:'其他产地'},f.owner)).cards.length,0);
 assert.equal((await f.library.list(f.current,'other-owner')).cards.length,0);
 await assert.rejects(f.library.reuse({projectId:f.project.id},{...f.current,subject:'车厘子'},f.owner,f.exec),/当前已确认商品/);
 f.approve(false);assert.equal((await f.library.reuse({projectId:f.project.id},f.current,f.owner,f.exec)).status,'not_approved');
 f.approve(true);const approved=await f.library.reuse({projectId:f.project.id},f.current,f.owner,f.exec);
 assert.equal(approved.status,'confirmed_reuse');assert.deepEqual(approved.userFacts,f.current.facts);
 assert.equal(approved.references[0].scope,'product_exterior');assert.equal(approved.references[0].attachmentId,f.ref.attachmentId);
 assert.equal(approved.appearance,undefined);assert.equal(approved.review,undefined);assert.equal(f.questions(),2);
 f.mutate(true);await assert.rejects(f.library.reuse({projectId:f.project.id},f.current,f.owner,f.exec),/附件已变化/);
 const p=await f.store.read(f.project.id,f.owner);p.review=null;await f.store.write(p);
 assert.equal((await f.library.list(f.current,f.owner)).cards.length,0);
});
test('DSH 入口商品资产列表需当前轮简报；新商品新轮不会沿用历史商品',async t=>{
 const f=await assetFixture(t),ctx={get(){return null;}};
 const tools=new Map(makeTools(ctx,{}, {store:f.store,materials:f.materials,configSource:()=>cfg}).map(x=>[x.name,x]));
 const asset=(args)=>tools.get('cgi_product_assets').execute(args,f.exec);
 await assert.rejects(asset({action:'list'}),/当前对话/);
 await tools.get('cgi_director_brief').execute(f.current,f.exec);
 assert.equal((await asset({action:'list'})).cards.length,1);
 f.events.push({type:'turn/start',seq:2});await assert.rejects(asset({action:'list'}),/当前对话/);
 // Explicitly build new valid current brief (origin omitted entirely).
 const {origin,...newRequest}=f.current;
 await tools.get('cgi_director_brief').execute({...newRequest,subject:'车厘子',goal:'生成10秒车厘子宣传大片',facts:[]},f.exec);
 assert.equal((await asset({action:'list'})).cards.length,0);
});
