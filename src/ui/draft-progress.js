import {DRAFT_PROGRESS_KIND,progressText,scriptPreview,scriptRows} from '../shared/draft-progress.js';

function fromEvent(event){
  const d=event?.data,m=d?.message;
  if(event?.type!=='tool/result'||!Number.isSafeInteger(event.seq)||event.seq<0||
    !Number.isSafeInteger(d?.turn)||d.turn<0||m?.role!=='tool'||m.source?.kind!=='tool'||m.isError||d.isError)return null;
  const name=d.name??d.call?.name??m.source.name;
  if(name!==undefined&&!['cgi_director_draft_patch','cgi_director_draft_batch','cgi_director_compile_draft'].includes(name))return null;
  return progressText(d.meta?.metaonticCgiProgress);
}
export const progressDefinition={
  kind:DRAFT_PROGRESS_KIND,target:'chat',
  match(event){return fromEvent(event)?{id:'draft-progress:'+event.seq,role:'start'}:null;},
  start(_context,{event}){return {seq:event.seq,turn:event.data.turn,summary:fromEvent(event),script:scriptPreview(event.data.meta?.metaonticCgiScript)};},
  update(context){return context.state;},
  buildViewNode({key,id,state}){
    if(!progressText(state?.summary))return null;
    return {key,id,kind:DRAFT_PROGRESS_KIND,target:'chat',anchorSeq:state.seq,
      location:{kind:'session'},visibility:'visible',data:{turn:state.turn,summary:state.summary,script:scriptPreview(state.script)}};
  },
};
export function mountDraftProgress(scope,conversation,React){
  scope.effect(()=>conversation.events.register(progressDefinition),'metaontic-cgi: draft progress');
  scope.effect(()=>scope.slots.inject('conversation.chat.node',()=>scope.slots.register({
    name:'conversation.chat.node',key:DRAFT_PROGRESS_KIND
  },({node})=>{
    const text=progressText(node?.data?.summary);
    const script=scriptPreview(node?.data?.script);
    if(text&&script){
      const h=React.createElement;
      return h('section',{style:{borderLeft:'3px solid currentColor',padding:'6px 12px',overflowWrap:'anywhere'}},
        h('strong',null,script.durationSeconds+' 秒 · '+(script.kind==='timeline'?'分镜脚本草稿':'脚本初稿')),
        ...scriptRows(script).map(({label,text},i)=>h('div',{key:i,style:{marginTop:8}},
          h('strong',null,label+'　'),text)),
        h('small',{style:{display:'block',marginTop:8}},'创意示意，待校验和确认，尚未生成视频'));
    }
    return text?React.createElement('section',{role:'status',style:{borderLeft:'3px solid currentColor',padding:'4px 12px',overflowWrap:'anywhere'}},
      React.createElement('strong',null,'方案进度 · 尚未生成视频'),
      React.createElement('div',{style:{marginTop:4}},text)):null;
  })),'metaontic-cgi: draft progress card');
}
