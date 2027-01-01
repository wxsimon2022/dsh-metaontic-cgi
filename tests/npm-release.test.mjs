import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {nextVersion,validateRelease,releaseFromTag,prepareRelease,validatePrepareContext,validateTagHistory,planReleaseVersion,validatePreflight,validateCiPreflight,validateRegistryMetadata,checkRegistry,validatePack,verifyPublished,validatePublishRuntime,validateDistTagRuntime,planLatest,readLatestPlan,waitForRegistry} from '../scripts/npm-release.mjs';
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
const release=validateRelease('v'+pkg.version,pkg,lock);
test('三段进位严格按第三位100、第二位10，拒绝非法和预发行版本',()=>{
 assert.equal(nextVersion('0.1.16'),'0.1.17');
 assert.equal(nextVersion('0.1.99'),'0.2.0');
 assert.equal(nextVersion('0.9.99'),'1.0.0');
 assert.equal(nextVersion('3.9.99'),'4.0.0');
 for(const v of ['0.1.100','0.10.0','01.2.3','0.1.2-beta','0.1','v0.1.2','0.-1.0'])assert.throws(()=>nextVersion(v));
});
test('标签、包和锁文件完全一致，固定发布身份和公开范围',()=>{
 assert.equal(release.version,pkg.version);
 for(const tag of [pkg.version,'v0.1.100','v0.10.0','v0.9.99-rc.1','v999.0.0'])assert.throws(()=>validateRelease(tag,pkg,lock));
 assert.throws(()=>validateRelease('v'+pkg.version,{...pkg,private:true},lock));
 assert.throws(()=>validateRelease('v'+pkg.version,{...pkg,repository:{url:'https://example.com'}},lock));
 const bad=structuredClone(lock);bad.packages[''].version='0.0.0';assert.throws(()=>validateRelease('v'+pkg.version,pkg,bad));
});
test('registry 查询失败关闭，找不到既有包就停止，允许未发版跳号，禁止覆盖或回退',async()=>{
 const meta={name:release.name,versions:{'0.0.1':{},'0.0.2-rc.1':{}}};
 assert.equal(validateRegistryMetadata(release,meta).publishedVersions,2);
 assert.throws(()=>validateRegistryMetadata(release,{...meta,versions:{[release.version]:{}}}),/已存在/);
 assert.throws(()=>validateRegistryMetadata(release,{...meta,versions:{'999.0.0':{}}}),/更高/);
 await assert.rejects(checkRegistry(release,{fetchImpl:async()=>({status:404})}),/找不到既有包.*停止发布/);
 assert.throws(()=>validateRegistryMetadata(release,{...meta,versions:{}}),/未返回已发布版本.*停止发布/);
 await assert.rejects(checkRegistry(release,{fetchImpl:async()=>({status:503,ok:false})}),/停止发布/);
 await assert.rejects(checkRegistry(release,{fetchImpl:async()=>({ok:true,json:async()=>({})})}),/异常/);
});
test('检查实际打包清单与发布后的完整性',async()=>{
 const paths=['package.json','dist/index.js','dist/client.js','dist/build-info.json','dist/settings/schema.js','dist/prompts/system-prompt.md','dist/presets/cgi-director.js','cordis.patch.yml','icon.svg','presets/icons/cgi-director.svg','locale/zh.json','README.md','plugin-detail.md','docs/RELEASE.md','THIRD_PARTY_NOTICES.md'];
 const item={name:release.name,version:release.version,filename:release.tarball,integrity:'sha512-AAAA',files:paths.map(path=>({path}))};
 assert.equal(validatePack(release,[item]).files,paths.length);
 assert.throws(()=>validatePack(release,[{...item,files:item.files.slice(1)}]),/缺少/);
 assert.throws(()=>validatePack(release,[{...item,files:[...item.files,{path:'docs/.env'}]}]),/敏感路径/);
 assert.throws(()=>validatePack(release,[{...item,filename:'different.tgz'}]),/不符/);
 const response={ok:true,json:async()=>({name:release.name,version:release.version,dist:{integrity:item.integrity}})};
 assert.equal(await verifyPublished(release,item.integrity,{fetchImpl:async()=>response}),true);
 assert.equal(await verifyPublished(release,item.integrity,{fetchImpl:async()=>({status:404})}),false);
 await assert.rejects(verifyPublished(release,'sha512-BBBB',{fetchImpl:async()=>response}),/不一致/);
});

test('唯一正式发布路径为 Git 标签触发 OIDC，旧认证命令及本地发布被拒绝',()=>{
 const script=fileURLToPath(new URL('../scripts/npm-release.mjs',import.meta.url));
 assert.equal(pkg.scripts.prepublishOnly,'node scripts/npm-release.mjs reject-local-publish');
 for(const args of [['auth','bootstrap'],['registry-auth','v'+pkg.version,'bootstrap']]){
   const result=spawnSync(process.execPath,[script,...args],{encoding:'utf8'});
   assert.equal(result.status,1);assert.match(result.stderr,/未知命令/);
 }
 const result=spawnSync(process.execPath,[script,'reject-local-publish'],{encoding:'utf8'});
 assert.equal(result.status,1);assert.match(result.stderr,/禁止直接 npm publish/);
});
test('OIDC 只在当前 Node/npm 支持版本下运行',()=>{
 assert.equal(validatePublishRuntime('v24.24.0','11.21.3'),true);
 assert.equal(validatePublishRuntime('22.14.0','11.5.1'),true);
 assert.throws(()=>validatePublishRuntime('22.12.0','11.5.1'),/可信发布要求/);
 assert.throws(()=>validatePublishRuntime('24.0.0','10.9.0'),/可信发布要求/);
});

test('OIDC dist-tag 单独检查 npm 支持版本，拒绝 12.0/12.1',()=>{
 assert.equal(validateDistTagRuntime('24.24.0','11.21.3'),true);
 assert.equal(validateDistTagRuntime('24.24.0','12.2.0'),true);
 for(const version of ['11.20.9','12.0.0','12.1.9'])assert.throws(()=>validateDistTagRuntime('24.24.0',version),/dist-tag/);
});

const target={name:release.name,version:'1.0.1'};
const integrity='sha512-AAAA';
const published={...target,dist:{integrity}};
const metaWith=(latest='1.0.0')=>({name:target.name,versions:{'1.0.0':{name:target.name,version:'1.0.0'},[target.version]:published},'dist-tags':{latest}});
test('latest 仅在确认目标 SHA512 且没有更高正式版本时推进',()=>{
 assert.equal(planLatest(target,integrity,metaWith()),'promote');
 assert.equal(planLatest(target,integrity,metaWith(target.version)),'current');
 assert.equal(planLatest(target,integrity,{...metaWith(),'dist-tags':{}}),'promote');
 assert.equal(planLatest(target,integrity,{...metaWith(),versions:{'1.0.0':{}}}),false);
 assert.throws(()=>planLatest(target,'sha512-BBBB',metaWith()),/SHA512 不一致/);
 assert.throws(()=>planLatest(target,integrity,{...metaWith(),versions:{...metaWith().versions,'1.0.2':{}}}),/禁止回退/);
 assert.throws(()=>planLatest(target,integrity,metaWith('1.0.2')),/异常|禁止回退/);
 assert.throws(()=>planLatest(target,integrity,metaWith('1.0.0-beta')),/人工核对/);
 assert.throws(()=>planLatest(target,integrity,{name:target.name,versions:{}}),/元数据/);
});

test('有界轮询等待正式审核与同步，重试 404/429/503/网络错误，不发布',async()=>{
 let clock=0,calls=0;
 const results=[{status:404},{status:429},{status:503},new Error('offline'),{ok:true,json:async()=>published}];
 const fetchImpl=async(_url,options)=>{
   assert.equal(options.cache,'no-store');
   const item=results[calls++];if(item instanceof Error)throw item;return item;
 };
 const options={waitMs:100,intervalMs:10,now:()=>clock,sleep:async ms=>{clock+=ms;}};
 const checked=await waitForRegistry(timeoutMs=>verifyPublished(target,integrity,{fetchImpl,timeoutMs}),options);
 assert.deepEqual(checked,{status:'ready',value:true,attempts:5});
 assert.equal(clock,40);
 clock=0;
 const pending=await waitForRegistry(timeoutMs=>verifyPublished(target,integrity,{fetchImpl:async()=>({status:404}),timeoutMs}),options);
 assert.equal(pending.status,'pending');assert.equal(pending.attempts,10);assert.equal(clock,100);
});

test('错误包完整性和非临时 HTTP 错误立即终止，不能误判为审核中',async()=>{
 let calls=0;const options={sleep:async()=>assert.fail('不应等待')};
 await assert.rejects(waitForRegistry(timeoutMs=>verifyPublished(target,'sha512-WRONG',{fetchImpl:async()=>{calls++;return {ok:true,json:async()=>published};},timeoutMs}),options),/不一致/);
 assert.equal(calls,1);
 await assert.rejects(waitForRegistry(timeoutMs=>verifyPublished(target,integrity,{fetchImpl:async()=>({status:403,ok:false}),timeoutMs}),options),/403/);
});

test('latest 已过时或 packument 尚不可见时，收尾仅等待直到正确指向新版本',async()=>{
 let clock=0,calls=0;
 const list=[{status:404},{ok:true,json:async()=>metaWith()},{ok:true,json:async()=>metaWith(target.version)}];
 const result=await waitForRegistry(async timeoutMs=>(await readLatestPlan(target,integrity,{fetchImpl:async()=>list[calls++],timeoutMs}))==='current',{
   waitMs:100,intervalMs:10,now:()=>clock,sleep:async ms=>{clock+=ms;},
 });
 assert.equal(result.status,'ready');assert.equal(result.attempts,3);
});

test('发版收尾独立于 publish、只允许已验证版本的 latest 修复且不重新上传',async()=>{
 const workflow=await readFile(new URL('../.github/workflows/npm-publish.yml',import.meta.url),'utf8');
 const [before,finalize]=workflow.split('\n  finalize:');
 const [verify,publish]=before.split('\n  publish:');
 assert.doesNotMatch(workflow,/bootstrap|NPM_PUBLISH_AUTH|NPM_TOKEN|registry-auth|auth_mode/);
 assert.equal((workflow.match(/^\s*npm publish\b/gm)||[]).length,1);
 assert.doesNotMatch(verify,/id-token: write/);
 assert.match(publish,/id-token: write/);
 assert.match(publish,/NODE_AUTH_TOKEN: ''/);
 assert.match(publish,/ACTIONS_ID_TOKEN_REQUEST_TOKEN/);
 assert.match(finalize,/id-token: write/);
 assert.match(finalize,/NODE_AUTH_TOKEN: ''/);
 assert.match(finalize,/ACTIONS_ID_TOKEN_REQUEST_TOKEN/);
 assert.ok(before.includes('Publish using npm Trusted Publishing'));
 assert.ok(finalize.includes('needs: publish'));
 assert.ok(finalize.includes('environment: npm-publish'));
 assert.ok(finalize.includes('npm@11.21.3'));
 assert.ok(finalize.indexOf('node scripts/npm-release.mjs verify ')<finalize.indexOf('npm dist-tag add'));
 assert.ok(finalize.indexOf('plan-latest-now')<finalize.indexOf('npm dist-tag add'));
 assert.ok(finalize.includes('verify-latest'));
 assert.doesNotMatch(finalize,/^\s*(?:env .* )?npm publish\b/m);
 assert.doesNotMatch(finalize,/secrets\.NPM_TOKEN/);
});


test('发版前仅按真实 Git 标签及 npm 正式版本避开历史失败标签',()=>{
 const p={...pkg,version:'0.0.8'},l={...lock,version:'0.0.8',packages:{...lock.packages,'':{...lock.packages[''],version:'0.0.8'}}};
 const npm={name:pkg.name,versions:{'0.0.8':{}}},snapshot={branch:'master',head:'current',remoteHead:'current',clean:true};
 assert.equal(planReleaseVersion(p,l,['v0.0.8','v0.0.9'],npm),'0.0.10');
 assert.equal(planReleaseVersion(p,l,['v0.9.99'],npm),'1.0.0');
 assert.equal(planReleaseVersion(p,l,['v0.0.7'],{...npm,versions:{'0.0.6':{}}}),'0.0.8');
 const future=prepareRelease('v2.0.0',p,l);assert.equal(planReleaseVersion(future.pkg,future.lock,['v0.0.7'],{...npm,versions:{'0.0.6':{}}}),'0.0.8');
 assert.throws(()=>validatePreflight('v0.0.9',p,l,['v0.0.9'],npm,snapshot),/下一可用版本：0.0.10/);
 assert.throws(()=>validatePreflight('v0.0.8',p,l,['v0.0.9'],npm,snapshot),/下一可用版本：0.0.10/);
 const p2={...p,version:'0.0.10'},l2={...l,version:'0.0.10',packages:{...l.packages,'':{...l.packages[''],version:'0.0.10'}}};
 assert.equal(validatePreflight('v0.0.10',p,l,['v0.0.9'],npm,snapshot).version,'0.0.10');
 assert.equal(validatePreflight('v0.0.10',p2,l2,['v0.0.9'],npm,snapshot).version,'0.0.10');
 for(const changed of [{clean:false},{remoteHead:'newer'},{branch:'other'}])assert.throws(()=>validatePreflight('v0.0.10',p2,l2,['v0.0.9'],npm,{...snapshot,...changed}),/干净工作树/);
 assert.throws(()=>planReleaseVersion(p,l,[],{name:pkg.name,versions:{}}),/停止预检/);
 assert.throws(()=>validatePreflight('v0.0.10',p2,l2,['v0.0.10'],npm,snapshot),/下一可用版本：0.0.11/);
});

test('v0.1.21/v0.1.22 失败回归：旧开发版本不阻断新标签，打包时仅改三个版本字段',()=>{
 const source=prepareRelease('v0.1.20',pkg,lock);
 for(const tag of ['v0.1.21','v0.1.22','v0.1.23']){
   const prepared=prepareRelease(tag,source.pkg,source.lock);
   assert.equal(releaseFromTag(tag,source.pkg,source.lock).version,tag.slice(1));
   assert.equal(validateRelease(tag,prepared.pkg,prepared.lock).version,tag.slice(1));
   assert.deepEqual({...prepared.pkg,version:source.pkg.version},source.pkg);
   assert.deepEqual({...prepared.lock,version:source.lock.version,packages:{...prepared.lock.packages,'':{...prepared.lock.packages[''],version:source.lock.packages[''].version}}},source.lock);
   assert.equal(source.pkg.version,'0.1.20');
   assert.equal(source.lock.packages[''].version,'0.1.20');
 }
 const metadata={name:pkg.name,versions:{'0.1.20':{}}};
 const snapshot={branch:'master',head:'same',remoteHead:'same',clean:true};
 assert.equal(planReleaseVersion(source.pkg,source.lock,['v0.1.21','v0.1.22'],metadata),'0.1.23');
 assert.equal(validatePreflight('v0.1.23',source.pkg,source.lock,['v0.1.21','v0.1.22'],metadata,snapshot).version,'0.1.23');
 assert.throws(()=>validatePreflight('v0.1.22',source.pkg,source.lock,['v0.1.21','v0.1.22'],metadata,snapshot),/0.1.23/);
 assert.throws(()=>prepareRelease('v0.1.23',{...source.pkg,name:'wrong'},source.lock),/固定标识/);
 assert.throws(()=>prepareRelease('v0.1.23',source.pkg,{...source.lock,version:'1.0.0'}),/锁文件/);
 for(const tag of ['v0.1.100','v0.10.1','v0.1.23-rc.1','0.1.23'])assert.throws(()=>prepareRelease(tag,source.pkg,source.lock));
});
test('仅正式 GitHub tag 事件允许修改 CI 打包版本；已存在更高标签时拒绝回退',()=>{
 const tag='v0.1.23',env={GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'push',GITHUB_REF_TYPE:'tag',GITHUB_REF_NAME:tag,GITHUB_REF:'refs/tags/'+tag,GITHUB_REPOSITORY:'wxsimon2022/dsh-metaontic-cgi'};
 assert.doesNotThrow(()=>validatePrepareContext(tag,env));
 for(const patch of [{GITHUB_ACTIONS:'false'},{GITHUB_EVENT_NAME:'workflow_dispatch'},{GITHUB_REF_TYPE:'branch'},{GITHUB_REF_NAME:'v0.1.22'},{GITHUB_REPOSITORY:'other/repo'},{GITHUB_REF:'refs/heads/master'}])assert.throws(()=>validatePrepareContext(tag,{...env,...patch}),/只允许/);
 assert.doesNotThrow(()=>validateTagHistory(tag,['v0.1.21','v0.1.22',tag]));
 assert.throws(()=>validateTagHistory(tag,['v0.1.22']),/无法核实/);
 assert.throws(()=>validateTagHistory(tag,[tag,'v0.1.24']),/禁止回退/);
});
test('verify 必须先按 tag 同步再安装构建；后续只校验并发布同一产物，不更新源码',async()=>{
 const workflow=await readFile(new URL('../.github/workflows/npm-publish.yml',import.meta.url),'utf8');
 const [verify,rest]=workflow.split('\n  publish:');
 assert.match(verify,/fetch-depth: 0/);
 assert.match(verify,/npm-release\.mjs ci-preflight "\$GITHUB_REF_NAME"/);
 assert.ok(verify.indexOf('npm-release.mjs ci-preflight')<verify.indexOf('npm-release.mjs prepare'));
 assert.ok(verify.indexOf('npm-release.mjs prepare')<verify.indexOf('npm-release.mjs validate'));
 assert.ok(verify.indexOf('npm-release.mjs validate')<verify.indexOf('npm ci'));
 assert.ok(verify.indexOf('npm ci')<verify.indexOf('npm run check'));
 assert.doesNotMatch(rest,/npm-release\.mjs prepare/);
 const [npmJobs,github]=workflow.split('\n  github-release:');
 assert.doesNotMatch(workflow,/git (?:push|tag|commit)\b|npm version/);
 assert.doesNotMatch(npmJobs,/contents: write/);
 assert.match(github,/needs: finalize/);
 assert.match(github,/contents: write/);
 assert.match(github,/actions\/download-artifact@.*\n.*\n +name: npm-release/);
 assert.match(github,/sha256sum --check SHA256SUMS/);
 assert.match(github,/node scripts\/github-release.mjs/);
 assert.doesNotMatch(github,/id-token: write|npm (?:publish|pack|ci|dist-tag)/);
});

test('CI 在已推送标签的分离 HEAD 上校验 master、发布说明和下一版本',()=>{
 const snapshot={head:'a',remoteHead:'a',tagHead:'a',clean:true,notes:'# 记录\r\n## 待发布\r\n\r\n- 新功能'};
 const check=(patch={},tag='v0.2.0',published='0.1.98',tags=['v0.1.99',tag])=>
   validateCiPreflight(tag,pkg,lock,tags,{name:pkg.name,versions:{[published]:{}}},{...snapshot,...patch});
 assert.equal(check().version,'0.2.0');
 for(const patch of [{remoteHead:'b'},{tagHead:'b'},{clean:false}])assert.throws(()=>check(patch),/master/);
 for(const notes of ['', '## 待发布\n\n## 已发布\n- 旧记录'])assert.throws(()=>check({notes}),/变更说明/);
 assert.throws(()=>check({},'v0.2.1'),/下一可用版本/);
 assert.throws(()=>check({},'v0.2.0','0.2.0'),/下一可用版本/);
 assert.throws(()=>check({},'v0.2.0','0.1.98',['v0.1.99']),/当前正式标签/);
});
