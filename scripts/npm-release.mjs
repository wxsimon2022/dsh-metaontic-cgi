// Tag-driven release guards. Only prepare writes versions in the isolated CI
// checkout; no command pushes Git refs, reads credentials or publishes.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const PACKAGE='dsh-metaontic-cgi';
const REGISTRY='https://registry.npmjs.org';
const REPOSITORY='git+https://github.com/wxsimon2022/dsh-metaontic-cgi.git';
const stable=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const parts=(version,project=true)=>{
  if(typeof version!=='string'||version.length>80||!stable.test(version))throw Error('版本必须为不含前导零的三段正式版本号');
  const values=version.split('.').map(BigInt);
  if(project&&(values[1]>=10n||values[2]>=100n))throw Error('项目版本规则：第二位0–9，第三位0–99，到上限必须进位');
  return values;
};
export function nextVersion(version){
  let [major,minor,patch]=parts(version);
  patch+=1n;if(patch===100n){patch=0n;minor+=1n;}
  if(minor===10n){minor=0n;major+=1n;}
  return [major,minor,patch].join('.');
}
function tagVersion(tag){
  if(typeof tag!=='string'||!tag.startsWith('v'))throw Error('仅允许 v主.次.修订 的正式发布标签');
  const version=tag.slice(1);parts(version);return version;
}
function validateIdentity(pkg){
  if(pkg?.name!==PACKAGE||pkg.private===true||pkg.repository?.url!==REPOSITORY||pkg.publishConfig?.access!=='public'||pkg.publishConfig?.registry!==REGISTRY+'/')throw Error('npm 包名、公开范围、仓库或发布 registry 与固定标识不一致');
}
function validateSource(pkg,lock){
  validateIdentity(pkg);parts(pkg.version);
  const root=lock?.packages?.[''];
  if(lock?.name!==PACKAGE||root?.name!==PACKAGE||lock?.version!==pkg.version||root?.version!==pkg.version)throw Error('源码 package.json 与 package-lock.json 的根包名称或开发版本不一致；拒绝改写错误的锁文件');
}
export function releaseFromTag(tag,pkg,lock){
  const version=tagVersion(tag);validateSource(pkg,lock);
  return {name:PACKAGE,version,tarball:PACKAGE+'-'+version+'.tgz'};
}
// Preserve every dependency and lock entry. Only the three root version
// fields change; the source checkout used in the other jobs stays unchanged.
export function prepareRelease(tag,pkg,lock){
  const release=releaseFromTag(tag,pkg,lock);
  const nextPkg={...pkg,version:release.version};
  const nextLock={...lock,version:release.version,packages:{...lock.packages,'':{...lock.packages[''],version:release.version}}};
  validateRelease(tag,nextPkg,nextLock);
  return {release,pkg:nextPkg,lock:nextLock};
}
export function validateRelease(tag,pkg,lock){
  const release=releaseFromTag(tag,pkg,lock);
  if(pkg.version!==release.version)throw Error('打包工作区版本尚未同步到标签 '+tag+'；必须先在 verify 执行 prepare');
  return release;
}
export function validatePrepareContext(tag,env){
  tagVersion(tag);
  if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='push'||env.GITHUB_REF_TYPE!=='tag'||env.GITHUB_REF_NAME!==tag||env.GITHUB_REF!=='refs/tags/'+tag||env.GITHUB_REPOSITORY!=='wxsimon2022/dsh-metaontic-cgi')throw Error('prepare 只允许在本仓库正式标签触发的 GitHub Actions 打包工作区执行');
}
function compare(a,b){
  const x=parts(a,false),y=parts(b,false);
  for(let i=0;i<3;i++){if(x[i]>y[i])return 1;if(x[i]<y[i])return -1;}
  return 0;
}
// Choose a version strictly above occupied official Git tags and public npm
// versions. A failed tag still occupies its version; never reuse or move it.
export function planReleaseVersion(pkg,lock,tags,metadata){
  validateSource(pkg,lock);
  if(!Array.isArray(tags)||!metadata||metadata.name!==PACKAGE||!metadata.versions||typeof metadata.versions!=='object'||Array.isArray(metadata.versions)||!Object.keys(metadata.versions).length)
    throw Error('无法取得 Git 标签或 npm 版本，停止预检');
  const occupied=[...tags.filter(t=>typeof t==='string'&&t.startsWith('v')&&stable.test(t.slice(1))).map(t=>t.slice(1)),...Object.keys(metadata.versions).filter(v=>stable.test(v))];
  if(!Object.keys(metadata.versions).some(v=>stable.test(v)))throw Error('npm 未返回正式版本，停止预检');
  return nextVersion(occupied.sort(compare).at(-1));
}
export function validatePreflight(tag,pkg,lock,tags,metadata,{branch,head,remoteHead,clean}){
  const release=releaseFromTag(tag,pkg,lock);
  if(branch!=='master'||!clean||!head||head!==remoteHead)throw Error('发布预检必须在已提交且与远端 master 一致的干净工作树运行');
  return validateNextRelease(release,pkg,lock,tags,metadata);
}
function validateNextRelease(release,pkg,lock,tags,metadata){
  const target=planReleaseVersion(pkg,lock,tags,metadata);
  if(target!==release.version)throw Error('正式标签必须是下一未占用版本；禁止重用/回退；下一可用版本：'+target);
  validateRegistryMetadata(release,metadata);
  return release;
}
export function validateTagHistory(tag,tags){
  const version=tagVersion(tag);
  if(!Array.isArray(tags)||!tags.includes(tag))throw Error('无法核实当前正式标签，停止打包');
  if(tags.some(t=>typeof t==='string'&&t.startsWith('v')&&stable.test(t.slice(1))&&compare(t.slice(1),version)>0))throw Error('Git 已有更高正式标签，禁止回退发布（失败标签也占用版本）');
}
export function validateCiPreflight(tag,pkg,lock,tags,metadata,{head,remoteHead,tagHead,clean,notes}){
  const release=releaseFromTag(tag,pkg,lock);
  if(!head||head!==tagHead||head!==remoteHead||!clean)throw Error('标签提交必须与最新远端 master 一致，且 CI 工作树必须干净');
  validateTagHistory(tag,tags);
  const pending=notes.split(/^## 待发布[ \t]*\r?$/m)[1]?.split(/^## /m)[0]??'';
  if(!/^-[ \t]+\S/m.test(pending))throw Error('CHANGELOG 待发布章节缺少变更说明');
  // The pushed tag is already visible in the full checkout. All other tags
  // still reserve their versions, including failed releases.
  return validateNextRelease(release,pkg,lock,tags.filter(t=>t!==tag),metadata);
}
const gitRoot=fileURLToPath(new URL('../',import.meta.url));
function git(args){
  try{return execFileSync('git',args,{cwd:gitRoot,encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000,maxBuffer:2*1024*1024}).trim();}
  catch{throw Error('无法核实 Git 工作树或远端标签，请检查仓库与网络，不创建标签');}
}
function gitSnapshot(){
  const remote=git(['remote','get-url','origin']);
  if(!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)wxsimon2022\/dsh-metaontic-cgi(?:\.git)?$/i.test(remote))throw Error('origin 不是固定发布仓库，停止预检');
  const remoteRefs=git(['ls-remote','--refs','origin','refs/heads/master','refs/tags/v*']).split('\n').filter(Boolean);
  const remoteHead=remoteRefs.find(line=>line.endsWith('\trefs/heads/master'))?.split('\t')[0];
  if(!remoteHead)throw Error('远端 master 不存在或不可读，停止预检');
  const tags=[...remoteRefs.map(line=>line.split('\t')[1]).filter(ref=>ref?.startsWith('refs/tags/')).map(ref=>ref.slice(10)),
    ...git(['for-each-ref','--format=%(refname:short)','refs/tags']).split('\n').filter(Boolean)];
  return {tags,remoteHead,branch:git(['branch','--show-current']),head:git(['rev-parse','HEAD']),clean:!git(['status','--porcelain'])};
}
async function registryMetadata({fetchImpl=fetch}={}){
  const response=await fetchImpl(REGISTRY+'/'+PACKAGE,{headers:{accept:'application/vnd.npm.install-v1+json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw Error('npm registry 找不到既有包（HTTP 404），停止发布；请核对包与 Trusted Publisher 配置');
  if(!response.ok)throw Error('npm registry 查询失败（HTTP '+response.status+'），停止发布');
  return response.json();
}
export function validateRegistryMetadata(release,metadata){
  if(!metadata||metadata.name!==PACKAGE||!metadata.versions||typeof metadata.versions!=='object'||Array.isArray(metadata.versions))throw Error('npm registry 元数据异常，停止发布');
  const versions=Object.keys(metadata.versions);
  if(!versions.length)throw Error('npm registry 未返回已发布版本，停止发布；请核对既有包及 Trusted Publisher 配置');
  if(versions.includes(release.version))throw Error('该 npm 版本已存在；禁止重复发布，请核对 registry');
  const stableVersions=versions.filter(v=>stable.test(v));
  if(stableVersions.some(v=>compare(v,release.version)>0))throw Error('npm 已有更高正式版本；禁止向后发布');
  // Development may have unpublished versions. Never require re-publishing
  // those versions just to catch up to the current source release.
  return {publishedVersions:versions.length};
}
export async function checkRegistry(release,{fetchImpl=fetch}={}){
  return validateRegistryMetadata(release,await registryMetadata({fetchImpl}));
}
export function validatePublishRuntime(nodeVersion,npmVersion){
  const clean=String(nodeVersion).replace(/^v/,'');
  if(compare(clean,'22.14.0')<0||compare(npmVersion,'11.5.1')<0)throw Error('可信发布要求 Node >=22.14.0 与 npm >=11.5.1');
  return true;
}
export function validateDistTagRuntime(nodeVersion,npmVersion){
  validatePublishRuntime(nodeVersion,npmVersion);
  const [major]=parts(npmVersion,false);
  if((major===11n&&compare(npmVersion,'11.21.0')<0)||(major===12n&&compare(npmVersion,'12.2.0')<0))throw Error('OIDC dist-tag 要求 npm 11.21.0+ 或 12.2.0+（不支持 12.0 / 12.1）');
  return true;
}
const requiredPaths=['package.json','dist/index.js','dist/client.js','dist/build-info.json','dist/settings/schema.js','dist/prompts/system-prompt.md','dist/presets/cgi-director.js','cordis.patch.yml','icon.svg','presets/icons/cgi-director.svg','locale/zh.json','README.md','plugin-detail.md','docs/RELEASE.md','THIRD_PARTY_NOTICES.md'];
const allowedRoot=/^(?:package\.json|README\.md|THIRD_PARTY_NOTICES\.md|plugin-detail\.md|icon\.svg|cordis\.patch\.yml|dist\/[^\r\n]+|docs\/[^\r\n]+|locale\/[^\r\n]+|presets\/icons\/[^\r\n]+)$/;
const unsafePath=/(?:^|\/)(?:node_modules|\.git|\.github|\.env(?:\..*)?|\.npmrc|credentials(?:\..*)?|secrets?(?:\..*)?|tasks?|outputs?)(?:\/|$)|\.(?:pem|key|p12|pfx|log|tgz)$/i;
export function validatePack(release,json){
  if(!Array.isArray(json)||json.length!==1)throw Error('npm pack 必须只返回一个包');
  const p=json[0];
  if(p.name!==release.name||p.version!==release.version||p.filename!==release.tarball||!/^sha512-[A-Za-z0-9+/=]+$/.test(p.integrity??'')||!Array.isArray(p.files))throw Error('实际打包的包名、版本、文件名或完整性不符');
  const paths=p.files.map(f=>f.path);
  if(new Set(paths).size!==paths.length||paths.some(path=>typeof path!=='string'||!allowedRoot.test(path)||unsafePath.test(path)||path.split('/').some(x=>x==='..'||x==='.')||path.includes('\\')))throw Error('打包清单包含非预期文件或敏感路径');
  for(const path of requiredPaths)if(!paths.includes(path))throw Error('打包清单缺少必要文件：'+path);
  return {integrity:p.integrity,files:paths.length,tarball:release.tarball};
}
// Cross-check actual bytes and the embedded metadata, not only npm pack's
// report. The three jobs must validate exactly the same original tarball.
export async function validateArtifact(release,manifestPath){
  const checked=validatePack(release,await readJson(manifestPath));
  const path=resolve(dirname(manifestPath),release.tarball);
  const bytes=await readFile(path);
  if('sha512-'+createHash('sha512').update(bytes).digest('base64')!==checked.integrity)throw Error('实际 tgz 与 npm pack SHA512 不一致');
  function entry(name){
    return JSON.parse(execFileSync('tar',['-xOzf',path,'package/'+name],{encoding:'utf8',maxBuffer:1024*1024,timeout:15000}));
  }
  const embedded=entry('package.json'),build=entry('dist/build-info.json');
  validateIdentity(embedded);
  if(embedded.version!==release.version||build.version!==release.version||build.singleAgent!==true)throw Error('实际 tgz 内的包版本或构建版本与正式标签不一致');
  return checked;
}
class RegistryTemporaryError extends Error{}
async function readPublicRegistry(path,{fetchImpl=fetch,timeoutMs=20000}={}){
  let response;
  try{
    response=await fetchImpl(REGISTRY+path,{headers:{accept:'application/json','cache-control':'no-cache'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.ceil(timeoutMs)))});
  }catch{
    throw new RegistryTemporaryError('npm registry 网络查询暂不可用');
  }
  if(response.status===404)return null;
  if(response.status===408||response.status===429||response.status>=500&&response.status<=599)throw new RegistryTemporaryError('npm registry 暂不可用（HTTP '+response.status+'）');
  if(!response.ok)throw Error('发布后 npm registry 查询失败（HTTP '+response.status+'）');
  return response.json();
}
function verifyIntegrity(release,expectedIntegrity,meta){
  if(meta?.name!==release.name||meta?.version!==release.version||meta?.dist?.integrity!==expectedIntegrity)throw Error('npm 已返回版本，但与实际打包 SHA512 不一致，请人工核对');
}
export async function verifyPublished(release,expectedIntegrity,options={}){
  const meta=await readPublicRegistry('/'+PACKAGE+'/'+release.version,options);
  if(meta===null)return false;
  verifyIntegrity(release,expectedIntegrity,meta);
  return true;
}
// A promotion is allowed only for the verified, highest public stable release.
// Never move latest backwards, even when retrying an older finalization job.
export function planLatest(release,expectedIntegrity,metadata){
  if(!metadata||metadata.name!==PACKAGE||!metadata.versions||typeof metadata.versions!=='object'||Array.isArray(metadata.versions)||!metadata['dist-tags']||typeof metadata['dist-tags']!=='object'||Array.isArray(metadata['dist-tags']))throw Error('npm registry 元数据或 dist-tags 异常，禁止更新 latest');
  if(Object.keys(metadata.versions).some(v=>stable.test(v)&&compare(v,release.version)>0))throw Error('npm 已有更高正式版本，禁止回退 latest');
  const meta=metadata.versions[release.version];
  if(!meta)return false; // package-level metadata may lag the version endpoint
  verifyIntegrity(release,expectedIntegrity,meta);
  const latest=metadata['dist-tags'].latest;
  if(latest===release.version)return 'current';
  if(latest===undefined)return 'promote';
  if(typeof latest!=='string'||!stable.test(latest)||!metadata.versions[latest])throw Error('npm latest 当前值异常或不是正式版本，需人工核对');
  if(compare(latest,release.version)>0)throw Error('npm latest 指向更高版本，禁止回退');
  return 'promote';
}
export async function readLatestPlan(release,expectedIntegrity,options={}){
  const metadata=await readPublicRegistry('/'+PACKAGE,options);
  return metadata===null?false:planLatest(release,expectedIntegrity,metadata);
}
// Bounded, read-only polling. A pending version or transient HTTP/network
// failure is retryable; identity/integrity/authorization errors are not.
export async function waitForRegistry(probe,{waitMs=600000,intervalMs=15000,now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{}}={}){
  const deadline=now()+waitMs;
  let attempts=0,lastReason='版本仍在审核或 registry 未同步';
  while(now()<deadline){
    attempts++;
    try{
      const value=await probe(Math.min(20000,deadline-now()));
      if(value)return {status:'ready',value,attempts};
      lastReason='版本或 latest 仍在审核、同步';
    }catch(error){
      if(!(error instanceof RegistryTemporaryError))throw error;
      lastReason=error.message;
    }
    const remaining=deadline-now();
    if(remaining<=0)break;
    onRetry(attempts,lastReason);
    await sleep(Math.min(intervalMs,remaining));
  }
  return {status:'pending',attempts,lastReason};
}
async function requireRegistry(probe,description,waitMs=600000){
  const result=await waitForRegistry(probe,{waitMs,onRetry:(attempt,reason)=>console.error(`等待 ${description}（第 ${attempt} 次）：${reason}`)});
  if(result.status!=='ready')throw Error(`${description} 在等待窗口内尚未确认：${result.lastReason}。发布上传可能已经成功；请核对 npm 并仅重试收尾任务，不要重复发布或推送标签。`);
  return result.value;
}
async function readJson(path){return JSON.parse(await readFile(path,'utf8'));}
async function main([command,tag,manifest]){
  if(command==='reject-local-publish')throw Error('禁止直接 npm publish；正式发布必须由已授权的 Git 版本标签触发 GitHub Actions OIDC，参见 docs/RELEASE.md');
  if(command==='runtime'){validatePublishRuntime(process.version,tag);console.log('Node/npm 可信发布版本检查通过');return;}
  if(command==='runtime-dist-tag'){validateDistTagRuntime(process.version,tag);console.log('Node/npm OIDC dist-tag 版本检查通过');return;}
  if(!['next','plan','preflight','ci-preflight','prepare','validate','registry','pack','verify','plan-latest','plan-latest-now','verify-latest'].includes(command))throw Error('未知命令，支持 next / plan / preflight / ci-preflight / prepare / validate / registry / runtime / runtime-dist-tag / pack / verify / plan-latest / plan-latest-now / verify-latest');
  const pkg=await readJson(new URL('../package.json',import.meta.url));
  if(command==='next'){console.log(nextVersion(tag));return;}
  const lock=await readJson(new URL('../package-lock.json',import.meta.url));
  if(command==='plan'||command==='preflight'){
    const snapshot=gitSnapshot(),metadata=await registryMetadata();
    if(command==='plan'){console.log(planReleaseVersion(pkg,lock,snapshot.tags,metadata));return;}
    const checked=validatePreflight(tag,pkg,lock,snapshot.tags,metadata,snapshot);
    console.log('发布预检通过：v'+checked.version+'；仅检查，不创建标签、不发布。');return;
  }
  if(command==='ci-preflight'){
    validatePrepareContext(tag,process.env);
    const tags=git(['tag','--list','v*']).split('\n').filter(Boolean);
    const snapshot={
      head:git(['rev-parse','HEAD']),remoteHead:git(['rev-parse','refs/remotes/origin/master']),
      tagHead:git(['rev-parse','refs/tags/'+tag+'^{commit}']),clean:!git(['status','--porcelain']),
      notes:await readFile(new URL('../docs/CHANGELOG.md',import.meta.url),'utf8')
    };
    validateCiPreflight(tag,pkg,lock,tags,await registryMetadata(),snapshot);
    console.log('CI 发布预检通过：'+tag);return;
  }
  if(command==='prepare'){
    validatePrepareContext(tag,process.env);
    // Checkout must be the exact event tag; the workflow already checks
    // the master tip. Ref lookup is read-only, and never creates a tag.
    if(git(['rev-parse','HEAD'])!==git(['rev-parse','refs/tags/'+tag+'^{commit}']))throw Error('当前工作区不是正式标签指向的提交');
    validateTagHistory(tag,git(['tag','--list','v*']).split('\n').filter(Boolean));
    const prepared=prepareRelease(tag,pkg,lock);
    for(const [name,data] of [['package.json',prepared.pkg],['package-lock.json',prepared.lock]])await writeFile(new URL('../'+name,import.meta.url),JSON.stringify(data,null,2)+'\n');
    console.log('CI 打包版本已从 '+pkg.version+' 同步为 '+prepared.release.version+'；源码 Git 提交不修改');
    return;
  }
  const release=command==='validate'?validateRelease(tag,pkg,lock):releaseFromTag(tag,pkg,lock);
  if(command==='validate')console.log('打包版本与标签匹配：'+tag);
  else if(command==='registry'){await checkRegistry(release);console.log('npm 版本检查通过：'+release.version);}
  else if(command==='pack'){const checked=await validateArtifact(release,manifest);console.log('实际 tgz 版本与 SHA512 检查通过：'+checked.files+' files');}
  else if(['verify','plan-latest','plan-latest-now','verify-latest'].includes(command)){
    const checked=validatePack(release,await readJson(manifest));
    if(command==='verify'){
      await requireRegistry(timeoutMs=>verifyPublished(release,checked.integrity,{timeoutMs}),'npm 版本及完整性');
      console.log('已核对 npm 公共版本及包完整性：'+release.version);
    }else if(command==='plan-latest'){
      // stdout is consumed by the workflow; retry logs go to stderr.
      console.log(await requireRegistry(timeoutMs=>readLatestPlan(release,checked.integrity,{timeoutMs}),'npm 版本与 latest 状态'));
    }else if(command==='plan-latest-now'){
      const plan=await readLatestPlan(release,checked.integrity);
      if(!plan)throw Error('npm 元数据暂不可见，禁止更新 latest；请只重试收尾任务');
      console.log(plan);
    }else{
      await requireRegistry(async timeoutMs=>(await readLatestPlan(release,checked.integrity,{timeoutMs}))==='current','npm latest 指向新版本',180000);
      console.log('npm latest 已指向并核实：'+release.version);
    }
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
