import {isIPv4} from 'node:net';
import {lookup} from 'node:dns/promises';
import {get} from 'node:https';
import {validatePublicImageUrl,publicIpv4} from '../../providers/seedream/artifact.js';
// A local proxy can map the official signed TOS endpoint into the
// benchmarking range. Never relax generic URL, IP or redirect checks.
function proxyArtifact(url,addresses){
  const q=url.searchParams;
  return url.hostname==='ark-acg-cn-beijing.tos-cn-beijing.volces.com'&&
    /^\/doubao-seedance-[a-z0-9-]+\/[a-z0-9_-]+\.mp4$/i.test(url.pathname)&&
    q.get('X-Tos-Algorithm')==='TOS4-HMAC-SHA256'&&q.get('X-Tos-SignedHeaders')==='host'&&
    /^[a-f0-9]{64}$/i.test(q.get('X-Tos-Signature'))&&!!q.get('X-Tos-Credential')&&
    /^\d{8}T\d{6}Z$/.test(q.get('X-Tos-Date'))&&Number(q.get('X-Tos-Expires'))>0&&
    addresses.every(x=>isIPv4(x.address)&&/^198\.1[89]\.\d{1,3}\.\d{1,3}$/.test(x.address));
}
export async function openPublicMedia(url,{signal,resolve=lookup,request=get}={}){
  const parsed=validatePublicImageUrl(url);
  signal?.throwIfAborted();
  const addresses=await new Promise((ok,no)=>{
    const cancel=()=>no(new Error('取件 DNS 查询取消或超时'));
    signal?.addEventListener('abort',cancel,{once:true});
    Promise.resolve().then(()=>resolve(parsed.hostname,{family:4,all:true})).then(ok,no).finally(()=>signal?.removeEventListener('abort',cancel)).catch(()=>{});
  });
  if(!Array.isArray(addresses)||!addresses.length||addresses.some(x=>!publicIpv4(x.address))&&!proxyArtifact(parsed,addresses))throw Object.assign(Error('禁止连接非公网视频取件地址'),{code:'MEDIA_NON_PUBLIC'});
  signal?.throwIfAborted();
  const address=addresses[0].address;
  return new Promise((ok,no)=>{
    const req=request(parsed,{signal,agent:false,rejectUnauthorized:true,servername:parsed.hostname,family:4,autoSelectFamily:false,
      lookup:(_host,opts,done)=>opts?.all?done(null,[{address,family:4}]):done(null,address,4)},response=>{
      // https.get never follows redirects; do not forward an Authorization header.
      if(response.statusCode!==200){response.destroy();no(Object.assign(Error('视频取件失败；刷新原任务地址后重试'),{code:'MEDIA_HTTP',status:response.statusCode}));return;}
      ok({ok:true,body:response,headers:{get:key=>response.headers[key.toLowerCase()]??null}});
    });
    req.on('error',()=>no(Object.assign(Error('视频取件连接失败'),{code:'MEDIA_CONNECTION'})));
  });
}
