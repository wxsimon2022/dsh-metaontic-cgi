import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {makeTools} from '../src/platform/dsh.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {cgiStory,applyMotionFixture} from './fixtures/cgi-story.mjs';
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
