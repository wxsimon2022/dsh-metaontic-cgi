// One report per local session. Never dispatch tool names from the log
// outside the planning allowlist. No original text or identifiers in output.
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {sessionOwner} from '../src/businesses/video/store.js';
import {makeTools} from '../src/platform/dsh.js';
import {resolveConfig} from '../src/providers/seedance/config.js';

const allowed=/^cgi_director_(brief|draft_(open|outline|concepts|batch|patch|shot)|compile_draft)$/;
const parse=text=>{try{return JSON.parse(text);}catch{return null;}};
export async function replay(lines){
  const blocked=()=>{throw Error('offline');};
  const exec={agent:{session:{id:'local-replay',header:{agentPreset:'metaontic-cgi-director'}}}};
  // Reconstruct an already written snapshot, independent of the new-shot
  // gate. Re-evaluate it with the current full compiler and all quality gates.
  const archive=createDirectorDrafts();
  const drafts={...archive,open:(input,request,owner)=>archive.open(input,request,owner)};
  const tools=new Map(makeTools({}, {},{productionTools:true,drafts,clientFactory:blocked,getWebService:blocked,
    materials:{lookup:blocked,freeze:blocked},configSource:()=>resolveConfig({apiKey:'offline'},{}),
  }).filter(t=>allowed.test(t.name)).map(t=>[t.name,t]));
  const pending=new Map(),ids=new Map(),samples=[];
  let start,current;
  for await(const line of lines){
    const e=parse(line);
    if(!e)throw Error('invalid session');
    const {type,time,data:d}=e;
    if(type==='turn/start'||type==='user/message'&&d?.source?.kind==='user')start=time;
    if(type==='tool/call'&&allowed.test(d?.name)&&d.callId){
      pending.set(d.callId,{name:d.name,args:parse(d.arguments),time});
      continue;
    }
    if(type!=='tool/result')continue;
    const message=d?.message,call=pending.get(message?.toolCallId);
    if(!call)continue;
    pending.delete(message.toolCallId);
    const {name,args}=call;
    const text=message.content?.[0]?.text,old=parse(text);
    if(name==='cgi_director_brief'){
      current={start:start??call.time,observed:{calls:0,rejections:0,invalidOutputs:0,scriptMs:null,timelineMs:null,reviewMs:null},
        replay:{calls:0,rejections:0,invalidOutputs:0,exceptions:0,reviewable:0,skipped:0,codes:{}}};
      samples.push(current);
    }
    const draft=ids.get(args?.draftId);
    const sample=draft?.sample??current;
    if(!sample)continue;
    const {observed:a,replay:b}=sample;
    a.calls++;
    if(old?.committed===false&&old.status!=='retained')a.rejections++;
    if(message.isError&&/lossless JSON/.test(text))a.invalidOutputs++;
    const ms=time-sample.start;
    if(Number.isFinite(ms)&&ms>=0){
      const kind=d.meta?.metaonticCgiScript?.kind;
      if(kind==='outline'||kind==='timeline')a.scriptMs??=ms;
      if(kind==='timeline')a.timelineMs??=ms;
      if(name==='cgi_director_compile_draft'&&old?.quality?.readyForReview)a.reviewMs??=ms;
    }
    // Resuming an existing draft is not a new empty snapshot.
    if(name==='cgi_director_draft_open'&&ids.has(old?.draftId)){
      b.skipped++;continue;
    }
    if(name.startsWith('cgi_director_draft_')&&name!=='cgi_director_draft_open'&&old?.committed!==true){
      b.skipped++;continue;
    }
    if(!args||typeof args!=='object'||(!draft&&!['cgi_director_brief','cgi_director_draft_open'].includes(name))){
      b.skipped++;continue;
    }
    if(name==='cgi_director_brief'){
      if(!old?.request?.ratio||!old.request.durationSeconds){b.skipped++;continue;}
      // Reuse recorded choices instead of opening a popup.
      args.ratio=old.request.ratio;args.durationSeconds=old.request.durationSeconds;
      if(!old.request.origin)delete args.origin;
    }
    if(draft)args.draftId=draft.id;
    b.calls++;
    try{
      // The new-shot gate is intentionally absent when rebuilding an old
      // snapshot. Restore only the route recorded by the last pre-shot check.
      if(draft?.route&&(name==='cgi_director_draft_shot'||args.section==='shot')){
        archive.patch({draftId:draft.id,section:'visualDesign',fields:[
          {path:'creativeSelection.selectedRoute',text:draft.route}
        ]},sessionOwner(exec));
        delete draft.route;
      }
      const result=await tools.get(name).execute(args,exec);
      if(draft&&old?.committed&&old.conceptPreflight){
        const check=old.conceptPreflight;
        draft.route=check.ready&&typeof check.selectedRoute==='string'?check.selectedRoute:null;
      }
      const meta=tools.get(name).output?.presentationMeta?.(args,result)??{};
      const payload={result,meta};
      if(!isDeepStrictEqual(payload,JSON.parse(JSON.stringify(payload))))b.invalidOutputs++;
      if(name==='cgi_director_draft_open'&&old?.draftId&&result.draftId)
        ids.set(old.draftId,{id:result.draftId,sample});
      if(result.committed===false&&result.status!=='retained')b.rejections++;
      if(name==='cgi_director_compile_draft'&&result.quality?.readyForReview)b.reviewable++;
      for(const issue of result.quality?.issues??result.issues??[]){
        if(issue.severity!=='warning'&&/^[A-Z][A-Z0-9_]{1,60}$/.test(issue.code))
          b.codes[issue.code]=(b.codes[issue.code]??0)+1;
      }
    }catch{b.exceptions++;}
  }
  return samples.map(({observed,replay})=>({observed,replay}));
}
export function compareReports(before,after){
  const difference=key=>Number.isFinite(before?.[key])&&Number.isFinite(after?.[key])?after[key]-before[key]:null;
  return Object.fromEntries(['calls','rejections','invalidOutputs','scriptMs','timelineMs','reviewMs'].map(key=>[key,difference(key)]));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const files=process.argv.slice(2);
    let previous;
    for(const file of files.length?files:['-']){
      // DSH uses concatenated Zstandard frames. The native Node stream
      // can silently stop at the first frame on some supported runtimes.
      const decoder=/\.zst(d)?$/.test(file)?spawn('zstd',['-dc','--',file],{stdio:['ignore','pipe','ignore']}):null;
      const stream=decoder?.stdout??(file==='-'?process.stdin:createReadStream(file));
      const [report,[status]]=await Promise.all([replay(createInterface({input:stream,crlfDelay:Infinity})),
        decoder?once(decoder,'close'):Promise.resolve([0])]);
      if(status)throw Error('decode');
      for(const sample of report){
        console.log(JSON.stringify({...sample,...(previous?{delta:compareReports(previous,sample.observed)}:{})}));
        previous=sample.observed;
      }
      if(!report.length)console.log('[]');
    }
  }catch{console.error('无法读取会话，请传入 DSH JSONL 或解压后的标准输入。');process.exitCode=1;}
}
