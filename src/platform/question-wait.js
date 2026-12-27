// Leave time for the tool to return a recoverable result before DSH's 300s limit.
export async function waitForAnswer(service,payload,timeoutMs=270000){
  const controller=new AbortController();
  const signal=payload.signal?AbortSignal.any([payload.signal,controller.signal]):controller.signal;
  if(signal.aborted)return;
  let finish;
  const stopped=new Promise(resolve=>{finish=()=>resolve(undefined);});
  signal.addEventListener('abort',finish,{once:true});
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const reply=await Promise.race([stopped,service.ask({...payload,signal})]);
    return controller.signal.aborted?{timedOut:true}:signal.aborted?undefined:reply;
  }finally{
    clearTimeout(timer);
    signal.removeEventListener('abort',finish);
  }
}
