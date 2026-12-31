// One active creative specification per real session. A single host question
// can carry both missing choices; cancelled replies never manufacture defaults.
const text=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const sameTurn=(a,b)=>Number.isSafeInteger(a)&&a===b;
const sameSubject=(a,b)=>a.subject===b.subject&&(!a.origin||!b.origin||a.origin===b.origin);
const FIELDS=['ratio','durationSeconds'];
const MODES=['auto','new','continue','reselect','reselect_duration','reselect_both'];
const interrupted=status=>Object.fromEntries(FIELDS.map(k=>[k,{status}]));
const maxSessions=64;

export function createBriefSelection(ask){
  const entries=new Map();
  async function resolve({owner,request,ratioOptions,durationOptions,durationSupported,startPopup,turn,mode='auto',exec,restored={}}){
    if(!MODES.includes(mode))throw Error('规格简报模式无效');
    if(exec?.signal?.aborted)return interrupted('cancelled');
    const target={subject:text(request.subject),origin:text(request.origin),goal:text(request.goal)};
    let record=entries.get(owner);
    const matched=record&&sameSubject(record.target,target);
    const explicitReset=!['auto','continue'].includes(mode);
    const retryReset=explicitReset&&matched&&(mode==='new'||record.mode===mode)&&(sameTurn(record.turn,turn)||!!record.pending);
    const reuse=matched&&(explicitReset?retryReset:mode==='continue'||sameTurn(record.turn,turn)||record.target.goal===target.goal);
    if(!reuse){
      const old=record;old?.pending?.controller.abort();
      // Reselecting one parameter must not unset the other confirmed parameter.
      const keep=matched&&mode==='reselect'?['durationSeconds']:matched&&mode==='reselect_duration'?['ratio']:[];
      const selections=Object.fromEntries(keep.filter(k=>old.selections[k]).map(k=>[k,old.selections[k]]));
      if(!old&&mode!=='new'){
        const restore=mode==='continue'?FIELDS:mode==='reselect'?['durationSeconds']:mode==='reselect_duration'?['ratio']:[];
        for(const k of restore)if(Object.hasOwn(restored,k))selections[k]={status:'user_stated',[k]:restored[k]};
      }
      record={target,turn,mode,selections,pending:null,revision:0};
      if(entries.size>=maxSessions&&!entries.has(owner)){
        const oldest=entries.keys().next().value;
        entries.get(oldest)?.pending?.controller.abort();entries.delete(oldest);
      }
      entries.set(owner,record);
    }else{
      record.turn=turn;
      record.target={...target,origin:target.origin||record.target.origin};
    }
    const supported=(k,value)=>k==='ratio'?ratioOptions.includes(value):durationSupported(value);
    const explicit=FIELDS.filter(k=>Object.hasOwn(request,k));
    const previous=new Set(Object.keys(record.selections));
    for(const k of explicit){
      if(record.selections[k]?.[k]!==request[k])record.revision++;
      record.selections[k]={status:supported(k,request[k])?'user_stated':'unsupported',[k]:request[k]};
    }
    // A new actual text choice supersedes a pending popup for that field;
    // a replacement popup can contain only the other still-missing field.
    if(record.pending&&explicit.some(k=>record.pending.fields.includes(k))){
      const obsolete=record.pending;record.pending=null;record.revision++;obsolete.controller.abort();
    }
    const revision=record.revision,joining=!!record.pending;
    const fields=FIELDS.filter(k=>!record.selections[k]);
    if(fields.length&&!record.pending){
      const controller=new AbortController();
      const signal=exec?.signal?AbortSignal.any([exec.signal,controller.signal]):controller.signal;
      const ticket={fields,controller,promise:null};
      record.pending=ticket;
      ticket.promise=(async()=>{
        let replies;
        try{replies=await ask({...exec,signal},{fields,ratioOptions,durationOptions,durationSupported,startPopup});}catch{replies=interrupted('unavailable');}
        if(entries.get(owner)===record&&record.pending===ticket)
          for(const k of fields)if(!record.selections[k])record.selections[k]=replies?.[k]??{status:'unavailable'};
      })();
    }
    const pending=record.pending;
    if(pending){
      await pending.promise;
      if(record.pending===pending)record.pending=null;
    }
    if(entries.get(owner)!==record||record.revision!==revision)return interrupted('superseded');
    if(exec?.signal?.aborted)return interrupted('cancelled');
    return Object.fromEntries(FIELDS.map(k=>{
      const value=record.selections[k]??{status:'unavailable'};
      const checked=Object.hasOwn(value,k)&&!supported(k,value[k])?{...value,status:'unsupported'}:value;
      return [k,!explicit.includes(k)&&(previous.has(k)||joining)?{...checked,reused:true}:checked];
    }));
  }
  return {resolve,clear(){for(const record of entries.values())record.pending?.controller.abort();entries.clear();}};
}
