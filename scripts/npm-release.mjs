// Local version arithmetic and tag-only CI guards. Never edits versions/tags,
// reads a secret, or publishes. Actual publish is restricted to the CI job.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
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
export function validateRelease(tag,pkg,lock){
  if(typeof tag!=='string'||!tag.startsWith('v'))throw Error('仅允许 v主.次.修订 的正式发布标签');
  const version=tag.slice(1);
  parts(version);
  if(pkg?.name!==PACKAGE||pkg.private===true||pkg.repository?.url!==REPOSITORY||pkg.publishConfig?.access!=='public'||pkg.publishConfig?.registry!==REGISTRY+'/')throw Error('npm 包名、公开范围、仓库或发布 registry 与固定标识不一致');
  if(pkg.version!==version||lock?.version!==version||lock?.name!==PACKAGE||lock?.packages?.['']?.version!==version||lock?.packages?.['']?.name!==PACKAGE)throw Error('Git tag、package.json 和 package-lock.json 版本/名称不一致');
  return {name:PACKAGE,version,tarball:PACKAGE+'-'+version+'.tgz'};
}
function compare(a,b){
  const x=parts(a,false),y=parts(b,false);
  for(let i=0;i<3;i++){if(x[i]>y[i])return 1;if(x[i]<y[i])return -1;}
  return 0;
}
export function validateRegistryMetadata(release,metadata){
  if(!metadata||metadata.name!==PACKAGE||!metadata.versions||typeof metadata.versions!=='object'||Array.isArray(metadata.versions))throw Error('npm registry 元数据异常，停止发布');
  const versions=Object.keys(metadata.versions);
  if(versions.includes(release.version))throw Error('该 npm 版本已存在；禁止重复发布，请核对 registry');
  const stableVersions=versions.filter(v=>stable.test(v));
  if(stableVersions.some(v=>compare(v,release.version)>0))throw Error('npm 已有更高正式版本；禁止向后发布');
  // Development may have unpublished versions. Never require re-publishing
  // those versions just to catch up to the current source release.
  return {publishedVersions:versions.length};
}
export async function checkRegistry(release,{fetchImpl=fetch}={}){
  const response=await fetchImpl(REGISTRY+'/'+PACKAGE,{headers:{accept:'application/vnd.npm.install-v1+json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(response.status===404)return {firstPublishCandidate:true};
  if(!response.ok)throw Error('npm registry 查询失败（HTTP '+response.status+'），停止发布');
  return validateRegistryMetadata(release,await response.json());
}
// Long-term auth defaults to OIDC. Bootstrap is explicit and permitted only
// when the public registry has no package yet. No credential fallback.
export function publishAuthMode(value=''){
  if(value===''||value==='oidc')return 'oidc';
  if(value==='bootstrap')return 'bootstrap';
  throw Error('NPM_PUBLISH_AUTH 只允许 oidc（默认）或 bootstrap（仅首次发包）');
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
export function validateAuthRegistry(mode,registryResult){
  mode=publishAuthMode(mode);
  const first=registryResult?.firstPublishCandidate===true;
  const existing=Number.isSafeInteger(registryResult?.publishedVersions)&&registryResult.publishedVersions>=1;
  if(!first&&!existing)throw Error('无法确认 npm 包是否已存在，停止发布');
  if(mode==='bootstrap'&&!first)throw Error('该 npm 包已存在，bootstrap 禁止；请配置 Trusted Publisher 后使用默认 OIDC');
  if(mode==='oidc'&&first)throw Error('npm 尚无公开包，不能配置 Trusted Publisher；先进行一次明确授权的首次发布，再配置 OIDC');
  return mode;
}
const requiredPaths=['package.json','dist/index.js','dist/client.js','dist/settings/schema.js','dist/prompts/system-prompt.md','dist/presets/cgi-director.js','cordis.patch.yml','icon.svg','presets/icons/cgi-director.svg','locale/zh.json','README.md','plugin-detail.md','docs/RELEASE.md','THIRD_PARTY_NOTICES.md'];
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
  if(command==='auth'){console.log(publishAuthMode(tag));return;}
  if(command==='runtime'){validatePublishRuntime(process.version,tag);console.log('Node/npm 可信发布版本检查通过');return;}
  if(command==='runtime-dist-tag'){validateDistTagRuntime(process.version,tag);console.log('Node/npm OIDC dist-tag 版本检查通过');return;}
  const pkg=await readJson(new URL('../package.json',import.meta.url));
  if(command==='next'){console.log(nextVersion(pkg.version));return;}
  const lock=await readJson(new URL('../package-lock.json',import.meta.url)),release=validateRelease(tag,pkg,lock);
  if(command==='validate')console.log('标签与包版本匹配：'+tag);
  else if(command==='registry'){await checkRegistry(release);console.log('npm 版本检查通过：'+release.version);}
  else if(command==='registry-auth'){const mode=publishAuthMode(manifest);validateAuthRegistry(mode,await checkRegistry(release));console.log('发布认证模式与 registry 状态匹配：'+mode);}
  else if(command==='pack'){const checked=validatePack(release,await readJson(manifest));console.log('打包文件检查通过：'+checked.files+' files');}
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
  }else throw Error('未知命令，支持 next / validate / registry / registry-auth / auth / runtime / runtime-dist-tag / pack / verify / plan-latest / plan-latest-now / verify-latest');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
