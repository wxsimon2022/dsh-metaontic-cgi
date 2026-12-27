import {PLUGIN_PACKAGE,PLUGIN_ID,DEFAULT_MODEL} from './settings/constants.js';
import {viewOf,draftOf,editProvider,persistForm} from './settings/form.js';

window.__ModuleLoader__.load({
  id:PLUGIN_PACKAGE,
  factory:require=>{
    const React=require('react'), h=React.createElement;
    const field={display:'grid',gap:6,minWidth:0};
    const input={width:'100%',boxSizing:'border-box',padding:'9px 10px',border:'1px solid color-mix(in srgb,currentColor 22%,transparent)',borderRadius:6,background:'transparent',color:'inherit',font:'inherit'};
    const button={...input,width:'auto',cursor:'pointer'};
    const note={fontSize:12,opacity:.72,lineHeight:1.65};
    return {inject:['slots','configForms'],apply(ctx){
      const form=ctx.configForms.get(PLUGIN_ID);
      function Page(props){
        const subscribe=React.useCallback(listener=>form.subscribe(listener),[form]);
        const getSnapshot=React.useCallback(()=>form.getSnapshot(),[form]);
        const snapshot=React.useSyncExternalStore(subscribe,getSnapshot,getSnapshot);
        const view=viewOf(snapshot);
        const [draft,setDraft]=React.useState(()=>draftOf(snapshot));
        const [advanced,setAdvanced]=React.useState(()=>view.provider==='ark');
        const [dirty,setDirty]=React.useState(false);
        const [status,setStatus]=React.useState('');
        const [busy,setBusy]=React.useState(false);
        const saving=React.useRef(false);
        const uid=React.useId();
        React.useEffect(()=>{if(!dirty&&!saving.current)setDraft(draftOf(snapshot));},[snapshot,dirty]);
        const edit=(field,value)=>{setStatus('');setDirty(true);setDraft(old=>({...old,[field]:value}));};
        const reset=()=>{setDraft(draftOf(form.getSnapshot()));setDirty(false);setStatus('');};
        async function save(event){
          event.preventDefault();
          if(saving.current)return;
          saving.current=true;setBusy(true);setStatus('');
          try{
            const changed=await persistForm(form,draft);
            setDraft(draftOf(form.getSnapshot()));setDirty(false);setStatus(changed?'已保存 · 下次制作读取新配置':'没有需要保存的改动');
          }catch(error){setStatus(error.message);}
          finally{saving.current=false;setBusy(false);}
        }
        if(props?.view==='summary')return h('span',null,view.provider==='ark'?'火山方舟 · '+(view.model||'未填写模型'):'MetaOntic AI · '+(view.storedKey?'已保存密钥':'未保存密钥'));
        const ready=snapshot?.status==='ready'&&snapshot.writable!==false&&snapshot.revision!=null;
        const switched=draft.provider!==view.provider;
        const disabled=!ready||busy;
        const labeled=(name,label,control,help)=>h('label',{style:field,htmlFor:uid+name},h('span',null,label),control,help?h('span',{style:note},help):null);
        return h('form',{onSubmit:save,style:{display:'grid',gap:16,maxWidth:620,padding:'12px 0'}},
          h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}},h('strong',null,'视频服务'),h('span',{style:note},draft.provider==='ark'?'火山方舟直连':'MetaOntic AI')),
          labeled('key','API 密钥',h('input',{id:uid+'key',type:'password',autoComplete:'new-password',spellCheck:false,style:input,value:draft.key,disabled:disabled||draft.clear,placeholder:!switched&&view.storedKey?'已保存，留空保持原密钥':'输入当前渠道 API 密钥',onChange:e=>edit('key',e.target.value)}),
            switched?'切换渠道必须输入新密钥，不会复用旧渠道密钥。':view.storedKey?'密钥不会显示在设置页面。':'未在宿主保存密钥；也可通过 DSH 进程环境变量配置。'),
          !switched&&(view.storedKey||view.credentialProvider)?h('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:13}},h('input',{type:'checkbox',checked:draft.clear,disabled:disabled||!!draft.key,onChange:e=>edit('clear',e.target.checked)}),'清除保存的密钥（不回退环境密钥）'):null,
          h('button',{type:'button',style:{...button,justifySelf:'start'},onClick:()=>setAdvanced(x=>!x),'aria-expanded':advanced},advanced?'收起高级设置':'高级设置'),
          advanced?h('section',{style:{display:'grid',gap:12,padding:12,borderRadius:8,border:'1px solid color-mix(in srgb,currentColor 15%,transparent)'}},
            labeled('provider','渠道',h('select',{id:uid+'provider',value:draft.provider,style:input,disabled,onChange:e=>{setStatus('');setDirty(true);setDraft(old=>editProvider(old,e.target.value));}},h('option',{value:'metaontic'},'MetaOntic AI（默认）'),h('option',{value:'ark'},'火山方舟直连'))),
            labeled('model','模型 ID',h('input',{id:uid+'model',style:input,value:draft.model,disabled,placeholder:draft.provider==='metaontic'?DEFAULT_MODEL:'填写实际模型 ID 或 ep- 接入点',onChange:e=>edit('model',e.target.value)}),draft.provider==='metaontic'?'默认 Seedance 2.0 mini；为空时继承环境/默认值。':'必须填写实际可用的模型 ID 或接入点。'),
            labeled('family','模型系列',h('select',{id:uid+'family',style:input,value:draft.modelFamily,disabled,onChange:e=>edit('modelFamily',e.target.value)},h('option',{value:''},'自动识别'),h('option',{value:'seedance-2.0'},'Seedance 2.0'),h('option',{value:'seedance-2.5'},'Seedance 2.5')),'ep- 接入点需要明确系列。'),
          ):null,
          !ready?h('span',{role:'status',style:note},snapshot?.writable===false?'配置只读':'等待宿主配置就绪'):null,
          h('div',{style:{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}},
            h('button',{type:'submit',disabled:disabled||!dirty,style:{...button,fontWeight:600,opacity:(disabled||!dirty)?0.5:1}},busy?'保存中…':'保存配置'),
            h('button',{type:'button',disabled:busy||!dirty,style:button,onClick:reset},'取消改动'),
            h('span',{role:'status',style:note},status)),
          h('span',{style:note},'设置保存到 DSH 宿主配置；不发送生成请求。密钥不会写入对话、项目或 Git。'));
      }
      ctx.effect(()=>ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:PLUGIN_PACKAGE},Page)),PLUGIN_ID+': configuration');
    }};
  },
});
