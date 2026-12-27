import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {nextVersion,validateRelease,validateRegistryMetadata,checkRegistry,validatePack,verifyPublished,publishAuthMode,validatePublishRuntime,validateAuthRegistry} from '../scripts/npm-release.mjs';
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
test('registry 查询失败关闭，允许首次发布及未发版跳号，禁止覆盖或回退',async()=>{
 const meta={name:release.name,versions:{'0.0.1':{},'0.0.2-rc.1':{}}};
 assert.equal(validateRegistryMetadata(release,meta).publishedVersions,2);
 assert.throws(()=>validateRegistryMetadata(release,{...meta,versions:{[release.version]:{}}}),/已存在/);
 assert.throws(()=>validateRegistryMetadata(release,{...meta,versions:{'999.0.0':{}}}),/更高/);
 assert.deepEqual(await checkRegistry(release,{fetchImpl:async()=>({status:404})}),{firstPublishCandidate:true});
 await assert.rejects(checkRegistry(release,{fetchImpl:async()=>({status:503,ok:false})}),/停止发布/);
 await assert.rejects(checkRegistry(release,{fetchImpl:async()=>({ok:true,json:async()=>({})})}),/异常/);
});
test('检查实际打包清单与发布后的完整性',async()=>{
 const paths=['package.json','dist/index.js','dist/client.js','dist/settings/schema.js','dist/prompts/system-prompt.md','dist/presets/cgi-director.js','cordis.patch.yml','icon.svg','presets/icons/cgi-director.svg','locale/zh.json','README.md','plugin-detail.md','docs/RELEASE.md','THIRD_PARTY_NOTICES.md'];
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

test('默认无Token的 OIDC，bootstrap 必须显式开启且仅允许首次发包',()=>{
 assert.equal(publishAuthMode(),'oidc');assert.equal(publishAuthMode('oidc'),'oidc');
 assert.equal(publishAuthMode('bootstrap'),'bootstrap');assert.throws(()=>publishAuthMode('token'));
 assert.equal(validateAuthRegistry('oidc',{publishedVersions:1}),'oidc');
 assert.equal(validateAuthRegistry('bootstrap',{firstPublishCandidate:true}),'bootstrap');
 assert.throws(()=>validateAuthRegistry('bootstrap',{publishedVersions:1}),/已存在/);
 assert.throws(()=>validateAuthRegistry('oidc',{firstPublishCandidate:true}),/首次发布/);
 assert.throws(()=>validateAuthRegistry('oidc',{}),/无法确认/);
});
test('OIDC 只在当前 Node/npm 支持版本下运行',()=>{
 assert.equal(validatePublishRuntime('v24.24.0','11.21.3'),true);
 assert.equal(validatePublishRuntime('22.14.0','11.5.1'),true);
 assert.throws(()=>validatePublishRuntime('22.12.0','11.5.1'),/可信发布要求/);
 assert.throws(()=>validatePublishRuntime('24.0.0','10.9.0'),/可信发布要求/);
});
