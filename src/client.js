import {PLUGIN_PACKAGE,PLUGIN_ID,DEFAULT_MODEL} from './settings/constants.js';
import {viewOf,draftOf,editProvider,persistForm} from './settings/form.js';

window.__ModuleLoader__.load({
  id:PLUGIN_PACKAGE,
  factory:require=>{
    const React=require('react'), h=React.createElement;
    const field={display:'grid',gap:6,minWidth:0};
    const border='1px solid color-mix(in srgb,currentColor 16%,transparent)';
    const input={width:'100%',minWidth:0,boxSizing:'border-box',padding:'9px 12px',minHeight:38,border,borderRadius:8,background:'transparent',color:'inherit',font:'inherit'};
    const button={...input,width:'auto',cursor:'pointer',padding:'8px 16px'};
    const note={fontSize:12,opacity:.75,lineHeight:1.55,overflowWrap:'anywhere'};
    const row={display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'};
    const divider={borderTop:border,paddingTop:14};
    const channel=provider=>provider==='ark'?'火山方舟直连':'MetaOntic AI';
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
        const [status,setStatus]=React.useState(null);
        const [busy,setBusy]=React.useState(false);
        const saving=React.useRef(false);
        const uid=React.useId();
        React.useEffect(()=>{if(!dirty&&!saving.current)setDraft(draftOf(snapshot));},[snapshot,dirty]);
        const edit=(field,value)=>{setStatus(null);setDirty(true);setDraft(old=>({...old,[field]:value}));};
        const reset=()=>{setDraft(draftOf(form.getSnapshot()));setDirty(false);setStatus(null);};
        async function save(event){
          event.preventDefault();
          if(saving.current||!dirty||snapshot?.status!=='ready'||snapshot.writable===false||snapshot.revision==null)return;
          saving.current=true;setBusy(true);setStatus(null);
          try{
            const changed=await persistForm(form,draft);
            setDraft(draftOf(form.getSnapshot()));setDirty(false);
            setStatus({kind:'success',text:changed?'配置已保存':'没有需要保存的改动'});
          }catch(error){setStatus({kind:'error',text:error.message});}
          finally{saving.current=false;setBusy(false);}
        }
        const keyState=view.storedKey?'已保存密钥':view.credentialProvider?'已清除密钥':'未保存密钥';
        if(props?.view==='summary')return h('span',null,channel(view.provider)+' · '+keyState);
        const ready=snapshot?.status==='ready'&&snapshot.writable!==false&&snapshot.revision!=null;
        const switched=draft.provider!==view.provider;
        const disabled=!ready||busy;
        const hasStoredKey=!switched&&view.storedKey;
        const defaultModel=draft.provider==='metaontic'&&!draft.model;
        const badge=draft.clear?'待清除':switched?'需要新密钥':draft.key?'待保存':keyState;
        const labeled=(name,label,control,help)=>h('div',{style:field},
          h('label',{htmlFor:uid+name,style:{fontSize:13,fontWeight:600}},label),
          control,help?h('span',{id:uid+name+'-help',style:note},help):null);
        return h('form',{onSubmit:save,'aria-label':'视频服务配置','aria-busy':busy,style:{display:'grid',gap:16,maxWidth:560,width:'100%',boxSizing:'border-box',padding:'8px 0'}},
          h('div',{style:{...row,alignItems:'flex-start'}},
            h('div',{style:{display:'grid',gap:4,minWidth:0}},
              h('strong',{style:{fontSize:15}},channel(draft.provider)),
              h('span',{style:note},defaultModel?'默认 Seedance 2.0 mini（支持环境覆盖）':draft.model||'尚未填写模型')),
            h('span',{style:{...note,opacity:1,border,borderRadius:20,padding:'3px 9px',flexShrink:0}},badge)),
          labeled('key','API 密钥',h('input',{id:uid+'key',type:'password',autoComplete:'new-password',spellCheck:false,style:input,value:draft.key,
            'aria-describedby':uid+'key-help',disabled:disabled||draft.clear,
            placeholder:hasStoredKey?'留空保持原密钥':'请输入 API 密钥',onChange:e=>edit('key',e.target.value)}),
            switched?'切换渠道需要该渠道的新密钥。':hasStoredKey?'如需更换，输入新密钥后保存。':view.credentialProvider?'密钥已显式清除，不继承环境密钥。':'也可通过 DSH 进程环境变量配置。'),
          hasStoredKey?h('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12}},
            h('input',{type:'checkbox',checked:draft.clear,disabled:disabled||!!draft.key,onChange:e=>edit('clear',e.target.checked)}),'清除已保存的密钥（不回退环境配置）'):null,
          h('div',{style:{...divider,display:'grid',gap:12}},
            h('button',{type:'button',style:{...row,width:'100%',padding:'2px 0',border:0,background:'transparent',color:'inherit',font:'inherit',fontSize:13,fontWeight:600,cursor:'pointer'},onClick:()=>setAdvanced(x=>!x),'aria-expanded':advanced,'aria-controls':uid+'advanced'},
              '高级设置',h('span',{'aria-hidden':true,style:{fontSize:16}},advanced?'⌃':'⌄')),
            advanced?h('section',{id:uid+'advanced','aria-label':'高级设置',style:{display:'grid',gap:14,padding:12,borderRadius:8,border}},
              labeled('provider','服务渠道',h('select',{id:uid+'provider',value:draft.provider,style:input,disabled,onChange:e=>{setStatus(null);setDirty(true);setDraft(old=>editProvider(old,e.target.value));}},
                h('option',{value:'metaontic'},'MetaOntic AI（默认）'),h('option',{value:'ark'},'火山方舟直连'))),
              labeled('model','模型 ID',h('input',{id:uid+'model',style:input,value:draft.model,disabled,'aria-describedby':uid+'model-help',placeholder:draft.provider==='metaontic'?DEFAULT_MODEL:'实际模型 ID 或 ep- 接入点',onChange:e=>edit('model',e.target.value)}),
                draft.provider==='metaontic'?'留空使用环境配置或默认模型。':'必须填写实际可用的模型 ID 或接入点。'),
              labeled('family','模型系列',h('select',{id:uid+'family',style:input,value:draft.modelFamily,disabled,'aria-describedby':uid+'family-help',onChange:e=>edit('modelFamily',e.target.value)},
                h('option',{value:''},'自动识别'),h('option',{value:'seedance-2.0'},'Seedance 2.0'),h('option',{value:'seedance-2.5'},'Seedance 2.5')),'ep- 接入点需要明确系列。')):null),
          !ready?h('span',{role:'status',style:note},snapshot?.writable===false?'当前配置只读':'等待宿主配置就绪'):null,
          h('div',{style:{...divider,...row,justifyContent:'flex-start'}},
            h('button',{type:'submit',disabled:disabled||!dirty,style:{...button,background:'color-mix(in srgb,currentColor 10%,transparent)',fontWeight:600,opacity:(disabled||!dirty)?0.5:1,cursor:disabled||!dirty?'default':'pointer'}},busy?'保存中…':'保存配置'),
            dirty?h('button',{type:'button',disabled:busy,style:button,onClick:reset},'取消改动'):null,
            status?h('span',{role:status.kind==='error'?'alert':'status',style:note},status.text):null));
      }
      ctx.effect(()=>ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:PLUGIN_PACKAGE},Page)),PLUGIN_ID+': configuration');
    }};
  },
});
