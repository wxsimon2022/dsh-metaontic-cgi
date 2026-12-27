import {PLUGIN_PACKAGE,PLUGIN_ID,DEFAULT_MODEL} from './settings/constants.js';
import {viewOf,draftOf,editProvider,persistForm} from './settings/form.js';

window.__ModuleLoader__.load({
  id:PLUGIN_PACKAGE,
  factory:require=>{
    const React=require('react'), h=React.createElement;
    const styles=`
      .mf-settings {
        --line:color-mix(in srgb,currentColor 16%,transparent);
        --soft:color-mix(in srgb,currentColor 4%,transparent);
        --accent:#3265cd;
        display:grid; grid-template-columns:1fr auto; align-items:center; gap:16px 8px;
        width:100%; min-width:0; container-type:inline-size;
        border:1px solid var(--line); border-radius:16px;
        padding:0 0 16px; font-size:13px; line-height:1.5; overflow-wrap:anywhere;
      }
      .mf-settings, .mf-settings * { box-sizing:border-box; min-width:0 }
      .mf-settings .mf-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
      .mf-settings > * { grid-column:1/-1; margin-inline:20px }
      .mf-settings .mf-header {
        display:flex; gap:14px; align-items:center; padding:20px; margin:0;
        background:linear-gradient(105deg,rgba(80,115,245,.10),rgba(124,101,242,.045));
        border-radius:15px 15px 0 0; position:relative; overflow:hidden;
      }
      .mf-settings .mf-wave { position:absolute; right:0; height:100%; width:40%; pointer-events:none }
      .mf-settings .mf-info { display:grid; gap:3px; max-width:55%; position:relative }
      .mf-settings .mf-icon { display:grid; place-items:center; width:44px; height:44px; flex:none;
        border-radius:13px; color:white; background:linear-gradient(140deg,#5088ff,#5046d8);
        box-shadow:0 3px 9px #486ae42b,inset 0 1px 1px #ffffff55 }
      .mf-settings .mf-badge { display:inline-flex; align-items:center; gap:6px; font-size:12px; opacity:.8 }
      .mf-settings .mf-badge::before { content:''; width:7px; height:7px; border-radius:50%; background:var(--dot) }
      .mf-settings .mf-key { position:relative; display:flex; align-items:center }
      .mf-settings .mf-key svg { position:absolute; left:14px; opacity:.58; pointer-events:none }
      .mf-settings .mf-key input[type=password] { padding-left:40px; height:42px; background:transparent }
      .mf-settings :is(input:not([type=checkbox]),select,button) {
        font:inherit; color:inherit; border:1px solid var(--line); background:transparent;
        border-radius:9px; padding:8px 12px; min-height:38px; margin:0;
      }
      .mf-settings :is(input:not([type=checkbox]),select) { width:100%; background:var(--soft); font-size:14px }
      .mf-settings option { color:CanvasText; background:Canvas }
      .mf-settings input[type=checkbox] { accent-color:var(--accent); margin:0; flex-shrink:0 }
      .mf-settings button { cursor:pointer; font-weight:500; display:inline-flex; align-items:center; justify-content:center; gap:7px }
      .mf-settings button:hover:enabled { background:var(--soft) }
      .mf-settings :is(input,select,button):focus-visible { outline:2px solid var(--accent); outline-offset:2px }
      .mf-settings :disabled { opacity:.5; cursor:default }
      .mf-settings button.mf-toggle { grid-column:1; justify-self:start; margin:0 0 0 14px;
        padding:6px; border:0; font-weight:500; white-space:nowrap }
      .mf-settings button.mf-toggle[aria-expanded=true] { grid-column:1/-1 }
      .mf-settings .mf-toggle[aria-expanded=true] svg:last-child { transform:rotate(180deg) }
      .mf-settings .mf-fields { display:grid; gap:16px; padding-block:16px; border-block:1px solid var(--line) }
      .mf-settings .mf-actions { justify-content:flex-end; margin-left:0 }
      .mf-settings .mf-toggle[aria-expanded=false] + .mf-actions { grid-column:2 }
      @container (min-width:540px) {
        .mf-settings .mf-fields { grid-template-columns:1fr 1fr; align-items:start }
        .mf-settings .mf-fields > :last-child { grid-column:1/-1; grid-row:2 }
      }
      @container (max-width:440px) {
        .mf-settings .mf-wave { display:none }
        .mf-settings .mf-info { max-width:none }
        .mf-settings .mf-toggle[aria-expanded=false] + .mf-actions { grid-column:1/-1; margin-left:20px }
      }
      .mf-settings button.mf-save { background:var(--accent); border-color:transparent; color:white; padding-inline:18px; font-weight:600 }
      .mf-settings button.mf-save:hover:enabled { background:#2553b2 }
      .mf-settings .mf-message { margin-right:auto; font-size:13px; border-left:3px solid #23ab7c; padding-left:8px }
      .mf-settings .mf-message[role=alert] { border-color:#e05a55 }
    `;
    const icon=(path,size=16)=>h('svg',{'aria-hidden':true,width:size,height:size,viewBox:'0 0 24 24',
      fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:path}));
    const field={display:'grid',gap:6};
    const note={fontSize:12,opacity:.74,lineHeight:1.55};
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
          h('div',{className:'mf-row',style:{justifyContent:'space-between'}},
            h('label',{htmlFor:uid+name,style:{fontSize:13,fontWeight:600}},label),
            name==='key'?h('span',{className:'mf-badge',style:{'--dot':draft.clear?'#e05a55':switched||draft.key?'#e79b26':hasStoredKey?'#23ab7c':'#9299a5'}},badge):null),
          name==='key'?h('div',{className:'mf-key'},icon('M21 8a5 5 0 0 1-6.5 4.8L12 15H9v3H6v3H3v-5l8.2-8.2A5 5 0 0 1 21 8ZM17 7h.01',17),control):control,
          help?h('span',{id:uid+name+'-help',style:note},help):null);
        return h('form',{onSubmit:save,'aria-label':'视频服务配置','aria-busy':busy,className:'mf-settings'},
          h('style',null,styles),
          h('div',{className:'mf-header'},
            h('svg',{className:'mf-wave','aria-hidden':true,viewBox:'0 0 320 90',preserveAspectRatio:'none',fill:'none',stroke:'#7785ef',strokeWidth:.8},
              Array.from({length:22},(_,i)=>h('path',{key:i,opacity:.14+i*.009,d:
                'M0 '+(90+i*2)+' C100 '+(100-i*6)+' 150 '+(-75+i*10)+' 225 '+(35+i*2)+' S330 '+(55-i*6)+' 350 5'}))),
            h('span',{className:'mf-icon'},icon('M3 8h18v12H3z M3 8l-1-4 18-3 1 4-18 3 M8 3l3 4 M14 2l3 4 M10 11l5 3-5 3z',23)),
            h('div',{className:'mf-info'},
              h('strong',{style:{fontSize:17}},channel(draft.provider)),
              h('span',{style:note},defaultModel?'默认 Seedance 2.0 mini':draft.model||'尚未填写模型'))),
          labeled('key','API 密钥',h('input',{id:uid+'key',type:'password',autoComplete:'new-password',spellCheck:false,value:draft.key,
            'aria-describedby':uid+'key-help',disabled:disabled||draft.clear,
            placeholder:hasStoredKey?'留空保持原密钥':'请输入 API 密钥',onChange:e=>edit('key',e.target.value)}),
            draft.key?'保存后将使用新密钥。':switched?'切换渠道需要该渠道的新密钥。':hasStoredKey?'如需更换，输入新密钥后保存。':view.credentialProvider?'密钥已显式清除，不继承环境密钥。':'未填写时，可使用 DSH 环境变量中的密钥。'),
          hasStoredKey?h('label',{style:{display:'flex',gap:8,alignItems:'center',fontSize:12}},
            h('input',{type:'checkbox',checked:draft.clear,disabled:disabled||!!draft.key,onChange:e=>edit('clear',e.target.checked)}),'清除已保存的密钥（不回退环境配置）'):null,
            h('button',{type:'button',className:'mf-toggle',onClick:()=>setAdvanced(x=>!x),'aria-expanded':advanced,'aria-controls':uid+'advanced'},
              icon('M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0'),'高级设置',icon('M6 9l6 6 6-6')),
            advanced?h('section',{id:uid+'advanced','aria-label':'高级设置',className:'mf-fields'},
              labeled('provider','服务渠道',h('select',{id:uid+'provider',value:draft.provider,disabled,onChange:e=>{setStatus(null);setDirty(true);setDraft(old=>editProvider(old,e.target.value));}},
                h('option',{value:'metaontic'},'MetaOntic AI（默认）'),h('option',{value:'ark'},'火山方舟直连'))),
              labeled('family','模型系列',h('select',{id:uid+'family',value:draft.modelFamily,disabled,'aria-describedby':uid+'family-help',onChange:e=>edit('modelFamily',e.target.value)},
                h('option',{value:''},'自动识别'),h('option',{value:'seedance-2.0'},'Seedance 2.0'),h('option',{value:'seedance-2.5'},'Seedance 2.5')),'ep- 接入点需要明确系列。'),
              labeled('model','模型 ID',h('input',{id:uid+'model',value:draft.model,disabled,'aria-describedby':uid+'model-help',placeholder:draft.provider==='metaontic'?DEFAULT_MODEL:'实际模型 ID 或 ep- 接入点',onChange:e=>edit('model',e.target.value)}),
                draft.provider==='metaontic'?'留空使用环境配置或默认模型。':'必须填写实际可用的模型 ID 或接入点。')):null,
          !ready?h('span',{role:'status',style:note},snapshot?.writable===false?'当前配置只读':'等待宿主配置就绪'):null,
          h('div',{className:'mf-row mf-actions'},
            status?h('span',{role:status.kind==='error'?'alert':'status',className:'mf-message'},status.text):null,
            dirty?h('button',{type:'button',disabled:busy,onClick:reset},'取消改动'):null,
            h('button',{type:'submit',disabled:disabled||!dirty,className:'mf-save'},icon('M5 12l4 4L19 6'),busy?'保存中…':'保存配置')));
      }
      ctx.effect(()=>ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:PLUGIN_PACKAGE},Page)),PLUGIN_ID+': configuration');
    }};
  },
});
