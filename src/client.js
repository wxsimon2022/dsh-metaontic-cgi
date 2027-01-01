import {versionMonitor,versionLabel,restartHint} from './ui/version.js';
import {searchLabels,searchCheckChannel,searchStatusText} from './shared/search.js';
import {PLUGIN_PACKAGE,PLUGIN_ID,DEFAULT_MODEL} from './settings/constants.js';
import {viewOf,draftOf,editProvider,persistForm} from './settings/form.js';
import {settingsStyles} from './settings/styles.js';
import {mountVideoResults} from './ui/video-result.js';
import {mountAssetLibrary} from './ui/asset-library.js';

window.__ModuleLoader__.load({
  id:PLUGIN_PACKAGE,
  factory:require=>{
    const React=require('react'), h=React.createElement;
    const icon=(path,size=18)=>h('svg',{'aria-hidden':true,width:size,height:size,viewBox:'0 0 24 24',
      fill:'none',stroke:'currentColor',strokeWidth:1.65,strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:path}));
    const channel=provider=>provider==='ark'?'火山方舟直连':'MetaOntic AI';
    const icons={
      film:'M4 6h16v14H4z M4 10h16 M4 6l-1-3 16-2 1 3-16 2 M8 2l2 3 M14 1.5l2 3 M10 12l5 3-5 3z',
      key:'M15.5 3a5.5 5.5 0 0 0-5.2 7.3L3 17.6V21h3.4l2.1-2.1v-2.3h2.3l1.9-1.9A5.5 5.5 0 1 0 15.5 3z M17 7h.01',
      sliders:'M4 7h5m4 0h7M4 17h10m4 0h2M9 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
      chevron:'M6 9l6 6 6-6',check:'M5 12l4 4 10-10',
      warning:'M12 8v4m0 4h.01M10.6 4.8 3.3 17.4A1.7 1.7 0 0 0 4.8 20h14.4a1.7 1.7 0 0 0 1.5-2.6L13.4 4.8a1.6 1.6 0 0 0-2.8 0z',
      lock:'M6 11h12v9H6z M8.5 11V7a3.5 3.5 0 0 1 7 0v4 M12 15v2',
    };
    return {inject:['slots','configForms'],apply(ctx){
      mountVideoResults(ctx,React);
      mountAssetLibrary(ctx,React);
      const versions=versionMonitor(ctx);
      ctx.effect(versions.start,PLUGIN_ID+': version');
      const form=ctx.configForms.get(PLUGIN_ID);
      function Page(props){
        const subscribe=React.useCallback(listener=>form.subscribe(listener),[form]);
        const getSnapshot=React.useCallback(()=>form.getSnapshot(),[form]);
        const snapshot=React.useSyncExternalStore(subscribe,getSnapshot,getSnapshot);
        const version=React.useSyncExternalStore(versions.subscribe,versions.snapshot,versions.snapshot);
        React.useEffect(()=>{versions.check();},[]);
        const view=viewOf(snapshot);
        const [draft,setDraft]=React.useState(()=>draftOf(snapshot));
        const [advanced,setAdvanced]=React.useState(()=>view.provider==='ark');
        const [dirty,setDirty]=React.useState(false);
        const [status,setStatus]=React.useState(null);
        const [busy,setBusy]=React.useState(false);
        const [searchInfo,setSearchInfo]=React.useState('');
        const [checkId,recheck]=React.useState(0);
        React.useEffect(()=>{
          if(!advanced||props?.view==='summary')return;
          const controller=new AbortController();
          const {signal}=controller;
          setSearchInfo('正在检查搜索配置…');
          async function inspect(){
            try{
              const rpc=ctx.get?.('connection')?.rpc;
              const result=await rpc?.call(searchCheckChannel,'check',{channel:draft.searchChannel,fallback:draft.searchFallback},signal);
              if(!result?.ok)throw Error();
              if(!signal.aborted)setSearchInfo(searchStatusText(result.value));
            }catch{
              if(!signal.aborted)setSearchInfo('无法读取状态，可在会话中请求检查搜索配置。');
            }
          }
          inspect();
          return ()=>controller.abort();
        },[advanced,props?.view,draft.searchChannel,draft.searchFallback,checkId]);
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
        if(props?.view==='summary')return h('span',null,channel(view.provider)+' · '+keyState+(version?.restartRequired?' · 需要重启 DSH':''));
        const ready=snapshot?.status==='ready'&&snapshot.writable!==false&&snapshot.revision!=null;
        const switched=draft.provider!==view.provider;
        const disabled=!ready||busy;
        const hasStoredKey=!switched&&view.storedKey;
        const defaultModel=draft.provider==='metaontic'&&!draft.model;
        const badge=draft.clear?'待清除':draft.key?'待保存':switched?'需要新密钥':keyState;
        const dot=draft.clear?'var(--mcgi-error)':switched||draft.key?'var(--mcgi-warning)':hasStoredKey?'var(--mcgi-success)':'var(--mcgi-muted)';
        const labeled=(name,label,control,help,wide=false)=>h('div',{className:'mcgi-field'+(wide?' mcgi-field--wide':'')},
          h('label',{htmlFor:uid+name,className:'mcgi-label'},label),control,
          help?h('span',{id:uid+name+'-help',className:'mcgi-note'},help):null);
        const feedback=!ready?{kind:'error',text:snapshot?.writable===false?'当前配置只读':'等待宿主配置就绪'}:status||
          (dirty?{kind:'pending',text:'有未保存的改动'}:{kind:'neutral',text:'已保存密钥不会回显'});
        return h('form',{onSubmit:save,'aria-label':'视频服务配置','aria-busy':busy,className:'mcgi-studio'},
          h('style',null,settingsStyles),
          h('div',{className:'mcgi-card'},
            h('header',{className:'mcgi-header'},
              h('span',{className:'mcgi-mark'},icon(icons.film,23)),
              h('div',{className:'mcgi-provider'},
                h('strong',null,channel(draft.provider)),
                h('small',null,defaultModel?'默认 Seedance 2.0 mini（可由环境覆盖）':draft.model||'尚未填写模型'),
                h('small',null,versionLabel(version)),
                version?.restartRequired?h('small',{role:'status',style:{color:'var(--mcgi-warning)'}},restartHint):null)),
            h('section',{className:'mcgi-body','aria-label':'API 密钥配置'},
              h('div',{className:'mcgi-field'},
                h('div',{className:'mcgi-label-row'},
                  h('label',{htmlFor:uid+'key',className:'mcgi-label'},'API 密钥'),
                  h('span',{className:'mcgi-state',style:{'--mcgi-dot':dot},'aria-live':'polite'},badge)),
                h('div',{className:'mcgi-password'},icon(icons.key,19),
                  h('input',{id:uid+'key',className:'mcgi-control',type:'password',autoComplete:'new-password',spellCheck:false,value:draft.key,
                    'aria-describedby':uid+'key-help',disabled:disabled||draft.clear,
                    placeholder:hasStoredKey?'留空保持原密钥':'请输入 API 密钥',onChange:e=>edit('key',e.target.value)})),
                h('span',{id:uid+'key-help',className:'mcgi-note'},draft.key?'保存后将使用新密钥。':switched?'切换渠道需要该渠道的新密钥。':
                  draft.clear?'保存后将清除密钥，且不再继承环境密钥。':
                  hasStoredKey?'如需更换，输入新密钥后保存。':view.credentialProvider?'密钥已清除，不继承环境密钥。':'未填写时，可使用 DSH 环境变量中的密钥。')),
              hasStoredKey?h('div',{className:'mcgi-clear'},h('input',{id:uid+'clear',type:'checkbox',checked:draft.clear,disabled:disabled||!!draft.key,onChange:e=>edit('clear',e.target.checked)}),
                h('label',{htmlFor:uid+'clear'},'清除已保存的密钥（不回退环境配置）')):null),
            h('div',{className:'mcgi-advanced'},
              h('button',{type:'button',className:'mcgi-toggle',onClick:()=>setAdvanced(x=>!x),'aria-expanded':advanced,'aria-controls':uid+'advanced'},
                icon(icons.sliders,17),'高级设置',h('span',{className:'mcgi-toggle-note'},'渠道、模型与检索'),icon(icons.chevron,16)),
              h('section',{id:uid+'advanced','aria-label':'高级设置',hidden:!advanced,className:'mcgi-fields',style:advanced?undefined:{display:'none'}},
                advanced?labeled('provider','服务渠道',h('select',{id:uid+'provider',className:'mcgi-control',value:draft.provider,disabled,onChange:e=>{setStatus(null);setDirty(true);setDraft(old=>editProvider(old,e.target.value));}},
                  h('option',{value:'metaontic'},'MetaOntic AI（默认）'),h('option',{value:'ark'},'火山方舟直连'))):null,
                labeled('preferredResolution','新视频清晰度',h('select',{id:uid+'preferredResolution',className:'mcgi-control',value:draft.preferredResolution,disabled,onChange:e=>edit('preferredResolution',e.target.value)},
                  h('option',{value:'480p'},'480p 标准'),h('option',{value:'720p'},'720p 高清')),'仅适用于支持的渠道。高清可能增加费用，提交前仍需确认。'),
                advanced?labeled('searchChannel','商品检索渠道',h('select',{id:uid+'searchChannel',className:'mcgi-control',value:draft.searchChannel,disabled,onChange:e=>edit('searchChannel',e.target.value)},
                  ...Object.entries(searchLabels).map(([value,label])=>h('option',{key:value,value},label))),h('span',null,h('span',{role:'status'},searchInfo),' ',
                    h('button',{type:'button',className:'mcgi-button',onClick:()=>recheck(n=>n+1)},'重新检查'),
                    h('br'),'仅检查配置，不发起检索或查询余额。实际搜索可能计费，HTTP 402 请检查搜索账户额度。搜索凭据与视频密钥分开管理。'),true):null,
                advanced?labeled('searchFallback','备用检索',h('select',{id:uid+'searchFallback',className:'mcgi-control',value:draft.searchFallback?'ask':'off',disabled,onChange:e=>edit('searchFallback',e.target.value==='ask')},
                  h('option',{value:'ask'},'主渠道失败时弹窗询问'),h('option',{value:'off'},'关闭备用检索')),'仅当另一个搜索渠道可用且你同意时，追加一次检索。',true):null,
                advanced?labeled('shareCreativeHistory','跨会话创意避重',h('select',{id:uid+'shareCreativeHistory',className:'mcgi-control',value:draft.shareCreativeHistory?'on':'off',disabled,onChange:e=>edit('shareCreativeHistory',e.target.value==='on')},
                  h('option',{value:'off'},'关闭（默认）'),h('option',{value:'on'},'开启')),'同一插件实例中的会话可获知同商品近期路线、效果和画面标签（含未审核初稿）。仅存内存，重启清空，不共享脚本、素材或授权。',true):null,
                advanced?labeled('family','模型系列',h('select',{id:uid+'family',className:'mcgi-control',value:draft.modelFamily,disabled,'aria-describedby':uid+'family-help',onChange:e=>edit('modelFamily',e.target.value)},
                  h('option',{value:''},'自动识别'),h('option',{value:'seedance-2.0'},'Seedance 2.0'),h('option',{value:'seedance-2.5'},'Seedance 2.5')),'ep- 接入点需要明确系列。'):null,
                advanced?labeled('model','模型 ID',h('input',{id:uid+'model',className:'mcgi-control',value:draft.model,disabled,'aria-describedby':uid+'model-help',placeholder:draft.provider==='metaontic'?DEFAULT_MODEL:'实际模型 ID 或 ep- 接入点',onChange:e=>edit('model',e.target.value)}),
                  draft.provider==='metaontic'?'留空使用环境配置或默认模型。':'必须填写实际可用的模型 ID 或接入点。',true):null,
                ...['inlineImages','referenceImages'].map(field=>advanced?labeled(field,field==='inlineImages'?'本地图片附件':'图片全参考',
                  h('select',{id:uid+field,className:'mcgi-control',value:draft[field],disabled,'aria-describedby':uid+field+'-help',onChange:e=>edit(field,e.target.value)},
                    draft[field]==='inherit'?h('option',{value:'inherit'},'继承环境（默认关闭）'):null,
                    h('option',{value:'off'},'关闭'),h('option',{value:'on'},'已确认支持，启用')),
                  field==='inlineImages'?'仅在当前渠道确认支持图片 Base64 时开启；照片只在用户付费确认后发送。':'仅在当前模型及渠道确认支持全参考时开启；用于跨镜身份与场景保持。'):null))),
            h('footer',{className:'mcgi-footer'},
              h('span',{role:feedback.kind==='error'?'alert':'status',className:'mcgi-feedback'+(feedback.kind==='success'?' mcgi-success':'')},
                icon(feedback.kind==='error'?icons.warning:feedback.kind==='success'?icons.check:icons.lock,15),feedback.text),
              h('div',{className:'mcgi-actions'},
                dirty?h('button',{type:'button',className:'mcgi-button',disabled:busy,onClick:reset},'取消改动'):null,
                h('button',{type:'submit',disabled:disabled||!dirty,className:'mcgi-button mcgi-primary'},busy?(draft.clear?'清除中…':'校验并保存中…'):'保存配置')))));
      }
      ctx.effect(()=>ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:PLUGIN_PACKAGE},Page)),PLUGIN_ID+': configuration');
    }};
  },
});
