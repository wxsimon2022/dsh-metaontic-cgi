import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {PLUGIN_PACKAGE,versionChannel} from '../settings/constants.js';

const manifest=new URL('../../package.json',import.meta.url);
function versionOf(text){
  const {name,version}=JSON.parse(text);
  return name===PLUGIN_PACKAGE&&typeof version==='string'&&/^\d+\.\d+\.\d+$/.test(version)?version:null;
}
// Capture once at module load. Re-mounting a cached module must not reset this value.
function initialVersion(){
  try{return versionOf(readFileSync(manifest,'utf8'));}catch{return null;}
}
const running=initialVersion();

export async function versionStatus(file=manifest){
  let installed=null;
  try{installed=versionOf(await readFile(file,'utf8'));}catch{/* Package replacement in progress. */}
  return {running,installed,restartRequired:Boolean(running&&installed&&running!==installed)};
}

export function registerVersionCheck(ctx){
  return ctx.inject(['connection','webServer'],scope=>{
    scope.connection.rpc.handle(versionChannel,async(method,_payload,_signal,peer)=>{
      if(peer?.principal?.kind!=='owner'||method!=='check')
        return {ok:false,error:{code:'version/invalid',message:'无法检查插件版本',details:{}}};
      return {ok:true,value:await versionStatus()};
    });
  });
}
