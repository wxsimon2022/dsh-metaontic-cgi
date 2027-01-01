import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeRules,SCENES,TASKS,MODELS} from '../src/core/manifest.js';
import {loadRules,corePrompt} from '../src/core/prompt-loader.js';
import {validatePlan} from '../src/core/plan-validator.js';
import {apply} from '../src/index.js';
const base=()=>({totalDurationMs:15000,modelFamily:'seedance-2.0',shots:[
  {id:'a',startMs:0,endMs:3000,purpose:'建立产地'},{id:'b',startMs:3000,endMs:15000,purpose:'展示产品'}],
  segments:[{id:'s1',startMs:0,endMs:15000,prompt:'镜头先展现瓜田，再切产品。',referenceIds:['image1']}],
  references:[{id:'image1',kind:'image',role:'产品'}]});
test('单 Agent 模块路由：所有场景×任务×模型族可加载',()=>{
  for(const scene of SCENES) for(const task of TASKS) for(const modelFamily of MODELS){
    const r=loadRules({scene,task,modelFamily});
    assert.ok(r.instructions.length>500);
    assert.equal(new Set(r.modules).size,r.modules.length);
    assert.ok(r.modules.includes('strategies/'+scene+'.md'));
  }
});
test('对话自动加载表演和声音，农业广告加载两类策略',()=>{
  const d=routeRules({scene:'dialogue',task:'prompt',modelFamily:'seedance-2.0'});
  assert.ok(d.modules.includes('knowledge/performance.md'));
  assert.ok(d.modules.includes('knowledge/sound.md'));
  const a=routeRules({scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.5',auxiliaryScenes:['commercial']});
  assert.ok(a.modules.includes('strategies/commercial.md'));
  assert.ok(a.modules.includes('adapters/seedance-2.5.md'));
});
test('拒绝路径穿越和无效模块',()=>{
  assert.throws(()=>loadRules({scene:'../../secret'}));
  assert.throws(()=>loadRules({extras:['../../secret']}));
  assert.throws(()=>loadRules({modelFamily:'fake'}));
});
test('15秒两个叙事镜头允许编译为一个生成段',()=>{
  assert.equal(validatePlan(base()).valid,true);
});
test('时长、重复ID、重叠与不存在素材均被拒绝',()=>{
  const bad=base();bad.shots[1].startMs=2000;bad.shots[1].id='a';bad.segments[0].referenceIds=['not-exist'];
  const r=validatePlan(bad);assert.equal(r.valid,false);assert.ok(r.errors.length>=3);
  const t=base();t.totalDurationMs=30000;t.shots[1].endMs=30000;t.segments[0].endMs=30000;
  assert.equal(validatePlan(t).valid,false);
  t.modelFamily='seedance-2.5';assert.equal(validatePlan(t).valid,true);
});
test('模型未知只允许草案校验且明示限制',()=>{
  const p=base();p.modelFamily='unknown';
  assert.equal(validatePlan(p).valid,true);
  assert.match(validatePlan(p).warnings.join(''),/未确定模型/);
});
test('DSH 模拟宿主：作用域、导演与制作工具、卸载清理',async()=>{
  const tools=new Map();let section,disposeCount=0;
  const ctx={tools:{register(tool){tools.set(tool.name,tool);return ()=>{tools.delete(tool.name);disposeCount++;};}},
    inject(names,cb){return cb({systemPrompt:{section(s){section=s;return ()=>{section=null;disposeCount++;};}}});}};
  const director={agent:{session:{header:{agentPreset:'metaontic-cgi-director'}}}};
  const ordinary={agent:{session:{header:{agentPreset:'ordinary'}}}};
  const dispose=apply(ctx);
  assert.equal(tools.size,50);assert.ok(tools.has('cgi_director_draft_shot'));assert.ok(tools.has('cgi_director_draft_outline'));
  const fields=tools.get('cgi_director_draft_fields');
  assert.throws(()=>fields.execute({sections:['subject']},ordinary),/预设/);
  const guide=fields.execute({sections:['subject','campaign']},director);
  assert.equal(guide.sections.subject.fields.lockedDetails.type,'text');
  assert.deepEqual(JSON.parse(fields.output.render({},guide)[0].text),guide);
  for(const tool of tools.values()){
    assert.deepEqual(tool.output.schema,{type:'object'});
    assert.deepEqual(tool.output.render({}, {valid:true}),[{type:'text',text:JSON.stringify({valid:true})}]);
  } assert.equal(section.text(ordinary),'');assert.equal(section.text(director),corePrompt());
  const ruleTool=tools.get('cgi_director_rules');
  assert.throws(()=>ruleTool.execute({},ordinary));assert.ok(ruleTool.execute({scene:'food',task:'prompt',modelFamily:'seedance-2.0'},director).instructions);
  assert.equal(tools.get('cgi_director_validate').execute(base(),director).valid,true);
  dispose();dispose();assert.equal(disposeCount,51);assert.equal(tools.size,0);
});

test('超量规则去重并限制可选项，超限部分也必须来自白名单',()=>{
  const input={scene:'general',task:'creative',auxiliaryScenes:['general','food','product','commercial'],
    extras:['creative-direction','sound','sound','performance','continuity','editing','product-introduction']};
  const modules=loadRules(input).modules;
  assert.equal(modules.filter(m=>m.startsWith('strategies/')).length,3);
  assert.equal(new Set(modules).size,modules.length);
  const limited=loadRules({...input,auxiliaryScenes:[]}).modules;
  assert.ok(!limited.includes('knowledge/editing.md'));
  assert.ok(limited.includes('knowledge/continuity.md'));
  assert.throws(()=>loadRules({...input,extras:[...input.extras,'../private']}));
});
