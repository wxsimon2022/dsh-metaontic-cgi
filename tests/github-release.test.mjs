import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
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

const root='/repos/wxsimon2022/dsh-metaontic-cgi/releases';
function fixture(){
  const state={mutations:[],uploads:[],waits:[],lists:0};
  async function call(path,{method='GET',body}={}){
    const r=state.release;
    if(path.endsWith('/git/ref/tags/'+tag))return {object:{sha:state.changed?'other':'commit'}};
    if(path.startsWith(root+'?')){
      state.lists++;
      return r?[r]:[];
    }
    if(path===root){
      assert.equal(method,'POST');
      assert.equal(body.draft,true);
      assert.equal(body.tag_name,tag);
      state.mutations.push('create');
      return state.release={...body,id:123,assets:[]};
    }
    if(path.startsWith(root+'/123/assets?name=')){
      assert.equal(method,'POST');
      assert.equal(r.draft,true);
      const key=decodeURIComponent(path.split('=')[1]);
      assert.deepEqual(body,files.get(key));
      state.uploads.push(key);
      r.assets.push({name:key,state:'uploaded',digest:sha(body)});
      if(state.interrupt)throw Error('中断');
      return;
    }
    if(path===root+'/latest'){
      if(state.lagLatest){state.lagLatest=false;return {id:1,tag_name:'v0.1.36'};}
      return state.latest??r;
    }
    assert.equal(path,root+'/123');
    if(method==='GET'){
      if(state.lagAssets){state.lagAssets=false;return {...r,assets:[]};}
      if(state.missing)throw Object.assign(Error('not found'),{status:404});
      if(state.moveTag)state.changed=true;
      return r;
    }
    assert.equal(method,'PATCH');
    assert.deepEqual(body,{draft:false,make_latest:'true'});
    assert.equal(r.assets.length,3);
    state.mutations.push('publish');
    r.draft=false;
    return r;
  }
  state.run=()=>publishAssets({tag,notes,files,tagObject:'commit',call,wait:async ms=>state.waits.push(ms)});
  return state;
}
test('创建后只按返回 ID 操作，附件和 latest 延迟只重试读，成功后重跑不重复写入',async()=>{
  const s=fixture();
  s.lagAssets=s.lagLatest=true;
  await s.run();
  assert.equal(s.lists,1);
  assert.deepEqual(s.waits,[1000,1000]);
  await s.run();
  assert.deepEqual(s.mutations,['create','publish']);
  assert.deepEqual(s.uploads,[name,alias,'SHA256SUMS']);
  s.latest={...s.release,id:234};
  await assert.rejects(s.run,/身份/);
});
test('上传中断后仅补缺少的附件，摘要冲突时不得发布或覆盖',async()=>{
  const s=fixture();
  s.interrupt=true;
  await assert.rejects(s.run,/中断/);
  s.interrupt=false;
  const a=s.release.assets[0],digest=a.digest;
  a.digest='bad';
  await assert.rejects(s.run,/SHA256/);
  assert.equal(s.release.draft,true);
  a.digest=digest;
  await s.run();
  assert.deepEqual(s.uploads,[name,alias,'SHA256SUMS']);
  assert.deepEqual(s.mutations,['create','publish']);
});
test('远端标签变化时不能创建或公开发行版',async()=>{
  const s=fixture();
  s.changed=true;
  await assert.rejects(s.run,/远端标签/);
  assert.deepEqual(s.mutations,[]);
  s.changed=false;s.moveTag=true;
  await assert.rejects(s.run,/远端标签/);
  assert.deepEqual(s.mutations,['create']);
});
test('草稿读取超时保留原件，说明不符不接管',async()=>{
  const s=fixture();
  s.missing=true;
  await assert.rejects(s.run,/未在等待期内同步/);
  assert.equal(s.waits.length,5);
  s.release.body='他人维护';
  await assert.rejects(s.run,/说明不符/);
  assert.deepEqual(s.mutations,['create']);
  assert.equal(s.uploads.length,3);
});
