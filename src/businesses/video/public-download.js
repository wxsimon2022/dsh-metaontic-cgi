import {lookup} from 'node:dns/promises';
import {get} from 'node:https';
import {validatePublicImageUrl,publicIpv4} from '../../providers/seedream/artifact.js';
export async function openPublicMedia(url,{signal,resolve=lookup,request=get}={}){
  const parsed=validatePublicImageUrl(url);
  signal?.throwIfAborted();
  const addresses=await new Promise((ok,no)=>{
    const cancel=()=>no(new Error('取件 DNS 查询取消或超时'));
    signal?.addEventListener('abort',cancel,{once:true});
    Promise.resolve().then(()=>resolve(parsed.hostname,{family:4,all:true})).then(ok,no).finally(()=>signal?.removeEventListener('abort',cancel)).catch(()=>{});
  });
  if(!Array.isArray(addresses)||!addresses.length||addresses.some(x=>!publicIpv4(x.address)))throw Error('禁止连接非公网视频取件地址');
  signal?.throwIfAborted();
  const address=addresses[0].address;
  return new Promise((ok,no)=>{
    const req=request(parsed,{signal,agent:false,family:4,autoSelectFamily:false,
      lookup:(_host,opts,done)=>opts?.all?done(null,[{address,family:4}]):done(null,address,4)},response=>{
      // https.get never follows redirects; do not forward an Authorization header.
      if(response.statusCode!==200){response.destroy();no(Error('视频取件失败；刷新原任务地址后重试'));return;}
      ok({ok:true,body:response,headers:{get:key=>response.headers[key.toLowerCase()]??null}});
    });
    req.on('error',()=>no(Error('视频取件连接失败')));
  });
}
