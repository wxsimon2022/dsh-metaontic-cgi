import {normalizeMotionDesign} from '../src/businesses/director/motion-design.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {makeTools} from '../src/platform/dsh.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {cgiStory,applyMotionFixture,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
const cfg=()=>resolveConfig({apiKey:'mock-cgi-test'},{}),context=id=>({agent:{session:{id,header:{agentPreset:'metaontic-cgi-director'}}}}),exec=context('owner-a');
function stage(invoke,source){
 const {title,creative,storyboard:s}=source;
 const {draftId}=invoke({action:'start',title,creative});
 const write=(key,value)=>invoke({action:'write',draftId,part:{[key]:value}});
 write('style',s.visualBible.style);
 for(const v of s.visualBible.subjects)write('subject',v);
 for(const v of s.visualBible.locations)write('location',v);
 // Reverse order to verify timeline ordering without silently truncating fields.
 for(const v of [...s.shots].reverse())write('shot',v);
 for(const v of s.references??[])write('reference',v);
 for(const v of s.groups??[])write('group',v);
 if(s.editorial)write('editorial',s.editorial);
 if(s.campaign)write('campaign',s.campaign);
 if(s.visualDesign){
   const {effects,motionDesign,...header}=s.visualDesign;
   write('visualDesign',header);
   for(const v of effects)write('effect',v);
   if(motionDesign){
     write('motionArt',motionDesign.art);
     for(const v of [...motionDesign.events].reverse())write('motionEvent',v);
     for(const k of ['typographyPlan','referenceTransfer'])if(motionDesign[k])write(k,motionDesign[k]);
   }
 }
 return {draftId,write};
}
test('大型CGI分镜分块、短编译与保存 ID，与原编译 SHA256 冻结摘要及完整提示词完全一致',async t=>{
 const root=await mkdtemp(join(tmpdir(),'cgi-drafts-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=createStore(root);
 const tools=new Map(makeTools({}, {}, {store,configSource:cfg,clientFactory:()=>{throw Error('不应调用渠道');}}).map(x=>[x.name,x]));
 const invoke=(name,args,execution=exec)=>tools.get(name).execute(args,execution);
 const source=applyMotionFixture(cgiStory());
 const legacy=await invoke('cgi_director_compile',{...source,includePrompts:true});
 assert.equal(legacy.quality.readyForReview,true);
 const packets=[];
 const {draftId,write}=stage(a=>{packets.push(JSON.stringify(a).length);return invoke('cgi_director_draft',a);},source);
 assert.ok(packets.length>10);assert.ok(Math.max(...packets)<9000);
 assert.ok(JSON.stringify({draftId}).length<100);
 const preview=await invoke('cgi_director_compile_draft',{draftId,includePrompts:true});
 assert.equal(preview.previewDigest,legacy.previewDigest);
 assert.deepEqual(preview.segments,legacy.segments);
 const hidden=await invoke('cgi_director_compile_draft',{draftId});
 assert.match(hidden.nextStep,/尚未保存/);
 assert.ok(hidden.segments.every(s=>!Object.hasOwn(s,'prompt')));
 assert.equal((await store.list(sessionOwner(exec))).length,0);
 const saved=await invoke('cgi_video_prepare_draft',{draftId,previewDigest:preview.previewDigest});
 assert.equal(saved.status,'draft');assert.equal(saved.ratio,'16:9');assert.equal(saved.resolution,'480p');
 const next=structuredClone(source.storyboard.shots[0]);next.camera.path+='，微微前移';
 write('shot',next);
 await assert.rejects(invoke('cgi_video_prepare_draft',{draftId,previewDigest:preview.previewDigest}),/已变化/);
 assert.equal((await store.list(sessionOwner(exec))).length,1);
 assert.throws(()=>invoke('cgi_director_compile_draft',{draftId},context('owner-b')),/当前会话找不到/);
});
test('重试单模块幂等，拒绝跨会话、超长和多模块写入，过期不复用',()=>{
 let clock=0;const d=createDirectorDrafts({now:()=>clock});
 const source=applyMotionFixture(cgiStory()),owner='session-a';
 const {draftId,write}=stage(a=>d.execute(a,owner),source);
 const first=source.storyboard.shots[0];write('shot',first);
 assert.equal(d.read(draftId,owner).storyboard.shots.length,source.storyboard.shots.length);
 assert.throws(()=>d.execute({action:'write',draftId,part:{style:{},shot:first}},owner),/每次仅/);
 assert.throws(()=>d.execute({action:'write',draftId,part:{shot:{...first,action:'x'.repeat(10000)}}},owner),/参数过长/);
 assert.throws(()=>d.read(draftId,'session-b'),/当前会话找不到/);
 clock=60*60*1000;
 assert.throws(()=>d.read(draftId,owner),/草稿已过期/);
});
test('缺失模块不进入审核，禁止伪造摘要或准备跨会话草稿',async t=>{
 const root=await mkdtemp(join(tmpdir(),'cgi-drafts-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=createStore(root),source=applyMotionFixture(cgiStory());
 const tools=new Map(makeTools({}, {},{store,configSource:cfg,clientFactory:()=>{throw Error('不应调用渠道');}}).map(x=>[x.name,x]));
 const {draftId}=tools.get('cgi_director_draft').execute({action:'start',title:source.title,creative:source.creative},exec);
 const result=tools.get('cgi_director_compile_draft').execute({draftId},exec);
 assert.equal(result.canPrepare,false);
 await assert.rejects(tools.get('cgi_video_prepare_draft').execute({draftId,previewDigest:'0'.repeat(64)},context('other')),/当前会话找不到/);
 assert.equal((await store.list(sessionOwner(exec))).length,0);
});

test('超过 17814 字符的导演源无损分块暂存，单次调用保持有界（传输压力测试，非有效成片分镜）',()=>{
 const d=createDirectorDrafts(),owner='long-transport',source=applyMotionFixture(cgiStory());
 const base=source.storyboard.shots[0];
 // Deliberately exercise transport size independently from semantic compilation.
 source.storyboard.shots=Array.from({length:16},(_,i)=>({
   ...structuredClone(base),id:'transport-'+i,startMs:i*1000,endMs:(i+1)*1000,
   action:'第'+i+'镜：'+('真实材质与运动路径保持；光影过渡、主体轮廓连续。'.repeat(36))
 }));
 source.storyboard.visualDesign.motionDesign.events=source.storyboard.shots.map((shot,i)=>({...structuredClone(source.storyboard.visualDesign.motionDesign.events[0]),shotId:shot.id,midState:shot.action}));
 assert.ok(JSON.stringify(source).length>17814);
 const sizes=[];
 const {draftId}=stage(a=>{sizes.push(JSON.stringify(a).length);return d.execute(a,owner);},source);
 const staged=d.read(draftId,owner);
 assert.ok(Math.max(...sizes)<9000);
 assert.deepEqual(staged.storyboard.shots,source.storyboard.shots);
 assert.deepEqual(staged.creative,source.creative);
 assert.deepEqual(staged.storyboard.visualBible,source.storyboard.visualBible);
 assert.deepEqual(staged.storyboard.visualDesign,source.storyboard.visualDesign);
});

// Serialize each real argument before execution to exercise the model/tool
// boundary; no live DSH or paid provider is involved.
function microStage(send,id,source){
 const {storyboard:s}=source,packets=[];
 function packet(section,entryId,fields){
   const args={draftId:id,section,...(entryId?{entryId}:{}),fields},raw=JSON.stringify(args);
   assert.ok(raw.length<=900);assert.ok(Buffer.byteLength(raw,'utf8')<=1800);
   packets.push(raw);return send(JSON.parse(raw));
 }
 function module(section,value,entryId,identity){
   const ops=[];
   function walk(v,path){
     if(typeof v==='string'){
       const chars=[...v];
       if(chars.length<=240)ops.push({path,text:v});
       else for(let i=0;i<chars.length;i+=220)ops.push({path,text:chars.slice(i,i+220).join(''),chunk:i/220,more:i+220<chars.length});
     }else if(Number.isSafeInteger(v))ops.push({path,number:v});
     else if(typeof v==='boolean')ops.push({path,flag:v});
     else if(Array.isArray(v)){
       if(!v.length)ops.push({path,empty:true});
       else if(v.every(x=>typeof x==='string'&&[...x].length<=240)&&v.length<=12&&Buffer.byteLength(JSON.stringify(v),'utf8')<650)ops.push({path,texts:v});
       else v.forEach((item,i)=>walk(item,path?path+'.'+i:String(i)));
     }else for(const [k,val] of Object.entries(v))if(path||k!==identity)walk(val,path?path+'.'+k:k);
   }
   walk(value,'');
   let batch=[];
   const fits=fields=>{const raw=JSON.stringify({draftId:id,section,...(entryId?{entryId}:{}),fields});return fields.length<=12&&raw.length<=900&&Buffer.byteLength(raw,'utf8')<=1800;};
   for(const op of ops){if(!fits([...batch,op])){packet(section,entryId,batch);batch=[];}batch.push(op);}
   if(batch.length)packet(section,entryId,batch);
 }
 module('treatment',source.creative.treatment);
 module('style',s.visualBible.style);
 for(const v of s.visualBible.subjects)module('subject',v,v.id,'id');
 for(const v of s.visualBible.locations)module('location',v,v.id,'id');
 for(const v of s.references??[])module('reference',v,v.id,'id');
 for(const v of s.groups??[])module('group',v,v.id,'id');
 if(s.editorial)module('editorial',s.editorial);
 if(s.campaign)module('campaign',s.campaign);
 if(s.visualDesign){
   const {effects,motionDesign,...header}=s.visualDesign;
   module('visualDesign',header);
   for(const v of effects)module('effect',v,v.shotId,'shotId');
   if(motionDesign){
     module('motionArt',motionDesign.art);
     for(const v of [...motionDesign.events].reverse())module('motionEvent',v,v.shotId,'shotId');
     for(const k of ['typographyPlan','referenceTransfer'])if(motionDesign[k])module(k,motionDesign[k]);
   }
 }
 for(const v of [...s.shots].reverse())module('shot',v,v.id,'id');
 return packets;
}

function productionSource(){
 const source=decisionSource();
 const {request}=source.creative;
 request.durationSeconds=15;
 request.goal=request.goal.replace('10S','15S');
 for(const shot of source.storyboard.shots){shot.startMs*=1.5;shot.endMs*=1.5;}
 for(const event of source.storyboard.visualDesign.motionDesign.events)if(event.turnMs)event.turnMs*=1.5;
 return source;
}

function decisionSource(){
 const source=applyCreativeLabFixture(applyMotionFixture(cgiStory()));
 const s=source.storyboard,[a,b,c]=s.visualDesign.creativeSelection.candidates;
 s.campaign.concept=a.concept='平面弧线沿苹果棱线收拢，露出高桩轮廓';
 Object.assign(a,{anchor:'棱线',payoff:'露出自然高桩棱线',swapLoss:'圆滑果面无法接续平面棱线'});
 Object.assign(b,{anchor:'高桩',payoff:'高桩比例拉伸投影',swapLoss:'扁平果实缺少高桩投影，不能跨越台阶'});
 Object.assign(c,{anchor:'深红色',payoff:'深红色整果聚成色阶',swapLoss:'浅色外皮破坏深红色阶'});
 return source;
}

test('新短字段路径：简报复用、完整商业分镜和冻结提示词无损、准备摘要仍有效',async t=>{
 const root=await mkdtemp(join(tmpdir(),'cgi-micro-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const source=decisionSource(),store=createStore(root);
 const drafts=createDirectorDrafts();
 const tools=new Map(makeTools({}, {},{drafts,store,configSource:cfg,clientFactory:()=>{throw Error('不得付费');}}).map(x=>[x.name,x]));
 const use=(name,args,e=exec)=>tools.get(name).execute(args,e);
 assert.throws(()=>use('cgi_director_draft_open',{title:source.title}),/先调用 cgi_director_brief/);
 await use('cgi_director_brief',{...source.creative.request,ratio:undefined});
 assert.throws(()=>use('cgi_director_draft_open',{title:source.title}),/规格阻塞/);
 const brief=await use('cgi_director_brief',source.creative.request);
 const {draftId}=use('cgi_director_draft_open',{title:source.title});
 assert.deepEqual(drafts.read(draftId,sessionOwner(exec)).creative.request,brief.request);
 const packets=microStage(a=>use('cgi_director_draft_patch',a),draftId,source);
 assert.ok(packets.length>15);
 assert.ok(packets.every(p=>p.length<1465));
 const motion=(entryId,fields)=>use('cgi_director_draft_patch',{draftId,section:'motionEvent',entryId,fields});
 motion('s1',[{path:'handoff.via',text:'cause'}]);
 motion('s2',[{path:'handoff',empty:true}]);
 for(let attempt=1;attempt<=3;attempt++){
   const result=await use('cgi_director_compile_draft',{draftId});
   assert.equal(result.canPrepare,false);
   assert.equal(result.recovery.stopRetry,attempt===3);
   assert.deepEqual(result.quality.issues.map(i=>i.entryId),['s1','s2']);
   if(attempt===3)motion('s1',result.quality.issues[0].fields);
 }
 motion('s2',Object.entries(source.storyboard.visualDesign.motionDesign.events[1].handoff).map(([key,text])=>({path:'handoff.'+key,text})));
 const originalAction=source.storyboard.shots[0].action;
 const firstAction={path:'action',text:originalAction.slice(0,8),chunk:0,more:true};
 use('cgi_director_draft_patch',{draftId,section:'shot',entryId:'s1',fields:[firstAction]});
 assert.throws(()=>use('cgi_director_compile_draft',{draftId}),/未完成文本片段/);
 await assert.rejects(use('cgi_video_prepare_draft',{draftId,previewDigest:'0'.repeat(64)}),/未完成文本片段/);
 use('cgi_director_draft_patch',{draftId,section:'shot',entryId:'s1',fields:[{path:'action',text:originalAction.slice(8),chunk:1}]});
 const candidate=source.storyboard.visualDesign.creativeSelection.candidates[0];
 const setConcept=text=>use('cgi_director_draft_patch',{draftId,section:'visualDesign',fields:[{path:'candidates.0.concept',text}]});
 setConcept('高级感');
 const blocked=await use('cgi_director_compile_draft',{draftId});
 assert.equal(blocked.canPrepare,false);
 assert.equal(blocked.status,'needs_revision');
 assert.ok(!blocked.segments&&!blocked.previewDigest);
 assert.ok(blocked.quality.issues.some(i=>i.recommendation.includes('creativeSelection.candidates.0.concept')));
 assert.equal((await store.list(sessionOwner(exec))).length,0);
 setConcept(candidate.concept);
 const direct=await use('cgi_director_compile',{...source,includePrompts:true});
 const preview=await use('cgi_director_compile_draft',{draftId,includePrompts:true});
 assert.equal(preview.quality.readyForReview,true);
 assert.match(preview.segments[0].prompt,/视觉主线.*棱线/);
 assert.ok(preview.segments[0].prompt.includes(candidate.payoff));
 assert.ok(!preview.segments[0].prompt.includes(candidate.swapLoss));
 assert.ok(!preview.segments[0].prompt.includes('高桩比例拉伸投影'));
 assert.equal(preview.previewDigest,direct.previewDigest);
 assert.deepEqual(preview.segments,direct.segments);
 const saved=await use('cgi_video_prepare_draft',{draftId,previewDigest:preview.previewDigest});
 assert.equal(saved.status,'draft');assert.equal(saved.ratio,'16:9');assert.equal(saved.resolution,'480p');
 use('cgi_director_draft_patch',{draftId,section:'shot',entryId:'s1',fields:[{path:'camera.path',text:'沿镜头中轴缓慢移动，逐步显露真实外形'}]});
 await assert.rejects(use('cgi_video_prepare_draft',{draftId,previewDigest:preview.previewDigest}),/已变化/);
 assert.throws(()=>use('cgi_director_draft_patch',{draftId,section:'shot',entryId:'s1',fields:[{path:'action',text:'其他会话'}]},context('other')),/当前会话找不到/);
 const fresh={...source.creative.request,briefMode:'new'};
 assert.equal((await use('cgi_director_brief',fresh,context('other'))).previousDirection,undefined);
 const next=await use('cgi_director_brief',fresh);
 assert.equal(next.previousDirection.route,source.storyboard.visualDesign.creativeSelection.selectedRoute);
 assert.deepEqual(Object.keys(next.previousDirection),['route','technique']);
});

test('复现超出1465字符的完整镜头：中文、引号、换行、过万字源均无损短字段传输',()=>{
 const d=createDirectorDrafts(),owner='micro-long',source=applyMotionFixture(cgiStory());
 const base=source.storyboard.shots[0];
 source.storyboard.shots=Array.from({length:16},(_,i)=>({...structuredClone(base),id:'transport-'+i,startMs:i*1000,endMs:(i+1)*1000,dialogue:[{speakerId:'test',line:'第'+i+'镜：'+('车厘子带梗完整入画；朱漆弧盘与自然倒影，“保持轮廓”。\n'.repeat(30))+'🍒'}]}));
 source.storyboard.visualDesign.motionDesign.events=source.storyboard.shots.map(shot=>({...structuredClone(source.storyboard.visualDesign.motionDesign.events[0]),shotId:shot.id,midState:shot.action}));
 source.storyboard.visualDesign.motionDesign.typographyPlan=[{shotId:'transport-0',copy:'原创商品排版',hierarchy:'product',placement:'留白',motion:'淡入'}];
 source.storyboard.visualDesign.motionDesign.referenceTransfer={profileId:'test',adaptations:[{techniqueId:'t0',shotIds:['transport-0'],originalDesign:'独立原创运动'}]};
 source.storyboard.references=[{id:'ref1',kind:'image',role:'reference_image',attachmentId:'synthetic-ref',source:'user_provided',scope:'product_exterior'}];
 source.storyboard.groups=[{id:'group-a',shotIds:source.storyboard.shots.map(s=>s.id),referenceIds:[],reason:'长度压力测试'}];
 const old=JSON.stringify({action:'write',draftId:'local',part:{shot:source.storyboard.shots[0]}});
 assert.ok(old.length>1465);assert.throws(()=>JSON.parse(old.slice(0,1465)),SyntaxError);
 assert.ok(JSON.stringify(source).length>17814);
 const {draftId}=d.open({title:source.title},source.creative.request,owner);
 const packets=microStage(a=>d.patch(a,owner),draftId,source);
 const stored=d.read(draftId,owner);
 assert.deepEqual(stored,source);
 assert.ok(packets.length>40);
 assert.ok(Math.max(...packets.map(p=>p.length))<=900);
 assert.ok(Math.max(...packets.map(p=>Buffer.byteLength(p,'utf8')))<=1800);
});

test('短字段写入原子性、过长拦截、幂等续段、未完禁止读取、路径白名单及隔离',()=>{
 let now=0;const d=createDirectorDrafts({now:()=>now}),owner='micro',source=cgiStory();
 const {draftId}=d.open({title:source.title},source.creative.request,owner);
 const write=(fields,section='shot',entryId='s01')=>d.patch({draftId,section,...(entryId?{entryId}:{}),fields},owner);
 const status=()=>d.execute({action:'status',draftId},owner);
 const head={path:'action',text:'车厘子完整入画',chunk:0,more:true};
 write([head]);write([head]);
 assert.deepEqual(status().unfinished,[{section:'shot',entryId:'s01',path:'action',nextChunk:1}]);
 assert.throws(()=>d.read(draftId,owner),/未完成文本片段/);
 assert.throws(()=>write([{...head,text:'错误的重试'}]),/重试内容不一致/);
 assert.throws(()=>write([{path:'action',text:'误跳过',chunk:2}]),/分段顺序/);
 const tail={path:'action',text:'轻弹后开始滚动',chunk:1};
 // Bad second field rolls back the valid first field.
 assert.throws(()=>write([tail,{path:'camera.invalid',text:'错误'}]),/不属于导演规范/);
 assert.equal(status().unfinishedCount,1);
 write([tail]);write([tail]);write([head]); // duplicate already-completed chunks are no-ops
 assert.equal(status().unfinishedCount,0);
 assert.equal(d.read(draftId,owner).storyboard.shots[0].action,head.text+tail.text);
 write([{path:'camera.path',text:'横移跟拍'},{path:'startMs',number:0}]);
 for(const op of [{path:'__proto__.oops',text:'bad'},{path:'camera.constructor',text:'bad'},{path:'id',text:'新版ID'},{path:'camera.size',text:'unknown'},{path:'dialogue.3.line',text:'bad'},{path:'startMs',text:'0'},{path:'action',text:'x'.repeat(501)}])
   assert.throws(()=>write([op]));
 assert.throws(()=>write(Array.from({length:30},()=>({path:'action',text:'字'.repeat(240)}))),/参数超限/);
 assert.equal({}.oops,undefined);
 const shot=d.read(draftId,owner).storyboard.shots[0];
 assert.equal(shot.startMs,0);assert.equal(shot.camera.path,'横移跟拍');
 assert.equal(shot.action,head.text+tail.text);
 write([{path:'action',text:'重写'}]);write([head]);write([tail]);assert.equal(d.read(draftId,owner).storyboard.shots[0].action,head.text+tail.text);
 assert.throws(()=>d.patch({draftId,section:'shot',entryId:'s01',fields:[{path:'action',text:'跨会话'}]},'other'),/当前会话找不到/);
 now=60*60*1000;assert.throws(()=>status(),/过期/);
});

test('蜜瓜草稿兼容同值 ID 和转折路径误写，冲突 ID 整包回滚',()=>{
 const d=createDirectorDrafts(),owner='melon';
 const {draftId}=d.open({title:'蜜瓜'},cgiStory().creative.request,owner);
 const subject=fields=>d.patch({draftId,section:'subject',entryId:'melon',fields},owner);
 subject([{path:'id',text:'melon'},{path:'name',text:'民勤蜜瓜'}]);
 assert.throws(()=>subject([{path:'name',text:'错误'},{path:'id',text:'other'}]),/ID 固定/);
 const shift=field=>d.patch({draftId,section:'campaign',fields:[field]},owner);
 shift({path:'shift.visibleChange',text:'静止',chunk:0,more:true});
 shift({path:'shift.visualChange',text:'到回弹',chunk:1});
 const s=d.read(draftId,owner).storyboard;
 assert.deepEqual(s.visualBible.subjects,[{id:'melon',name:'民勤蜜瓜'}]);
 assert.deepEqual(s.campaign.shift,{visualChange:'静止到回弹'});
});

test('留停清除旧转折时间，候选路径补全，允许合并短字段',()=>{
 const d=createDirectorDrafts(),owner='hold';
 const {draftId}=d.open({title:'留停'},cgiStory().creative.request,owner);
 const patch=fields=>d.patch({draftId,section:'motionEvent',entryId:'s04',fields},owner);
 const event=()=>d.read(draftId,owner).storyboard.visualDesign.motionDesign.events[0];
 const fields=[{path:'turnMs',number:12000},...Object.entries({kind:'pose',tempo:'steady',carrier:'product',element:'蜜瓜',trajectory:'向右',midState:'落下'}).map(([path,text])=>({path,text}))];
 patch(fields);
 assert.equal(event().turnMs,12000);
 patch([{path:'kind',text:'hold'},{path:'tempo',text:'hold'}]);
 assert.ok(!Object.hasOwn(event(),'turnMs'));
 patch(fields);
 patch([{path:'turnMs',empty:true}]);
 assert.ok(!Object.hasOwn(event(),'turnMs'));
 assert.throws(()=>patch([{path:'kind',empty:true}]));
 const result=d.patch({draftId,section:'visualDesign',fields:[{path:'candidates.0.concept',text:'蜜瓜轻落绸面'}]},owner);
 assert.deepEqual(result.written,['creativeSelection.candidates.0.concept']);
});

test('性能批量草稿：缩减调用次数、无损重复字段派生、摘要与真实执行提示词完全一致',async t=>{
 const source=decisionSource();
 const root=await mkdtemp(join(tmpdir(),'cgi-perf-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const drafts=createDirectorDrafts(),tools=new Map(makeTools({}, {},{drafts,store:createStore(root),configSource:cfg,clientFactory:()=>{throw Error('不得付费');}}).map(x=>[x.name,x]));
 const use=(name,args,e=exec)=>tools.get(name).execute(args,e);
 await use('cgi_director_brief',source.creative.request);
 const {draftId}=use('cgi_director_draft_open',{title:source.title,compact:true});
 const reduced=structuredClone(source),s=reduced.storyboard,v=s.visualDesign;
 delete v.productIdea.feature;delete s.campaign.concept;delete v.productionDesign.peak.start;delete v.productionDesign.peak.end;delete v.motionDesign.events.find(e=>e.shotId===v.climaxShotId).midState;
 // Compare against real micro packets; aggregate within both runtime caps.
 const single=microStage(()=>{},draftId,source).length;
 const packets=microStage(()=>{},draftId,reduced).map(x=>{const {draftId,...p}=JSON.parse(x);return p;});
 let batch=[],batches=0;
 const fits=items=>items.length<=4&&JSON.stringify({draftId,packets:items}).length<=2400&&Buffer.byteLength(JSON.stringify({draftId,packets:items}))<=4800;
 const flush=()=>{if(batch.length){use('cgi_director_draft_batch',{draftId,packets:batch});batches++;batch=[];}};
 for(const p of packets){if(!fits([...batch,p]))flush();batch.push(p);}flush();
 assert.ok(batches<single*.65,JSON.stringify({single,batches}));
 const direct=await use('cgi_director_compile',{...source,includePrompts:true});
 const full=await use('cgi_director_compile_draft',{draftId,includePrompts:true});
 assert.equal(full.quality.readyForReview,true,JSON.stringify(full.quality.issues));
 assert.equal(full.previewDigest,direct.previewDigest);
 assert.deepEqual(full.segments,direct.segments);
 const compact=await use('cgi_director_compile_draft',{draftId});
 const detail=await use('cgi_director_compile_draft',{draftId,includeDetails:true});
 assert.equal(compact.previewDigest,detail.previewDigest);assert.equal(compact.detailsAvailable,true);
 assert.ok(JSON.stringify(compact).length<JSON.stringify(detail).length);
 const saved=await use('cgi_video_prepare_draft',{draftId,previewDigest:compact.previewDigest});
 // 宿主拒收返回值后，模型可能重试保存，再省略 ID 查询项目。
 const retry=await use('cgi_video_prepare_draft',{draftId,previewDigest:compact.previewDigest});
 assert.equal(retry.projectId,saved.projectId);
 const missing=await use('cgi_video_projects',{action:'read'});
 assert.equal(missing.status,'project_id_required');
 assert.deepEqual(missing.projects.map(p=>p.projectId),[saved.projectId]);
 const production=makeTools({}, {},{productionTools:true,store:createStore(root),configSource:cfg});
 const recovered=await production.find(t=>t.name==="cgi_video_projects").execute({action:"read",projectId:missing.projects[0].projectId},exec);
 assert.equal(recovered.detailsAvailable,true);
 for(const result of [compact,saved,retry,missing,recovered]){
   assert.deepEqual(result,JSON.parse(JSON.stringify(result)));
 }
 assert.equal(saved.status,'draft');assert.ok(saved.detailsAvailable);assert.equal(saved.ratio,'16:9');
 console.log('PERF_FIXTURE',JSON.stringify({single,batches,compactChars:JSON.stringify(compact).length,detailChars:JSON.stringify(detail).length}));
 // Explicit conflicts must not be repaired or hidden by derivation.
 use('cgi_director_draft_patch',{draftId,section:'visualDesign',fields:[{path:'productionDesign.peak.start',text:'一个与入镜状态不一致的明确状态'}]});
 assert.equal((await use('cgi_director_compile_draft',{draftId})).quality.readyForReview,false);
});
test('原子批量失败不部分写入；禁止跨会话、微包或整体超限；文本续写保持幂等',()=>{
 const d=createDirectorDrafts(),owner='a',{draftId}=d.open({title:'批量测试',compact:true},{subject:'测试'},owner);
 const packet={section:'treatment',fields:[{path:'hook',text:'第一段',chunk:0,more:true}]};
 assert.throws(()=>d.batch({draftId,packets:[packet,{section:'treatment',fields:[{path:'bad',text:'x'}]}]},owner),/规范/);
 assert.equal(d.execute({action:'status',draftId},owner).unfinishedCount,0);
 assert.throws(()=>d.batch({draftId,packets:[packet]},'b'),/当前会话/);
 assert.throws(()=>d.batch({draftId,packets:Array(9).fill(packet)},owner),/超限/);
 d.batch({draftId,packets:[packet]},owner);d.batch({draftId,packets:[packet]},owner);
 d.batch({draftId,packets:[{section:'treatment',fields:[{path:'hook',text:'第二段',chunk:1}]}]},owner);
 assert.equal(d.read(draftId,owner).creative.treatment.hook,'第一段第二段');
});

test('草稿风格字段可发现，整对象误写和未知路径都指向有效字段',()=>{
 const d=createDirectorDrafts(),owner='cherry';
 const {draftId,fieldHints}=d.open({title:'樱桃',compact:true},{subject:'樱桃'},owner);
 const paths=['mood','palette','lighting','texture'];
 assert.deepEqual(fieldHints.style.text,paths);
 const write=fields=>d.patch({draftId,section:'style',fields},owner);
 for(const op of [{path:'',texts:['红']},{path:'',text:'红'},{path:'name',text:'红'},{path:'lens',text:'微距'}]){
   assert.throws(()=>write([op]),/style.*mood、palette、lighting、texture/);
 }
 assert.throws(()=>write([{path:'palette',texts:['红']}]),/style.palette.*用 text，/);
 assert.deepEqual(write(paths.map((path,i)=>({path,text:['轻快','红','侧光','光滑'][i]}))).written,paths);
});

test('创意依据写错时给出规范路径、枚举和批次位置，修正前不部分写入',()=>{
 const d=createDirectorDrafts(),owner='cherry';
 const {draftId}=d.open({title:'樱桃',compact:true},{subject:'樱桃'},owner);
 const status=()=>d.execute({action:'status',draftId},owner);
 const feature=status().fieldHints['visualDesign.creativeSelection.candidates.0.feature'];
 assert.deepEqual(feature.basis,['known_feature','illustrative']);
 const packets=[{section:'style',fields:[{path:'mood',text:'鲜活'}]},
   {section:'visualDesign',fields:[{path:'candidates.0.feature.basis',text:'general'}]}];
 const batch=()=>d.batch({draftId,packets},owner);
 assert.throws(batch,/packets\[1\] visualDesign\.creativeSelection\.candidates\.0\.feature\.basis.*known_feature、illustrative.*整批未写入/);
 assert.equal(status().sections.style,false);
 assert.equal(status().sections.visualDesign,false);
 packets[1].fields[0].text='illustrative';
 assert.equal(batch().status,'written');
 assert.equal(status().sections.style,true);
});

test('紧凑草稿打开即含缺项，26 字段可一批写入，重开返回最新进度',()=>{
 const d=createDirectorDrafts(),owner='a';
 const open=()=>d.open({title:'樱桃',compact:true},{subject:'樱桃'},owner,'creation');
 const {draftId,preflight}=open();
 assert.ok(preflight.missing.includes('treatment.hook'));
 const packets=[12,6,3,5].map((count,i)=>({section:'treatment',fields:Array.from({length:count},(_,j)=>({path:'hook',text:i+'-'+j,chunk:[0,12,18,21][i]+j,more:i!==3||j!==4}))}));
 const result=d.batch({draftId,packets},owner);
 assert.deepEqual(result.written.map(p=>p.written.length),[12,6,3,5]);
 assert.equal(d.read(draftId,owner).creative.treatment.hook,packets.flatMap(p=>p.fields.map(f=>f.text)).join(''));
 const resumed=open();
 assert.equal(resumed.resumed,true);
 assert.deepEqual(resumed.preflight,d.execute({action:'status',draftId},owner).preflight);
 assert.ok(!resumed.preflight.missing.includes('treatment.hook'));
});

test('长包按字段规范和 UTF-8 总字节校验，批量错误回滚，独立 patch 同样无损',()=>{
 for(const [value,count] of [['字'.repeat(220),3],['a'.repeat(220),4]]){
   const d=createDirectorDrafts(),owner='a',{draftId}=d.open({title:'批量',compact:true},{subject:'测试'},owner);
   const fields=['mood','palette','lighting','texture'].slice(0,count).map(path=>({path,text:value}));
   const packet={section:'style',fields};
   const other=d.open({title:'独立修订'},{subject:'测试'},owner);
   assert.deepEqual(d.patch({...packet,draftId:other.draftId},owner).written,fields.map(f=>f.path));
   assert.equal(d.read(other.draftId,owner).storyboard.visualBible.style.texture??d.read(other.draftId,owner).storyboard.visualBible.style.lighting,value);
   const batch=()=>d.batch({draftId,packets:[{section:'treatment',fields:[{path:'hook',text:'开场'}]},packet]},owner);
   fields.push({path:'bad',text:'不合法'});
   assert.throws(batch,/packets\[1\].*整批未写入/);
   const before=d.read(draftId,owner);
   assert.equal(before.storyboard.visualBible.style,undefined);
   assert.equal(before.creative.treatment.hook,undefined);
   fields.pop();
   assert.deepEqual(batch().written[1].written,fields.map(f=>f.path));
   assert.deepEqual(d.read(draftId,owner).storyboard.visualBible.style,Object.fromEntries(fields.map(f=>[f.path,f.text])));
 }
});

test('批量草稿按字节分组，跨组失败回滚，超过总容量拒绝',()=>{
 const d=createDirectorDrafts(),owner='a',{draftId}=d.open({title:'樱桃',compact:true},{subject:'樱桃'},owner);
 const packets=[12,8,5,6].map((count,i)=>({section:'treatment',fields:Array.from({length:count},(_,j)=>({
   path:['hook','development','ending','visualStyle'][i],text:'果'.repeat(24)+'a'.repeat(14),chunk:j,more:j<count-1
 }))}));
 const args={draftId,packets};
 assert.ok(JSON.stringify(args).length>2400);
 assert.ok(Buffer.byteLength(JSON.stringify(args))<4800);
 assert.deepEqual(d.batch(args,owner).written.map(p=>p.written.length),[12,8,5,6]);
 const before=d.read(draftId,owner);
 assert.equal(before.creative.treatment.hook,packets[0].fields.map(f=>f.text).join(''));
 for(const p of packets)for(const field of p.fields)field.text='果'.repeat(70);
 assert.throws(()=>d.batch(args,owner),/重试内容不一致/);
 const fields=Array.from({length:8},(_,i)=>({path:'action',text:'果'.repeat(250)+i}));
 const input={draftId,packets:[{section:'shot',shotNo:1,fields}]};
 assert(Buffer.byteLength(JSON.stringify(input))>4800);
 const invalid=structuredClone(input);
 invalid.packets[0].fields[7].path='bad';
 assert.throws(()=>d.batch(invalid,owner),e=>e.result.issues[0].field===7);
 assert.deepEqual(d.read(draftId,owner),before);
 assert.equal(d.batch(input,owner).committed,true);
 assert.equal(d.read(draftId,owner).storyboard.shots[0].action,fields.at(-1).text);
 const saved=d.read(draftId,owner);
 const huge={draftId,packets:Array(4).fill(input.packets[0])};
 assert.throws(()=>d.batch(huge,owner),/19200/);
 assert.deepEqual(d.read(draftId,owner),saved);
});

test('生产工具离线回归：拒绝错误写入后重试、编译、按摘要保存并读取',async t=>{
 const source=productionSource();
 const root=await mkdtemp(join(tmpdir(),'cgi-81-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const local=context('production-choice');
 let turn=1,answer='blank',onAnswer;
 local.agent.session.readEvents=()=>[{type:'turn/start',seq:turn}];
 const prompts=[];
 const ctx={get:name=>name==='userQuestions'?{ask:async({questions:[q]})=>{
   prompts.push(q);
   onAnswer?.();
   if(answer==='timeout')return {timedOut:true};
   return {answers:[{id:q.id,selected:answer==='blank'?[]:[q.options[0].label]}]};
 }}:undefined};
 const tools=new Map(makeTools(ctx, {},{productionTools:true,store:createStore(root),configSource:cfg,
   clientFactory:()=>{throw Error('不得付费');}}).map(x=>[x.name,x]));
 const use=(name,args)=>tools.get('cgi_'+name).execute(JSON.parse(JSON.stringify(args)),local);
 await use('director_brief',source.creative.request);
 const {draftId}=use('director_draft_open',{title:source.title,compact:true});
 const bad=use('director_draft_patch',{draftId,section:'shot',entryId:'invalid',fields:[{path:'camera.size',text:'bad'}]});
 assert.equal(bad.committed,false);
 microStage(args=>assert.equal(use('director_draft_patch',args).status,'written'),draftId,source);
 const preview=await use('director_compile_draft',{draftId,includeDetails:true});
 assert.equal(preview.quality.readyForReview,true);
 const prepare=()=>use('video_prepare_draft',{draftId,previewDigest:preview.previewDigest});
 const blank=await prepare();
 assert.equal(blank.pendingConfirmation,'plan');
 assert.equal(blank.projectId,undefined);
 assert.equal(prompts[0].id,'cgi_plan_mode');
 answer='yes';
 assert.equal((await prepare()).stopRetry,true);
 assert.equal((await use('video_prepare_draft',{draftId,previewDigest:preview.previewDigest,saveOnly:true})).stopRetry,true);
 assert.equal(prompts.length,1);
 turn++;
 const update=value=>use('director_draft_patch',{draftId,section:'treatment',path:'hook',text:value});
 onAnswer=()=>update('修改后的不同开场画面');
 await assert.rejects(prepare(),/草稿已变化/);
 onAnswer=null;
 update(source.creative.treatment.hook);
 prompts.pop();
 const saved=await prepare();
 assert.equal(saved.status,'draft');
 assert.equal(saved.productionMode,'quick');
 assert.equal(saved.reviewDigest,null);
 assert.equal((await prepare()).projectId,saved.projectId);
 assert.equal(prompts.length,2);
 const review=()=>use('video_review',{projectId:saved.projectId});
 answer='timeout';
 assert.equal((await review()).pendingConfirmation,'review');
 answer='yes';
 assert.equal((await review()).stopRetry,true);
 assert.equal(prompts.length,3);
 turn++;
 assert.equal((await review()).status,'reviewed');
 assert.equal(prompts.length,4);
 assert.ok(await use('video_projects',{action:'read',projectId:saved.projectId}));
});

test('首镜多写入镜衔接可定点删除，后续缺项单独定位，保留其他镜头',()=>{
 const source=applyMotionFixture(cgiStory()),d=createDirectorDrafts(),owner='handoff';
 const {draftId}=d.open({title:'樱桃',compact:true},source.creative.request,owner);
 microStage(a=>d.patch(a,owner),draftId,source);
 const read=()=>d.read(draftId,owner).storyboard;
 const original=read();
 const patch=(entryId,fields)=>d.patch({draftId,section:'motionEvent',entryId,fields},owner);
 assert.throws(()=>d.patch({draftId,section:'effect',entryId:'s2',fields:[{path:'handoff.via',text:'cause'}]},owner),/属于 motionEvent/);
 const clear=[{path:'handoff',empty:true}];
 const first=patch('s1',[{path:'handoff.via',text:'cause'},{path:'handoff.connection',text:'水珠从第一镜落向第二镜'}]);
 assert.match(first.handoffWarnings[0],/s1 是首镜.*empty/);
 const validate=()=>normalizeMotionDesign(read().visualDesign.motionDesign,read().shots);
 assert.throws(validate,/s1 是首镜.*empty/);
 patch('s1',[{path:'handoff.connection',text:'未完成',chunk:0,more:true}]);
 const result=d.batch({draftId,packets:[{section:'motionEvent',entryId:'s1',fields:clear}]},owner);
 assert.equal(result.unfinishedCount,0);
 assert.equal(result.handoffWarnings,undefined);
 patch('s1',clear);
 assert.deepEqual(read(),original);
 validate();
 assert.match(patch('s2',clear).handoffWarnings[0],/s2 缺少.*上一镜/);
 assert.throws(validate,/s2 缺少.*上一镜/);
});

test('10.0 新生产草稿提示逐案补项，修改胜案后可在编译前定位滚盘套路',()=>{
 const d=createDirectorDrafts(),owner='decision',source=decisionSource();
 delete source.storyboard.visualDesign.creativeSelection.candidates[1].swapLoss;
 const {draftId}=d.open({title:source.title,compact:true},source.creative.request,owner);
 microStage(a=>d.patch(a,owner),draftId,source);
 const read=()=>d.read(draftId,owner,{production:true});
 assert.throws(read,/candidates\.1\.swapLoss/);
 const patch=(path,text)=>d.patch({draftId,section:'visualDesign',fields:[{path,text}]},owner);
 patch('candidates.1.swapLoss','扁平苹果没有高桩投影');
 assert.doesNotThrow(read);
 const result=patch('candidates.0.payoff','水珠沿棱线滑落，滚进盘子');
 assert.ok(result.creativeWarnings.some(x=>x.code==='CGI10_DECISION'&&x.message.includes('辅助')));
});

test('生产参数全链路无数组，扁平分镜从简报写入到冻结正文与原始方案一致',async()=>{
 const source=productionSource(),drafts=createDirectorDrafts();
 const tools=new Map(makeTools({}, {},{productionTools:true,drafts,configSource:cfg}).map(t=>[t.name,t]));
 for(const [name,t] of tools)assert.doesNotMatch(JSON.stringify(t.parameters),/"type":"array"/,name);
 function scalarOnly(v){
   if(v===null||typeof v!=='object')return;
   assert(!Array.isArray(v));
   Object.values(v).forEach(scalarOnly);
 }
 function send(name,args){
   scalarOnly(args);
   return tools.get('cgi_director_'+name).execute(JSON.parse(JSON.stringify(args)),exec);
 }
 function indexed(v){
   if(!v||typeof v!=='object')return v;
   return Object.fromEntries(Object.entries(v).map(([k,item])=>[k,indexed(item)]));
 }
 await send('brief',indexed(source.creative.request));
 const {draftId}=send('draft_open',{title:source.title});
 const hint=send('draft_fields',{section:'shot',refresh:true,recoveryReason:'field_error'});
 scalarOnly(hint.example);
 microStage(({fields,...base})=>{
   let values={};
   const flush=()=>{
     if(!Object.keys(values).length)return;
     const args={...base};
     Object.entries(values).forEach(([path,value],i)=>{
       args['path'+(i+1)]=path;args['value'+(i+1)]=value;
     });
     assert.ok(Object.values(args).every(v=>typeof v!=='object'));
     const r=send('draft_batch',args);
     assert.equal(r.committed,true,JSON.stringify(r.issues));
     values={};
   };
   const put=(key,value)=>{
     if(Object.keys(values).length>=8)flush();
     values[key]=value;
   };
   for(const op of fields){
     if('chunk' in op||op.empty){flush();assert.equal(send('draft_patch',{...base,...op}).committed,true);}
     else if(op.texts)op.texts.forEach((v,i)=>put(op.path+'.'+i,v));
     else put(op.path,op.text??op.number??op.flag);
   }
   flush();
 },draftId,source);
 const result=await send('compile_draft',{draftId,includeDetails:true,includePrompts:true});
 assert.equal(result.quality.readyForReview,true,JSON.stringify(result.quality.issues));
 const direct=await makeTools({}, {},{configSource:cfg}).find(t=>t.name==='cgi_director_compile').execute({...source,includePrompts:true},exec);
 assert.equal(result.previewDigest,direct.previewDigest);
 assert.deepEqual(result.segments,direct.segments);
});

test('快速一案可真实编译并提供自愿开启的跨会话提示，专业三案及换品检查仍有效',async()=>{
 const source=decisionSource(),selection=source.storyboard.visualDesign.creativeSelection;
 selection.candidates.length=1;
 delete selection.selectedRoute;
 const drafts=createDirectorDrafts(),config={shareCreativeHistory:true};
 const tools=new Map(makeTools({},config,{drafts,configSource:cfg}).map(t=>[t.name,t]));
 const use=(name,args,e=exec)=>tools.get('cgi_director_'+name).execute(args,e);
 const req=source.creative.request;
 const brief=await use('brief',req);
 assert.equal(brief.cgiCreativeRoutes.depth,'quick');
 const {draftId}=use('draft_open',{title:source.title,compact:true});
 microStage(a=>use('draft_patch',a),draftId,source);
 const result=await use('compile_draft',{draftId});
 assert.equal(result.quality?.readyForReview,true,JSON.stringify(result.issues??result.quality));
 const other=context('fresh');
 const next=await use('brief',{...req,briefMode:'new'},other);
 assert.deepEqual(next.creativeVariation.recent,[{route:selection.candidates[0].route,technique:selection.candidates[0].technique,motifs:[]}]);
 assert.equal(next.previousDirection,undefined);
 assert.equal((await use('brief',{...req,briefMode:'continue'},other)).creativeVariation,undefined);
 config.shareCreativeHistory=false;
 assert.equal((await use('brief',{...req,briefMode:'new'},other)).creativeVariation,undefined);
 config.shareCreativeHistory=true;
 const pro=await use('brief',{...req,goal:'专业模式制作商品 CGI 广告',briefMode:'new'},other);
 assert.equal(pro.creativeVariation,undefined);
 assert.equal(pro.cgiCreativeRoutes.candidateCount,3);
 const proId=use('draft_open',{title:source.title,compact:true},other).draftId;
 selection.selectedRoute=selection.candidates[0].route;
 microStage(a=>{
   const result=use('draft_patch',a,other);
   if(a.section==='shot'){
     assert.equal(result.committed,false);
     assert.match(result.conceptPreflight.path,/candidates\.1/);
   }
 },proId,source);
 assert.equal(drafts.read(proId,sessionOwner(other)).storyboard.shots.length,0);
 delete selection.candidates[0].swapLoss;
 const id=drafts.open({title:'缺失换品理由',compact:true},req,'missing').draftId;
 microStage(a=>drafts.patch(a,'missing'),id,source);
 assert.throws(()=>drafts.read(id,'missing',{production:true}),/swapLoss/);
});

test('普通任务尊重用户拒绝多方案，严格还原和参考风格仍需专业流程',async()=>{
 const {creativeDepth}=await import('../src/businesses/director/cgi-creative-lab.js');
 assert.equal(creativeDepth({goal:'无需三案，快速制作'}),'quick');
 assert.equal(creativeDepth({goal:'提供三种创意'}),'professional');
 assert.equal(creativeDepth({productFidelity:'reference_required'}),'professional');
 assert.equal(creativeDepth({referenceStyleRequired:true}),'professional');
});
