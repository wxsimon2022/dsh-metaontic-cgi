import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {cgiStory,applyMotionFixture} from './fixtures/cgi-story.mjs';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {recommendBrief,explicitGoalDuration} from '../src/businesses/director/brief.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {makeTools} from '../src/platform/dsh.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {deliveryMetadata} from '../src/shared/video-delivery.js';
import {metadataMp4} from './fixtures/mp4-metadata.mjs';
const cfg=resolveConfig({apiKey:'mock-cgi-test'},{}),compile=s=>compileDirectorSource(s,cfg.route);
const errors=c=>c.spec.quality.issues.filter(x=>x.severity==='error').map(x=>x.code);
const goal='生成一个10S的车厘子宣传大片';
// Synthetic user-described cherry product fixture, never a real model result.
function cherry(){
 const s=cgiStory({scene:'food',subject:'车厘子',origin:null,goal}),story=s.storyboard,d=story.visualDesign,p=story.visualBible.subjects[0];
 const fact='测试用户描述：深红圆润果实，绿褐色果梗，天然表皮有微细纹理，果实有自然大小差异';
 s.creative.request.facts=[fact];delete s.creative.request.durationSeconds;
 s.title='红色瞬间';
 s.creative.treatment={coreMessage:'以圆润深红车厘子与自然果梗的真实轮廓组织空间运动',hook:'侧后自然柔光中车厘子快速掠过前景',development:'不同大小果实从不同深度进入，侧光呈现天然果皮色阶，再随真实接触减速落位',ending:'两三颗独立果实非对称聚拢主视觉',visualStyle:'红色自然色阶、柔和补光和干净背景',soundDesign:'无原生音频'};
 Object.assign(p,{appearance:fact,lockedDetails:'真实果梗及果形，保持自然个体差异，无额外品种和产地宣称',knowledge:{identityKind:'generic',status:'grounded',facts:[{aspect:'exterior',statement:fact,basis:'user',evidence:fact}],unknowns:['具体品种、产地、切面与甜度']},productFidelity:{form:'完整圆润果实和独立细果梗，自然大小差异',surface:'深红天然表皮细微纹理，保留暗部红色',material:'自然宽柔高光，不要镜面塑料和蜡质',interior:'不展示未知切面',continuity:'各果实自身的轮廓果梗保持，运动中不融合',avoid:'不变成其他水果，不伪造品牌或规格'}});
 story.visualBible.style={mood:'鲜食广告自然动势',palette:'深红、绿褐、浅暖白',lighting:'侧后宽柔光和正面低补光，暗部红色保留',texture:'真实水果表面微纹及柔和反光'};
 const [a,b,c,h]=story.shots;
 const change=(sh,startMs,endMs,action,entryState,exitState,subjectMotion)=>{Object.assign(sh,{startMs,endMs,action,entryState,exitState});Object.assign(sh.beat,{subjectMotion,visibleChange:action,viewerEffect:exitState,physicalGuard:'果实形态与各自果梗不变形、不融合；接触和减速合理'});};
 change(a,0,1800,'完整车厘子侧向掠入光区，镜头迅速跟随露出果梗','侧面果实从暗部进入','完整果实轮廓与果梗可辨','subject');
 change(b,1800,4200,'镜头横移，前景不同大小果实交错，光线揭示真实红色果皮纹理','同一果实边缘与果梗入镜','近景真实果皮色阶与果梗可辨','subject');b.transitionDetail='匹配前镜红色果皮，以果梗方向承接跟拍';
 change(c,4200,8100,'三颗完整果实沿交错弧线先后转动进入主光，接近展示面后自然减速接触并错落落位','真实果实不同深度的侧面轮廓','三颗车厘子错落接触展示面，轮廓与果梗清楚','subject');c.transitionDetail='沿前镜果皮边界拉开空间，交错果实进入主光';
 change(h,8100,10000,'错落车厘子在明净背景前保持稳定，侧面补光保留红色与细纹','同一三颗果实错落落位','三颗果实与不同果梗朝向清晰可辨，留白干净','still');h.transitionDetail='承接同一错落落位及果梗方向';
 story.editorial.visualMotif='果梗弧线与圆润车厘子轮廓贯穿';
 story.campaign={type:'brand_film',concept:'真实车厘子果形从局部色泽进入交错空间运动与落位',differentiation:'利用果梗曲线与自然个体差异，非水环光环',shift:{fromShotId:a.id,toShotId:c.id,visualChange:'单果轮廓到多果错落落位'},evidence:[{shotId:b.id,kind:'observable_feature',observation:fact}],heroShotId:h.id};
 d.artDirection='暖红虚拟空间，重视红色暗部的自然层次及果皮微纹';
 d.escalation='单果掠入、近景自然色阶、错落姿态动态接触、稳定落位';
 d.effects=[{shotId:a.id,technique:'suspension',element:'完整车厘子',motion:a.action,startState:a.entryState,endState:a.exitState,guard:a.beat.physicalGuard},{shotId:b.id,technique:'material_reveal',element:'自然深红果皮',motion:b.action,startState:b.entryState,endState:b.exitState,guard:b.beat.physicalGuard},{shotId:c.id,technique:'scale_transition',element:'三颗完整车厘子',motion:c.action,startState:c.entryState,endState:c.exitState,guard:c.beat.physicalGuard}];
 d.productIdea={subjectId:p.id,feature:{aspect:'exterior',basis:'known_feature',statement:fact},proofShotId:b.id,mechanism:'以独立果梗和天然果形的弧线组织多果前后位移，落位显示个体差异',climaxType:'product_motion',climaxResult:c.exitState,heroResult:h.exitState};
 d.productionDesign={art:{surface:'天然深红果皮细微纹理，暗部保留红色不发黑；柔和宽高光',lighting:'侧后主光柔和，正侧补光保留色阶',space:'干净虚拟棚中前后景深度，背景不争夺视线',props:'无无关餐具、光轨、水环或装饰'},openingImage:'单果有轮廓和果梗，侧向进入近景',peak:{target:'product_body',start:c.entryState,turn:'三颗保持独立形状的果实沿交错路径进入主光，先后接近展示面',end:c.exitState},heroComposition:'三颗不同果梗朝向的车厘子错落于中景，前后层次与干净留白'};
 applyMotionFixture(s);
 d.motionDesign.art.motif='真实车厘子果梗与果形轮廓的原创弧线';
 d.motionDesign.events[0].carrier='product';d.motionDesign.events[0].kind='reveal';
 return s;
}
test('10S明确原文恢复片长，不默认为15秒；冲突阻止，不猜多个时长',()=>{
 assert.equal(explicitGoalDuration(goal),10);
 assert.equal(explicitGoalDuration('生成10秒或15秒的商品大片'),null);
 assert.equal(explicitGoalDuration('展示支持10秒快充的商品'),null);
 const req=cherry().creative.request;
 assert.equal(recommendBrief(req,cfg.route).decision.durationSeconds,10);
 assert.ok(recommendBrief({...req,durationSeconds:15},cfg.route).blockers.some(x=>x.code==='DURATION_TEXT_MISMATCH'));
});
test('车厘子原创商品主事件：10秒单请求、480p、原商品及果皮依据；非农产品也通过',()=>{
 const r=compile(cherry());assert.deepEqual(errors(r),[],JSON.stringify(r.spec.quality.issues));
 assert.equal(r.spec.plan.totalDurationMs,10000);assert.equal(r.spec.plan.segments.length,1);assert.equal(r.spec.resolution,'480p');
 assert.match(r.spec.plan.segments[0].prompt,/用户指定创作主体：车厘子；本段准确 10 秒/);
 assert.match(r.spec.plan.segments[0].prompt,/三颗保持独立形状的果实/);
 assert.doesNotMatch(r.spec.plan.segments[0].prompt,/保温杯|苹果|蜜瓜/);
 assert.deepEqual(errors(compile(cgiStory({scene:'product',subject:'保温杯',origin:null,goal:'10秒保温杯品牌广告大片'}))),[]);
});
test('换商品不允许错用旧档案；静止、装饰性动态预算与过长结尾不通过',()=>{
 const swapped=cherry();swapped.creative.request.subject='蜜瓜';swapped.creative.request.goal='生成10秒蜜瓜宣传大片';
 assert.ok(errors(compile(swapped)).includes('CGI_IDEA_IDENTITY_MISMATCH'));
 const still=cherry();const [a,b,c,h]=still.storyboard.shots;
 b.beat.subjectMotion='still';b.beat.holdReason='测试无效长时间停留';a.beat.subjectMotion='still';a.beat.holdReason='测试无效长时间停留';
 assert.ok(errors(compile(still)).includes('CGI_PRE_PEAK_STATIC'));
 const hero=cherry();const sh=hero.storyboard.shots;sh[2].endMs=6500;sh[3].startMs=6500;hero.storyboard.visualDesign.heroHoldMs=3400;
 assert.ok(errors(compile(hero)).includes('CGI_HERO_HOLD_EXCESS'));
 const deco=cherry(),events=deco.storyboard.visualDesign.motionDesign.events;
 for(const event of events.slice(0,3)){event.carrier='environment';event.kind='graphic';}
 assert.ok(errors(compile(deco)).includes('CGI_PRODUCT_EVENT_BUDGET'));
});
test('同会话最新简报约束旧草稿、错时长与旧项目；后续轮次仍可读历史',async t=>{
 const root=await mkdtemp(join(tmpdir(),'cgi-intent-'));t.after(()=>rm(root,{recursive:true,force:true}));
 let turn=3;
 const e={agent:{session:{id:'intent-test',header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>[{type:'turn/start',seq:turn}]}}};
 const store=createStore(root);
 const tools=new Map(makeTools({}, {},{store,configSource:()=>cfg,clientFactory:()=>{throw Error('不得调用渠道');}}).map(x=>[x.name,x]));
 const use=(name,args)=>tools.get(name).execute(args,e);
 const previous=cgiStory();const prior=compile(previous);
 const service=createVideoService({store,configSource:()=>cfg});
 const old=await service.prepare({...previous,previewDigest:prior.digest},sessionOwner(e));
 const draft=use('cgi_director_draft',{action:'start',title:previous.title,creative:previous.creative});
 const source=cherry();await use('cgi_director_brief',source.creative.request);
 assert.throws(()=>use('cgi_director_compile_draft',{draftId:draft.draftId}),/主体与已确认/);
 assert.throws(()=>use('cgi_director_draft',{action:'start',title:source.title,creative:{...source.creative,request:{...source.creative.request,goal:'生成15秒车厘子宣传大片',durationSeconds:15}}}),/制作规格/);
 await assert.rejects(use('cgi_video_review',{projectId:old.projectId}),/主体与已确认/);
 const saved=use('cgi_director_draft',{action:'start',title:source.title,creative:source.creative});assert.ok(saved.draftId);
 turn++;assert.equal((await use('cgi_video_projects',{action:'read',projectId:old.projectId})).subject,'天水花牛苹果');
});
test('播放器元数据保留计划、实际时长及异常，不把15秒源片标成10秒',()=>{
 const projectId='a'.repeat(64),owner='b'.repeat(64);
 const d=deliveryMetadata({version:1,projectId,owner,localPath:'/tmp/outputs/'+projectId+'/seg1.mp4',segmentId:'seg1',bytes:100,durationMs:10000,actualDurationMs:15104,technicalStatus:'mismatch',segmentCount:1,segmentIndex:1,ratio:'16:9',resolution:'480p',subject:'车厘子'});
 assert.equal(d.durationMs,10000);assert.equal(d.actualDurationMs,15104);assert.equal(d.technicalStatus,'mismatch');assert.equal(d.subject,'车厘子');
});

test('模拟渠道：10秒请求返回15秒标不符；同任务ID重复绑定阻断，无自动再提交',async t=>{
 const root=await mkdtemp(join(tmpdir(),'cgi-task-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=createStore(root),owner='a'.repeat(64);let submits=0,queries=0;
 const media=metadataMp4({ms:15100});
 const service=createVideoService({store,configSource:()=>cfg,ask:async()=>({approved:true}),
   clientFactory:()=>({async submit(body){assert.equal(body.duration,10);submits++;return {taskId:'same-provider-id'};},async query(id){queries++;return {id,state:'succeeded',model:cfg.route.model,videoUrl:'https://example.test/result.mp4'};}}),
   download:async(_u,path)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,media);return {localPath:path,bytes:media.length};}});
 const source=cherry(),make=async s=>service.prepare({...s,previewDigest:compile(s).digest},owner);
 const p=await make(source);
 await service.review(p.projectId,owner);await service.submit(p.projectId,'seg1',owner);await service.status(p.projectId,'seg1',owner);
 const delivered=await service.downloadResult(p.projectId,'seg1',owner);
 assert.equal(delivered.delivery.technicalStatus,'mismatch');assert.equal(delivered.delivery.durationMs,10000);assert.equal(delivered.delivery.actualDurationMs,15100);
 assert.match(delivered.deliveryAssessment,/规格不符.*时长.*15\.1.*预期10/);
 const another=await make(cgiStory({scene:'product',subject:'保温杯',origin:null,goal:'10秒保温杯品牌广告大片'}));
 await service.review(another.projectId,owner);const repeat=await service.submit(another.projectId,'seg1',owner);
 assert.equal(repeat.segments[0].state,'submission_unknown');assert.equal(repeat.segments[0].taskId,null);assert.equal(repeat.segments[0].error.code,'TASK_ID_ALREADY_BOUND');
 await assert.rejects(service.bindExisting(another.projectId,'seg1','same-provider-id',owner),/拒绝串片/);
 await service.submit(another.projectId,'seg1',owner);assert.equal(submits,2);assert.equal(queries,1);
});
