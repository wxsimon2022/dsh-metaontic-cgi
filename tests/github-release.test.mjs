import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';
import {readFile} from 'node:fs/promises';
import {releaseAssets,releaseNotes,publishAssets} from '../scripts/github-release.mjs';

const tag='v0.1.65',name='dsh-metaontic-cgi-0.1.65.tgz',alias='dsh-metaontic-cgi.tgz';
const data=Buffer.from('npm artifact'),files=releaseAssets(name,data);
const notes=releaseNotes(tag,'## 待发布\n- 新说明\n- 旧说明\n## 上一版\n- 更早说明','## 待发布\r\n- 旧说明');
const sha=b=>'sha256:'+createHash('sha256').update(b).digest('hex');

test('固定链接与版本包内容一致，清单只列公开附件，中文说明只包含变更',async()=>{
  assert.equal(files.get(alias),data);
  assert.equal(files.get('SHA256SUMS').toString(),[name,alias].map(n=>sha(data).slice(7)+'  '+n+'\n').join(''));
  const readme=await readFile(new URL('../README.md',import.meta.url),'utf8');
  const link='https://github.com/wxsimon2022/dsh-metaontic-cgi/releases/latest/download/'+alias;
  assert.ok(readme.includes(link)&&notes.includes(link));
  assert.ok(notes.includes('/download/'+tag+'/'+name));
  assert.match(notes,/新说明/);
  assert.doesNotMatch(notes,/旧说明|更早说明/);
});

function fixture(){
  const state={mutations:[],uploads:[]};
  function call(args,body){
    const [verb,action,ref]=args;
    const r=state.release;
    if(verb==='api'&&action.includes('/git/ref/tags/'))return state.changed?'other':'commit';
    if(verb==='api')return JSON.stringify(action==='--paginate'?[r?[r]:[]]:state.latest??r);
    assert.equal(verb,'release');
    assert.equal(ref,tag);
    assert.ok(!args.includes('--clobber'));
    state.mutations.push(action);
    if(action==='create'){
      assert.ok(args.includes('--verify-tag')&&args.includes('--draft'));
      state.release={id:123,draft:true,prerelease:false,tag_name:tag,name:args[args.indexOf('--title')+1],body,assets:[]};
    }else if(action==='upload'){
      assert.equal(r.draft,true);
      for(const file of args.slice(args.indexOf('--repo')+2)){
        const key=basename(file);
        state.uploads.push(key);
        r.assets.push({name:key,state:'uploaded',digest:sha(files.get(key))});
        if(state.interrupt)throw Error('中断');
      }
    }else{
      assert.equal(action,'edit');
      assert.ok(args.includes('--draft=false')&&args.includes('--latest'));
      assert.equal(r.assets.length,3);
      r.draft=false;
    }
  }
  state.run=()=>publishAssets({tag,notes,files,dir:'.',tagObject:'commit',call});
  return state;
}
test('先建草稿，附件齐全后公开，重跑已完成任务不重复写入',()=>{
  const s=fixture();
  s.run();s.run();
  assert.deepEqual(s.mutations,['create','upload','edit']);
  assert.deepEqual(s.uploads,[name,alias,'SHA256SUMS']);
  s.latest={...s.release,id:234};
  assert.throws(s.run,/身份/);
});
test('上传中断后仅补缺少的附件，摘要冲突时不得发布或覆盖',()=>{
  const s=fixture();
  s.interrupt=true;
  assert.throws(s.run,/中断/);
  s.interrupt=false;
  const a=s.release.assets[0],digest=a.digest;
  a.digest='bad';
  assert.throws(s.run,/SHA256/);
  assert.equal(s.release.draft,true);
  a.digest=digest;
  s.run();
  assert.deepEqual(s.uploads,[name,alias,'SHA256SUMS']);
  assert.deepEqual(s.mutations,['create','upload','upload','edit']);
});
test('远端标签变化时不能创建发行版',()=>{
  const s=fixture();
  s.changed=true;
  assert.throws(s.run,/远端标签/);
  assert.deepEqual(s.mutations,[]);
});
