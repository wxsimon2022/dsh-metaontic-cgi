// The active brief owns one real user's aspect ratio. Session wrappers and
// turn identities may change during the host dialog or subsequent clarification.
// No choices are taken from persisted historical video projects.
const text=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const sameTurn=(a,b)=>Number.isSafeInteger(a)&&a===b;
const sameSubject=(a,b)=>a.subject===b.subject&&(!a.origin||!b.origin||a.origin===b.origin);
const maxSessions=64;
export function createRatioSelection(ask){
  const entries=new Map();
  async function resolve({owner,request,options,turn,mode='auto',exec}){
    if(!['auto','new','continue','reselect'].includes(mode))throw Error('画幅简报模式无效');
    if(exec?.signal?.aborted)return {status:'cancelled'};
    const target={subject:text(request.subject),origin:text(request.origin),goal:text(request.goal)};
    let record=entries.get(owner);
    const matched=record&&sameSubject(record.target,target);
    const sameGoal=matched&&record.target.goal===target.goal;
    const sameHostTurn=matched&&sameTurn(record.turn,turn);
    // Explicit new/reselect begins a fresh choice, except retries of that very
    // choice in the same turn or while that choice is in flight. On hosts
    // without a turn ID, an explicit new/reselect after completion is a fresh
    // request; ordinary continuation still reuses the active selection.
    const explicitReset=mode==='new'||mode==='reselect';
    const retryReset=explicitReset&&matched&&(mode==='new'||record.mode===mode)&&(sameHostTurn||!!record.pending);
    const reuse=matched&&(explicitReset?retryReset:mode==='continue'||sameHostTurn||sameGoal);
    if(!reuse){
      // Never silently leave an earlier question active for a different brief.
      record?.controller?.abort();
      record={target,turn,mode,selection:null,pending:null,controller:null,revision:0};
      if(entries.size>=maxSessions&&!entries.has(owner)){
        const oldest=entries.keys().next().value;
        entries.get(oldest)?.controller?.abort();entries.delete(oldest);
      }
      entries.set(owner,record);
    }else{
      record.turn=turn;
      record.target={...target,origin:target.origin||record.target.origin};
    }
    const checked=selection=>{
      if(entries.get(owner)!==record)return {status:'superseded'};
      if(exec?.signal?.aborted)return {status:'cancelled'};
      if(selection?.ratio&&!options.includes(selection.ratio))return {...selection,status:'unsupported'};
      return selection;
    };
    if(request.ratio!==undefined){
      // A genuinely user-stated change takes precedence over the previous
      // answer, including an in-flight question. Unsupported values stay visible.
      record.revision++;
      record.selection={status:options.includes(request.ratio)?'user_stated':'unsupported',ratio:request.ratio};
      record.controller?.abort();
      return checked(record.selection);
    }
    if(record.selection)return checked({...record.selection,reused:true});
    const joining=!!record.pending,revision=record.revision;
    if(!record.pending){
      const controller=new AbortController();record.controller=controller;
      const signal=exec?.signal?AbortSignal.any([exec.signal,controller.signal]):controller.signal;
      record.pending=(async()=>{
        let reply;
        try{reply=await ask({...exec,signal},options);}catch{reply={status:'unavailable'};}
        // New explicit text can arrive while the dialog is pending.
        if(!record.selection&&entries.get(owner)===record)record.selection=reply??{status:'unavailable'};
        return record.selection??{status:'superseded'};
      })();
    }
    const pending=record.pending,result=await pending;
    if(record.pending===pending){record.pending=null;record.controller=null;}
    if(record.revision!==revision)return {status:'superseded'};
    return checked(joining?{...result,reused:true}:result);
  }
  return {resolve,clear(){for(const record of entries.values())record.controller?.abort();entries.clear();}};
}
