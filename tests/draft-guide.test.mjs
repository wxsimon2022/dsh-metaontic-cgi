import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectorDrafts,directorDraftPatchSchema} from '../src/platform/director-drafts.js';
import {makeTools} from '../src/platform/dsh.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {MOTION_KINDS} from '../src/businesses/director/motion-design.js';

function setup(){
  const exec={agent:{session:{id:'field-test',header:{agentPreset:'metaontic-cgi-director'}}}};
  const drafts=createDirectorDrafts(),owner=sessionOwner(exec);
  const tools=new Map(makeTools({}, {},{productionTools:true,drafts}).map(t=>[t.name,t]));
  const run=(name,args)=>tools.get('cgi_director_draft_'+name).execute(args,exec);
  const open=()=>drafts.open({title:'樱桃',compact:true},{subject:'樱桃'},owner);
  return {run,open,read:id=>drafts.read(id,owner)};
}

test('字段查询覆盖所有可写模块，不需已有草稿，包含原会话试探的嵌套路径与枚举',()=>{
  const {run}=setup();
  const sections=directorDraftPatchSchema.properties.section.enum;
  const result=run('fields',{sections});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.deepEqual(Object.keys(result.sections),sections);
  const {subject,campaign,visualDesign,motionArt,effect,motionEvent,typographyPlan}=result.sections;
  assert.equal(subject.entryId,'id');
  assert.equal(subject.fields.id,undefined);
  assert.equal(subject.fields.lockedDetails,'text');
  assert.ok(subject.fields.kind.enum.includes('product'));
  assert.ok(subject.required.includes('appearance'));
  assert.equal(campaign.fields.shift.fields.visualChange,'text');
  const design=visualDesign.fields;
  assert.equal(design.creativeSelection.fields.artLock.fields.paletteRule,'text');
  const candidates=design.creativeSelection.fields.candidates;
  assert.equal(candidates.minItems,3);
  assert.deepEqual(candidates.items.fields.feature.fields.basis.enum,['known_feature','illustrative']);
  assert.equal(design.productionDesign.fields.art.fields.surface,'text');
  assert.ok(design.productionDesign.fields.peak.fields.target.enum.length);
  assert.equal(design.productIdea.fields.mechanism,'text');
  assert.equal(motionArt.fields.depth,'text');
  assert.equal(effect.entryId,'shotId');
  assert.equal(motionEvent.entryId,'shotId');
  assert.deepEqual(motionEvent.fields.kind.enum,MOTION_KINDS);
  assert.equal(typographyPlan.type,'indexed');
  motionEvent.fields.kind.enum.push('zzz');
  assert.deepEqual(run('fields',{sections:['motionEvent']}).sections.motionEvent.fields.kind.enum,MOTION_KINDS);
  for(const input of [{sections:[]},{sections:['__proto__']},{sections:['constructor']},{sections:['subject'],draftId:'private'}])
    assert.throws(()=>run('fields',input),/sections/);
});

test('每个模块的查询示例均可通过真实草稿写入校验',()=>{
  const {run,open}=setup();
  for(const section of directorDraftPatchSchema.properties.section.enum){
    const {example}=run('fields',{sections:[section]});
    assert.equal(example.section,section);
    assert.deepEqual(JSON.parse(JSON.stringify(example)),example);
    assert.equal(run('patch',{draftId:open().draftId,...example}).status,'written',section);
  }
});

test('按阶段提供下一组字段，重复写入不再发送；字段查询不含用户草稿正文',()=>{
  const {run,open,read}=setup();
  const {draftId,fieldGuide}=open();
  assert.ok(fieldGuide.subject.fields.kind.enum.includes('product'));
  const patch=(section,path,text,entryId)=>run('patch',{draftId,section,fields:[{path,text}],...(entryId?{entryId}:{})});
  const a=patch('subject','kind','product','cherry');
  assert.ok(a.fieldGuide.campaign.fields.shift);
  assert.equal(patch('subject','name','樱桃','cherry').fieldGuide,undefined);
  const b=patch('campaign','concept','果梗的弧线');
  assert.ok(b.fieldGuide.visualDesign.fields.creativeSelection);
  const c=patch('visualDesign','approach','cgi_tvc');
  assert.ok(c.fieldGuide.shot.fields.camera);
  assert.deepEqual(c.fieldGuide.motionEvent.fields.kind.enum,MOTION_KINDS);
  const before=read(draftId);
  assert.ok(!JSON.stringify(run('fields',{sections:['campaign']})).includes('果梗的弧线'));
  assert.deepEqual(read(draftId),before);
});

test('一次返回同包与跨包字段错误，纠正前不创建条目，不保留分段，不吞掉会话错误',()=>{
  const {run,open,read}=setup();
  const {draftId}=open(),before=read(draftId);
  const subject={section:'subject',entryId:'cherry',fields:[
    {path:'kind',text:'produce'},{path:'role',text:'hero'},{path:'description',text:'樱桃'},
    {path:'lockedDetails',texts:['红色']}
  ]};
  const result=run('batch',{draftId,packets:[
    {section:'treatment',fields:[{path:'hook',text:'草稿',chunk:0,more:true}]},subject,
    {section:'motionEvent',entryId:'s1',fields:[{path:'kind',text:'zzz'}]}
  ]});
  assert.equal(result.status,'needs_revision');
  assert.equal(result.committed,false);
  assert.deepEqual(result.issues.map(i=>[i.packet,i.path]),[[1,'kind'],[1,'role'],[1,'description'],[1,'lockedDetails'],[2,'kind']]);
  assert.match(result.issues[0].message,/product/);
  assert.match(result.issues[3].message,/text/);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.equal(run('patch',{draftId,...subject}).issues.length,4);
  assert.deepEqual(read(draftId),before);
  assert.throws(()=>run('patch',{draftId:'missing',...subject}),/当前会话/);
  const fixed=run('batch',{draftId,packets:[{...subject,fields:[
    {path:'kind',text:'product'},{path:'appearance',text:'深红果皮'},{path:'lockedDetails',text:'连梗'}
  ]}]});
  assert.equal(fixed.status,'written');
  assert.equal(read(draftId).storyboard.visualBible.subjects[0].kind,'product');
});
