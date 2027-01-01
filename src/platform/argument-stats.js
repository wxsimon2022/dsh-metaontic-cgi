// Invalid JSON never reaches tool.execute. Inspect the host's retry events
// only on an explicit report. Never return failed payloads or error messages.
export function withArgumentStats(exec,report){
  const session=exec?.agent?.session;
  const unavailable={...report,hostRetries:{available:false}};
  if(typeof session?.readEvents!=='function')return unavailable;
  return Promise.resolve().then(()=>session.readEvents()).then(events=>{
    if(!Array.isArray(events))return unavailable;
    let invalidArguments=0,draftWrites=0;
    for(const event of events){
      if(event?.type!=='llm/retry')continue;
      const failure=event.data?.failure;
      if(failure?.code!=='INVALID_TOOL_ARGUMENTS'||typeof failure.message!=='string')continue;
      const match=/^Tool call "(cgi_[a-z0-9_]+)":/.exec(failure.message);
      if(!match)continue;
      invalidArguments++;
      if(/^cgi_director_draft_(outline|concepts|shot|batch|patch)$/.test(match[1]))draftWrites++;
    }
    return {...report,hostRetries:{available:true,invalidArguments,draftWrites,
      scope:'当前会话宿主记录的 CGI 参数无效重试次数，含草稿写入子集；不含未触发重试的失败。插件校验拒绝另见 phases.draft.rejected。'}};
  }).catch(()=>unavailable);
}
