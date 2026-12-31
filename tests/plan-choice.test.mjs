import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choosePlan,createConfirmationGuard} from '../src/platform/plan-choice.js';
import {createQuestionAdapter} from '../src/platform/video-tools.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
const config=resolveConfig({apiKey:'fixture'},{}),request={scene:'food',subject:'苹果',goal:'CGI 广告',durationSeconds:15,ratio:'16:9'};
const spec={title:'苹果',plan:{totalDurationMs:15000},ratio:'16:9',resolution:'480p',creative:{request}};
const execution=id=>({agent:{session:{id,readEvents:()=>[{type:'turn/start',seq:1}]}}});
const adapter=ask=>createConfirmationGuard(createQuestionAdapter({get:name=>name==='userQuestions'?{ask}:undefined}));
test('模式选择只允许实际提供的一个选项，取消、伪造、多选、超时均暂停',async()=>{
  for(const invalid of ['cancel','fake','multiple','timeout','custom']){
    const ask=adapter(({questions:[q]})=>{
      const label=q.options[0].label,reject=q.options.at(-1).label;
      if(invalid==='timeout')return {timedOut:true};
      const selected={cancel:[reject],fake:['未提供的模式'],multiple:[label,reject],custom:[label]}[invalid];
      return {answers:[{id:q.id,selected,...(invalid==='custom'?{custom:'修改方案'}:{})}]};
    });
    const result=await choosePlan(ask,execution(invalid),spec,config,()=>({configured:false}));
    assert.equal(result.stopRetry,true);
    assert.equal(result.productionMode,undefined);
  }
});
test('已配置的预演可以单独选择，同会话并发不重复询问，其他会话独立',async()=>{
  let calls=0,release;
  const wait=new Promise(r=>{release=r;});
  const ask=adapter(async({questions:[q]})=>{
    calls++;
    await wait;
    return {answers:[{id:q.id,selected:[q.options[1].label]}]};
  });
  const choose=id=>choosePlan(ask,execution(id),spec,config,()=>({configured:true}));
  const first=choose('a'),duplicate=choose('a'),other=choose('b');
  release();
  assert.equal((await first).productionMode,'independent');
  assert.equal((await duplicate).stopRetry,true);
  assert.equal((await other).productionMode,'independent');
  assert.equal(calls,2);
});
