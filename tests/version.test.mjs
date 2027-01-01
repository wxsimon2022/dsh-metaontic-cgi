import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionStatus,registerVersionCheck} from '../src/platform/version.js';
import {versionMonitor,versionLabel} from '../src/ui/version.js';

test('版本检查固定运行版本，升级和回滚都需重启，缺失或损坏时不误报',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cgi-version-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'package.json');
  const {running}=await versionStatus();
  assert.ok(running);
  assert.deepEqual(await versionStatus(path),{running,installed:null,restartRequired:false});
  await writeFile(path,'{');
  assert.equal((await versionStatus(path)).restartRequired,false);
  for(const installed of ['99.0.0','0.0.0',running]){
    await writeFile(path,JSON.stringify({name:'dsh-metaontic-cgi',version:installed}));
    assert.deepEqual(await versionStatus(path),{running,installed,restartRequired:running!==installed});
  }
});

test('版本查询限宿主所有者，忽略客户端指定的文件路径',async()=>{
  let handle;
  registerVersionCheck({inject:(_,fn)=>fn({connection:{rpc:{handle:(_,cb)=>{handle=cb;}}}})});
  assert.equal((await handle('check')).ok,false);
  const owner={principal:{kind:'owner'}};
  assert.equal((await handle('write',{},null,owner)).ok,false);
  assert.deepEqual((await handle('check',{path:'unknown'},null,owner)).value,await versionStatus());
});

test('更新提醒可关闭，同一版本不重复提示，再次升级、恢复一致和卸载时同步状态',async t=>{
  const boxes=[];
  globalThis.document={body:{append:box=>boxes.push(box)},createElement:()=>({
    style:{},setAttribute(){},append(text,button){this.text=text;this.button=button;},remove(){this.removed=true;},
  })};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  let installed='0.1.67';
  const monitor=versionMonitor({get:()=>({rpc:{call:async()=>({ok:true,value:{
    running:'0.1.67',installed,restartRequired:installed!=='0.1.67',
  }})}})});
  const stop=monitor.start();
  try{
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(boxes.length,0);
    installed='0.1.68';
    await monitor.check();
    assert.match(boxes[0].text,/当前运行版本 v0.1.67 · 已安装版本 v0.1.68/);
    boxes[0].button.onclick();
    await monitor.check();
    assert.equal(boxes.length,1);
    assert.ok(boxes[0].removed);
    installed='0.1.69';
    await monitor.check();
    assert.equal(boxes.length,2);
    installed='0.1.67';
    await monitor.check();
    assert.ok(boxes[1].removed);
    assert.match(versionLabel(monitor.snapshot()),/已安装版本 v0.1.67/);
    installed='0.1.69';
    await monitor.check();
  }finally{stop();}
  assert.ok(boxes[2].removed);
});
