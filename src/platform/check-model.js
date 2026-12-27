import {resolveConfig} from '../providers/seedance/config.js';
import {MODEL_CHECK_PATH,providers,normalizeKey} from '../settings/constants.js';

export async function checkModel(host, draft, request=fetch, env=process.env){
  if(!providers.includes(draft?.provider)||['key','model','modelFamily'].some(k=>typeof draft[k]!=='string'))return 'config';
  const {provider,model,modelFamily,key}=draft;
  let config;
  try{
    const current=host.provider;
    const stored=typeof current?.get==='function'?current.get():current?.value??current;
    if(!normalizeKey(key)&&provider!==(stored||env.METAONTIC_FILM_PROVIDER||'metaontic'))return 'config';
    // Resolve the proposed settings with the same environment and credential binding as generation.
    config=resolveConfig({...host,provider,model,modelFamily,...(key?{apiKey:key,credentialProvider:provider}:{})},env);
  }catch{return 'config';}
  if(!config.configured)return 'key';
  const {route,apiKey}=config;
  const path=provider==='ark'?'/api/v3/models':'/v1/models';
  try{
    const response=await request(route.origin+path,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+apiKey,Accept:'application/json'},
    });
    if(response.status===401||response.status===403)return 'auth';
    if(!response.ok)return 'unavailable';
    const body=await response.json();
    if(!Array.isArray(body?.data))return 'unavailable';
    return body.data.some(item=>item?.id===route.model)?'ok':'missing';
  }catch{return 'unavailable';}
}

export function registerModelCheck(ctx,config){
  return ctx.inject(['webServer','connection'],web=>{
    if(!web.webServer)return;
    return web.webServer.register({
      kind:'exact',path:MODEL_CHECK_PATH,auth:'required',
      async handler(req,res,peer){
        const reply=(status,result)=>{
          res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
          res.end(JSON.stringify({result}));
        };
        try{
          if(peer?peer.signal.aborted:web.connection.requestRejection(req)!=null)return reply(403,'host');
          if(req.method!=='POST'||req.headers['content-type']!=='application/json')return reply(400,'host');
          const chunks=[];
          let size=0;
          for await(const chunk of req){
            size+=chunk.length;
            if(size>16384)return reply(413,'config');
            chunks.push(chunk);
          }
          const draft=JSON.parse(Buffer.concat(chunks).toString());
          return reply(200,await checkModel(config,draft));
        }catch{return reply(400,'host');}
      },
    });
  });
}
