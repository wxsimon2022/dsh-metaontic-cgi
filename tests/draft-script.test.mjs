import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {draftWriteOutput} from '../src/platform/dsh.js';
import {progressDefinition} from '../src/ui/draft-progress.js';
import {scriptPreview,scriptRows} from '../src/shared/draft-progress.js';

function setup(){
  const drafts=createDirectorDrafts(),owner='script-owner';
  const {draftId}=drafts.open({title:'紫纹引光',compact:true},{subject:'人参果',durationSeconds:15},owner);
  const patch=(section,fields,shotNo)=>drafts.patch({draftId,section,fields,...(shotNo?{shotNo}:{})},owner);
  const status=()=>drafts.execute({action:'status',draftId},owner);
  return {patch,status,read:()=>drafts.read(draftId,owner),draftId};
}
const outline=[{path:'hook',text:'果皮微距，露珠滑过。'},{path:'development',text:'后拉露出整果。'},
  {path:'ending',text:'暖光下果实停稳。'},{path:'soundDesign',text:'露珠滑动声。'}];
test('第一批文字直接形成中文脚本卡，不等分镜编译，不重复传给模型',()=>{
  const {patch,status,draftId}=setup();
  const result=patch('treatment',outline);
  const meta=draftWriteOutput.presentationMeta({draftId},result);
  const event={type:'tool/result',seq:41,data:{turn:1,meta,message:{role:'tool',source:{kind:'tool'}}}};
  const state=progressDefinition.start(null,{event});
  const node=progressDefinition.buildViewNode({...progressDefinition.match(event),state});
  const rows=scriptRows(node.data.script);
  assert.deepEqual(rows.map(x=>x.label),['开场','展开','收尾','声音']);
  assert.deepEqual(rows.map(x=>x.text),outline.map(x=>x.text));
  assert.deepEqual(status().scriptPreview,node.data.script);
  assert.equal(patch('treatment',outline).scriptPreview,undefined);
  assert.doesNotMatch(draftWriteOutput.render({},result)[0].text,/露珠滑动声|scriptPreview/);
  assert.deepEqual(draftWriteOutput.presentationMeta({draftId},{...result,committed:false}),{});
});
test('未完成片段、时间缺口及敏感链接不展示，时间轴恢复后给出真实分镜',()=>{
  const {patch,status}=setup();
  const first={...outline[0],chunk:0,more:true};
  assert(!patch('treatment',[first,...outline.slice(1)]).scriptPreview);
  assert.equal(patch('treatment',[{path:'hook',chunk:1,text:'结束。'}]).scriptPreview.kind,'outline');
  assert(!patch('shot',[{path:'startMs',number:4200},{path:'endMs',number:15000},{path:'action',text:'果实落定。'}],2).scriptPreview);
  patch('shot',[{path:'startMs',number:0},{path:'endMs',number:4000},{path:'action',text:'沿纹路运动。'}],1);
  assert.equal(status().scriptPreview.kind,'outline');
  const m=patch('shot',[{path:'endMs',number:4200}],1).scriptPreview;
  assert.deepEqual(scriptRows(m).map(x=>x.label),['0–4.2 秒','4.2–15 秒','声音']);
  m.lines[1].text='https://example.test/private';
  assert.equal(scriptPreview(m),null);
});
test('连续镜头沿用上镜出口，显式冲突立即报告且保留作者原文',()=>{
  const {patch,read}=setup();
  patch('shot',[{path:'endMs',number:4200},{path:'exitState',text:'在盘心停稳'}],1);
  patch('shot',[{path:'transitionIn',text:'continuous'}],2);
  assert.equal(read().storyboard.shots[1].entryState,'在盘心停稳');
  const result=patch('shot',[{path:'entryState',text:'悬浮'}],2);
  assert.equal(result.shotLinkIssues[0].expected,'在盘心停稳');
  assert.equal(read().storyboard.shots[1].entryState,'悬浮');
});

test('镜头数相同，时间、动作或声音更新后同步卡片，幂等重写不刷新',()=>{
  const {patch}=setup();
  patch('treatment',outline);
  const shot=(id,startMs,endMs,action)=>patch('shot',[{path:'startMs',number:startMs},{path:'endMs',number:endMs},{path:'action',text:action}],id);
  shot(1,0,8600,'果实旋转');
  assert.equal(shot(2,8600,15000,'稳定落下').scriptPreview.kind,'timeline');
  assert.equal(shot(2,8600,15000,'稳定落下').scriptPreview,undefined);
  assert.equal(shot(2,8600,15000,'紫纹清晰').scriptPreview.lines[1].text,'紫纹清晰');
  assert.equal(shot(1,0,7800,'果实旋转').scriptPreview,undefined);
  assert.equal(shot(2,7800,15000,'紫纹清晰').scriptPreview.lines[1].startMs,7800);
  assert.equal(patch('treatment',[{path:'soundDesign',text:'陶盘轻响'}]).scriptPreview.sound,'陶盘轻响');
});
