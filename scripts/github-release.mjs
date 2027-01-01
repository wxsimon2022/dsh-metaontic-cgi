// Publish only the artifact already verified on npm. No package build or tag mutation.
import {setTimeout as sleep} from 'node:timers/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile,appendFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {releaseFromTag,validateTagHistory,validateArtifact,readLatestPlan} from './npm-release.mjs';

const repo='wxsimon2022/dsh-metaontic-cgi';
const url='https://github.com/'+repo+'/releases';
const alias='dsh-metaontic-cgi.tgz';
const sha256=data=>createHash('sha256').update(data).digest('hex');
const run=(bin,args,input)=>execFileSync(bin,args,{input,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024}).trim();
const git=(...args)=>run('git',args);


export function releaseAssets(filename,bytes){
  const files=new Map([[filename,bytes],[alias,bytes]]);
  const sums=[...files].map(([name,data])=>sha256(data)+'  '+name+'\n').join('');
  files.set('SHA256SUMS',Buffer.from(sums));
  return files;
}
function bullets(md){
  const pending=md.split(/^## 待发布[ \t]*\r?$/m)[1]?.split(/^## /m)[0]??'';
  return pending.split(/\r?\n/).filter(line=>/^-\s+\S/.test(line));
}
export function releaseNotes(tag,current,previous){
  const old=new Set(bullets(previous));
  const changes=bullets(current).filter(line=>!old.has(line));
  const base=url+'/download/'+tag+'/';
  return ['## 更新说明','',...(changes.length?changes:['- 详细变更请查看本版提交记录。']),'',
    '[下载本版安装包]('+base+'dsh-metaontic-cgi-'+tag.slice(1)+'.tgz) · [校验文件]('+base+'SHA256SUMS) · [始终下载最新版]('+url+'/latest/download/'+alias+')',
    '','两个安装包内容相同，任选其一即可。下载后请核对 SHA256SUMS 中对应文件名的摘要。'].join('\n');
}

const root='/repos/'+repo;
const releases=root+'/releases';
async function github(path,{method='GET',body}={}){
  const binary=Buffer.isBuffer(body);
  const host=binary?'https://uploads.github.com':'https://api.github.com';
  const response=await fetch(host+path,{
    method,redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json',
      'User-Agent':'metaontic-cgi-release','Content-Type':binary?'application/octet-stream':'application/json'},
    body:binary?body:JSON.stringify(body)
  });
  if(!response.ok)throw Object.assign(Error('GitHub '+method+' '+path+' HTTP '+response.status),{status:response.status});
  return response.json();
}

// Only retry reads. A delayed list, attachment index or latest pointer must
// never trigger a second create, upload or publish request.
async function observe(read,ready,wait,label){
  for(const delay of [0,1000,2000,4000,8000,15000]){
    if(delay)await wait(delay);
    try{
      const value=await read();
      if(ready(value))return value;
    }catch(error){
      if(error.status!==404&&!(error.status>=500))throw error;
    }
  }
  throw Error(label+' 未在等待期内同步，请仅重跑 GitHub Release 任务');
}
export async function publishAssets({tag,notes,files,tagObject,call=github,wait=sleep}){
  const title='MetaOntic CGI '+tag;
  const verifyTag=async()=>{
    const ref=await call(root+'/git/ref/tags/'+tag);
    if(!tagObject||ref.object?.sha!==tagObject)throw Error('远端标签与检出提交不符，停止发行');
  };
  const validate=r=>{
    if(!Number.isSafeInteger(r?.id)||r.id<1||r.tag_name!==tag||r.name!==title||r.prerelease!==false||
       typeof r.draft!=='boolean'||r.body?.replaceAll('\r\n','\n').trim()!==notes||!Array.isArray(r.assets))
      throw Error('已有发行版与本次标签或说明不符，停止操作');
    return r;
  };
  await verifyTag();
  let release;
  for(let page=1;;page++){
    const rows=await call(releases+'?per_page=100&page='+page);
    if(!Array.isArray(rows))throw Error('无法核对发行版列表');
    for(const row of rows){
      if(row.tag_name!==tag)continue;
      if(release)throw Error('同一标签存在多个发行版，请核对');
      release=validate(row);
    }
    if(rows.length<100)break;
  }
  if(!release){
    // Use the create response itself, not a potentially stale list by tag.
    release=validate(await call(releases,{method:'POST',body:{tag_name:tag,name:title,body:notes,draft:true,prerelease:false}}));
    if(!release.draft)throw Error('创建结果不是发行版草稿');
  }
  const path=releases+'/'+release.id;
  const check=r=>{
    if(r?.id!==release.id)throw Error('发行版身份发生变化');
    validate(r);
    const missing=new Set(files.keys());
    for(const asset of r.assets){
      if(!missing.delete(asset.name)||asset.state!=='uploaded'||asset.digest!=='sha256:'+sha256(files.get(asset.name)))
        throw Error('发行版附件或 SHA256 不匹配，拒绝覆盖');
    }
    return [...missing];
  };
  const missing=check(release);
  if(release.draft){
    for(const name of missing)
      await call(path+'/assets?name='+encodeURIComponent(name),{method:'POST',body:files.get(name)});
    await observe(()=>call(path),r=>{
      if(!r.draft)throw Error('发行版草稿状态改变');
      return check(r).length===0;
    },wait,'草稿附件');
    await verifyTag();
    const published=await call(path,{method:'PATCH',body:{draft:false,make_latest:'true'}});
    if(published.id!==release.id||published.draft||published.tag_name!==tag)throw Error('公开发行版身份或状态异常');
  }else if(missing.length)throw Error('已公开发行版缺少附件，拒绝修改');
  await observe(()=>call(releases+'/latest'),r=>{
    if(r.id!==release.id&&r.tag_name!==tag)return false;
    return !check(r).length&&!r.draft;
  },wait,'最新版下载入口');
}

async function main(){
  const {GITHUB_ACTIONS,GITHUB_REPOSITORY,GITHUB_REF_TYPE,GITHUB_REF_NAME:tag,GITHUB_SHA,GITHUB_STEP_SUMMARY}=process.env;
  if(GITHUB_ACTIONS!=='true'||GITHUB_REPOSITORY!==repo||GITHUB_REF_TYPE!=='tag'||!process.env.GH_TOKEN)
    throw Error('只允许在正式标签工作流中发布');
  const manifest=resolve(process.argv[2]),dir=dirname(manifest);
  const json=async file=>JSON.parse(await readFile(file,'utf8'));
  const release=releaseFromTag(tag,await json('package.json'),await json('package-lock.json'));
  const tags=git('tag','--sort=-version:refname','--list','v*').split('\n');
  validateTagHistory(tag,tags);
  if(git('rev-parse',tag+'^{commit}')!==GITHUB_SHA||git('rev-parse','HEAD')!==GITHUB_SHA)
    throw Error('标签和检出提交不符');
  const checked=await validateArtifact(release,manifest);
  if(await readLatestPlan(release,checked.integrity)!=='current')throw Error('npm latest 已变化，停止发行');
  const previous=tags.find(t=>t!==tag&&/^v\d+\.\d+\.\d+$/.test(t));
  const notes=releaseNotes(tag,await readFile('docs/CHANGELOG.md','utf8'),previous?git('show',previous+':docs/CHANGELOG.md'):'');
  const files=releaseAssets(release.tarball,await readFile(resolve(dir,release.tarball)));
  for(const [name,data] of files)if(name!==release.tarball)await writeFile(resolve(dir,name),data);
  await publishAssets({tag,notes,files,tagObject:git('rev-parse','refs/tags/'+tag)});
  await appendFile(GITHUB_STEP_SUMMARY,'## [发行版 '+tag+']('+url+'/tag/'+tag+')\n\n[下载最新版]('+url+'/latest/download/'+alias+')\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
