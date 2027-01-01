import {versionChannel} from '../settings/constants.js';

export function versionLabel(status){
  const show=v=>v?'v'+v:'暂不可用';
  return '当前运行版本 '+show(status?.running)+' · 已安装版本 '+show(status?.installed);
}
export const restartHint='请在任务结束后重启 DSH，使已安装版本生效。';

function showNotice(status){
  const box=document.createElement('aside');
  box.setAttribute('role','status');
  box.style.cssText='position:fixed;right:16px;bottom:24px;z-index:10000;max-width:min(360px,85vw);padding:14px 16px;background:Canvas;color:CanvasText;border:1px solid #d69938;border-radius:12px;box-shadow:0 4px 18px #0002;font:14px/1.6 system-ui;white-space:pre-line';
  const close=document.createElement('button');
  close.type='button';
  close.textContent='知道了';
  close.style.cssText='display:block;margin:8px 0 0 auto;cursor:pointer;color:inherit';
  close.onclick=()=>box.remove();
  box.append('MetaOntic CGI 需要重启\n'+versionLabel(status)+'\n'+restartHint,close);
  document.body.append(box);
  return box;
}

export function versionMonitor(ctx){
  const listeners=new Set();
  let status=null,notice,announced,active=false,pending;
  async function check(){
    if(!active||pending||document.hidden)return;
    const controller=new AbortController();
    pending=controller;
    const timeout=setTimeout(()=>controller.abort(),8000);
    try{
      const rpc=ctx.get?.('connection')?.rpc;
      const result=await rpc?.call(versionChannel,'check',{},controller.signal);
      if(controller.signal.aborted)return;
      status=result?.ok?result.value:null;
      for(const listener of listeners)listener();
      if(!status?.installed||!status.running)return;
      const key=status.restartRequired?status.running+'/'+status.installed:null;
      if(key!==announced){
        notice?.remove();
        notice=key?showNotice(status):null;
        announced=key;
      }
    }catch{
      if(active&&status){
        status=null;
        for(const listener of listeners)listener();
      }
    }
    finally{clearTimeout(timeout);pending=null;}
  }
  return {
    snapshot:()=>status,
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
    start(){
      if(typeof document==='undefined')return;
      active=true;
      check();
      const timer=setInterval(check,60000);
      window.addEventListener('focus',check);
      return ()=>{
        active=false;
        pending?.abort();
        clearInterval(timer);
        window.removeEventListener('focus',check);
        notice?.remove();
      };
    },
    check,
  };
}
