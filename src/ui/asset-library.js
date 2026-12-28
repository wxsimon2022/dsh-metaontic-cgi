import {createAssetRepository} from '../assets/database.js';
import {emptyProduct,appendPhotos,readPhoto,validateProduct,searchProducts,SCOPES,FIELDS} from '../assets/model.js';
import {exportAssets,importAssets} from '../assets/backup.js';
import {ASSET_SLOT,currentCgiSession,supportsDrafts,attachProduct,modelImageCapability} from '../platform/composer-assets.js';
import {assetStyles} from './asset-styles.js';

const ACCEPT='image/png,image/jpeg,image/webp';
const LABELS={name:'商品名称',origin:'产地',category:'类别',facts:'真实特点 / 卖点',pronunciation:'准确读音（可填拼音）'};
function download(blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='metaontic-cgi-assets-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function createAssetSeat(React,scope,repo=createAssetRepository()){
  const h=React.createElement;
  function Thumbnail({photo}){const [url,setUrl]=React.useState(null);React.useEffect(()=>{if(!photo){setUrl(null);return;}const u=URL.createObjectURL(photo.blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[photo?.blob]);return url?h('img',{src:url,alt:photo?.name,loading:'lazy'}):h('span',{className:'mcga-placeholder'},'▧');}
  function Workspace({props,close,buttonRef}){
    const [products,setProducts]=React.useState([]),[query,setQuery]=React.useState(''),[record,setRecord]=React.useState(null),[mode,setMode]=React.useState('browse'),[chosen,setChosen]=React.useState([]),[busy,setBusy]=React.useState(false),[status,setStatus]=React.useState(''),[ready,setReady]=React.useState(false),[confirmDelete,setConfirmDelete]=React.useState(false);
    const dialogRef=React.useRef(null),active=React.useRef(true),locked=React.useRef(false);
    const [transferMode,setTransferMode]=React.useState('auto'),[capability,setCapability]=React.useState('unknown');
    const readCapability=()=>{try{return modelImageCapability((scope.get?.('modelDirectories')??scope.modelDirectories)?.directoryFor?.(props.sessionId));}catch{return 'unknown';}};
    const actions=props.inputActions;
    const compatible=supportsDrafts(scope.conversation,actions);
    const refresh=async()=>{const rows=await repo.list();if(active.current){setProducts(rows);setReady(true);}return rows;};
    React.useEffect(()=>{active.current=true;const dialog=dialogRef.current;dialog.showModal();setCapability(readCapability());refresh().catch(e=>{if(active.current)setStatus(e.message);});return()=>{active.current=false;if(dialog.open)dialog.close();buttonRef.current?.focus();};},[]);
    function reset(r,next){setRecord(r);setMode(next);setChosen(r?.images.map(i=>i.id)??[]);setStatus('');setConfirmDelete(false);}
    async function operation(fn){if(locked.current)return;locked.current=true;setBusy(true);setStatus('');try{await fn();}catch(e){if(active.current)setStatus(e?.message??'操作失败');}finally{locked.current=false;if(active.current)setBusy(false);}}
    const button=(text,fn,disabled=false,kind='')=>h('button',{type:'button',className:'mcga-button '+kind,disabled:busy||disabled,onClick:fn},text);
    const edit=(field,value)=>setRecord(p=>({...p,[field]:value}));
    const toggle=id=>setChosen(old=>old.includes(id)?old.filter(i=>i!==id):[...old,id]);
    const removePhoto=id=>{setRecord(p=>({...p,images:p.images.filter(i=>i.id!==id),mainImageId:p.mainImageId===id?p.images.find(i=>i.id!==id)?.id??null:p.mainImageId}));setChosen(a=>a.filter(i=>i!==id));};
    const addFiles=files=>operation(async()=>{if(files.length>9)throw Error('一次最多选择9张图片');const base=record??emptyProduct();const photos=[];for(const file of files)photos.push(await readPhoto(file));const p=appendPhotos(base,photos);if(!active.current)return;setRecord(p);setChosen(p.images.map(i=>i.id));if(!record)setMode('temporary');});
    const save=()=>operation(async()=>{const saved=await repo.save(validateProduct(record));await refresh();if(active.current){reset(saved,'browse');setStatus('已保存到本地资产库');}});
    const remove=()=>operation(async()=>{await repo.remove(record.id,record.revision);await refresh();if(active.current){reset(null,'browse');setStatus('已删除商品');}});
    const join=()=>operation(async()=>{await attachProduct({sessions:scope.sessions,conversation:scope.conversation,sessionId:props.sessionId,actions,product:record,ids:chosen,mode:transferMode,getCapability:readCapability,isActive:()=>active.current});if(active.current)close();});
    const exportBackup=()=>operation(async()=>{const blob=await exportAssets(await repo.list());if(active.current){download(blob);setStatus('已导出本地备份');}});
    const importBackup=file=>operation(async()=>{const incoming=await importAssets(file);if(!active.current)return;const result=await repo.import(incoming);await refresh();if(active.current)setStatus('导入 '+result.added+' 件，跳过 '+result.skipped+' 件相同 ID 商品（不覆盖）');});
    const inputFile=(label,handler,accept=ACCEPT,multiple=true,disabled=false)=>h('label',{className:'mcga-button mcga-file'+(busy||disabled?' mcga-disabled':'')},label,h('input',{type:'file',accept,multiple,disabled:busy||disabled,onChange:e=>{const files=Array.from(e.target.files??[]);e.target.value='';if(files.length)handler(files);}}));
    const editable=mode==='edit'||mode==='temporary';
    const main=record?.images.find(i=>i.id===record.mainImageId);
    return h('dialog',{ref:dialogRef,className:'mcga-dialog','aria-label':'商品素材库',onCancel:e=>{e.preventDefault();if(!locked.current)close();},onKeyDown:e=>{e.stopPropagation();if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type!=='file')e.preventDefault();},onClick:e=>{e.stopPropagation();if(e.target===e.currentTarget&&!locked.current)close();}},
      h('style',null,assetStyles),
      h('section',{className:'mcga-panel','aria-busy':busy},
        h('header',{className:'mcga-header'},h('div',null,h('strong',null,'商品素材库'),h('small',null,'本地保存 · 真实商品参考')),button('关闭',close,false,'mcga-quiet')),
        h('div',{className:'mcga-toolbar'},button('新建商品',()=>reset(emptyProduct(),'edit'),!ready),button('临时上传',()=>reset(emptyProduct(),'temporary')),h('span',{className:'mcga-spacer'}),button('导出备份',exportBackup,!ready),inputFile('导入备份',f=>importBackup(f[0]),'application/json,.json',false,!ready)),
        h('div',{className:'mcga-body'},
          h('aside',{className:'mcga-sidebar'},
            h('input',{type:'search',placeholder:'搜索名称、产地、类别',value:query,disabled:busy,onChange:e=>setQuery(e.target.value),'aria-label':'搜索商品'}),
            h('div',{className:'mcga-list'},...searchProducts(products,query).map(p=>h('button',{type:'button',key:p.id,disabled:busy,className:'mcga-item'+(record?.id===p.id?' selected':''),onClick:()=>reset(p,'browse')},
              h('div',{className:'mcga-thumb'},h(Thumbnail,{photo:p.images.find(i=>i.id===p.mainImageId)})),h('span',null,h('strong',null,p.name),h('small',null,[p.origin,p.category,p.images.length+' 张'].filter(Boolean).join(' · '))))),
              !products.length?h('p',{className:'mcga-muted'},ready?'暂无商品，上传图片创建第一件商品。':status?'本地资产库不可用，可临时上传。':'正在读取本地资产库…'):!searchProducts(products,query).length?h('p',{className:'mcga-muted'},'未找到匹配商品'):null)),
          h('main',{className:'mcga-main'},record?h(React.Fragment,null,
            h('div',{className:'mcga-title'},h('div',null,h('strong',null,mode==='temporary'?'临时图片（不保存）':mode==='edit'?'编辑商品':record.name),!editable?h('small',null,[record.origin,record.category].filter(Boolean).join(' · ')):null),!editable?button('编辑',()=>reset(record,'edit')):null),
            editable?h('div',{className:'mcga-fields'},...Object.entries(LABELS).map(([key,label])=>h('label',{key,className:key==='facts'||key==='pronunciation'?'wide':''},label,h(key==='facts'?'textarea':'input',{value:record[key],maxLength:FIELDS[key],disabled:busy,placeholder:key==='pronunciation'?'例如：民勤 mín qín，花牛 huā niú':undefined,onChange:e=>edit(key,e.target.value)})))):h('div',{className:'mcga-facts'},record.facts?h('p',null,record.facts):null,record.pronunciation?h('p',null,'读音：'+record.pronunciation):null),
            h('div',{className:'mcga-title'},h('strong',null,'参考图片 · '+record.images.length+'/9'),editable?inputFile('添加图片',addFiles):null),
            h('div',{className:'mcga-grid'},...record.images.map(i=>h('article',{key:i.id,className:'mcga-photo'+(chosen.includes(i.id)?' selected':'')},
              h('button',{type:'button',className:'mcga-preview',disabled:busy,'aria-pressed':chosen.includes(i.id),onClick:()=>toggle(i.id),title:chosen.includes(i.id)?'取消选择':'选择图片'},h(Thumbnail,{photo:i}),h('span',{className:'mcga-check'},chosen.includes(i.id)?'✓':'○'),i.id===main?.id?h('span',{className:'mcga-main-tag'},'主图'):null),
              h('div',{className:'mcga-photo-info'},editable?h('select',{value:i.scope,disabled:busy,'aria-label':'图片用途 '+i.name,onChange:e=>setRecord(p=>({...p,images:p.images.map(x=>x.id===i.id?{...x,scope:e.target.value}:x)}))},...Object.entries(SCOPES).map(([k,v])=>h('option',{key:k,value:k},v))):h('small',null,SCOPES[i.scope]),editable?h('div',{className:'mcga-photo-actions'},button('设主图',()=>edit('mainImageId',i.id),i.id===main?.id,'mcga-quiet'),button('移除',()=>removePhoto(i.id),false,'mcga-quiet')):null))),
              !record.images.length?h('p',{className:'mcga-muted'},'推荐添加清晰整品、表面细节、切面或包装图片。'):null),
            mode==='edit'?h('div',{className:'mcga-edit-actions'},button('保存商品',save,!ready,'mcga-primary'),button('取消',()=>reset(products.find(p=>p.id===record.id)??null,'browse')),record.revision>0?button(confirmDelete?'确认删除':'删除商品',()=>confirmDelete?remove():setConfirmDelete(true),false,'mcga-danger'):null):null):h('div',{className:'mcga-empty'},h('strong',null,'选择已有商品或上传实物图片'),h('p',null,'将真实外观、切面及读音交给 CGI 导演，减少商品走样。')))),
        h('footer',{className:'mcga-footer'},h('div',null,h('label',{className:'mcga-transfer'},'素材传递方式',h('select',{value:transferMode,disabled:busy,'aria-label':'素材传递方式',onChange:e=>{setTransferMode(e.target.value);setCapability(readCapability());}},h('option',{value:'auto'},'自动（能力未知时走素材直传）'),h('option',{value:'pack'},'素材直传（文字模型也可用）'),h('option',{value:'vision',disabled:capability==='unsupported'},'视觉分析（需支持图片的模型）'))),h('small',{role:'status',className:'mcga-status'},status||(!compatible?'当前宿主不支持原生素材注入。':(transferMode==='vision'||transferMode==='auto'&&capability==='supported')?'图片将交给 DSH 对话模型；请确保支持图片输入，不会自动发送。':'直传通过普通素材包保留原图，不要求对话模型看图；不会自动发送。')),h('small',{className:'mcga-muted'},'对话模型图片能力：'+({supported:'已确认支持',unsupported:'不支持',unknown:'宿主未公开，自动使用素材直传'})[capability]+'。清理浏览器数据前请备份本地库。')),
          button('加入对话'+(chosen.length?' ('+chosen.length+')':''),join,!compatible||!record||!chosen.length||mode==='edit','mcga-primary'))));
  }
  function SeatBody(props){const [open,setOpen]=React.useState(false),buttonRef=React.useRef(null);const phase=props.useInput(s=>s?.phase);return h(React.Fragment,null,h('style',null,assetStyles),h('button',{ref:buttonRef,type:'button',className:'mcga-seat',disabled:phase!=='plain',onClick:()=>setOpen(true),title:'选择或上传真实商品图片'},h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round'},h('rect',{x:3,y:3,width:18,height:18,rx:3}),h('circle',{cx:8.5,cy:8.5,r:1.5}),h('path',{d:'m3 17 5-5 4 4 3-3 6 6'})),'商品素材'),open?h(Workspace,{props,buttonRef,close:()=>setOpen(false)}):null);}
  return function AssetSeat(props){const list=scope.sessions.list;const subscribe=React.useCallback(f=>list.subscribe(f),[list]);const get=React.useCallback(()=>list.getSnapshot(),[list]);React.useSyncExternalStore(subscribe,get,get);if(!props?.sessionId||typeof props.useInput!=='function'||!currentCgiSession(scope.sessions,props.sessionId))return null;return h(SeatBody,{...props,key:props.sessionId});};
}
export function mountAssetLibrary(ctx,React){const mount=scope=>{if(!scope.sessions?.list?.subscribe||!scope.sessions?.list?.getSnapshot||!scope.slots?.inject)return;scope.effect(()=>scope.slots.inject('conversation.input.left',()=>scope.slots.register({name:'conversation.input.left',id:ASSET_SLOT,order:20},createAssetSeat(React,scope))),'metaontic-cgi: local product assets');};if(typeof ctx.inject==='function')ctx.inject(['sessions','conversation'],mount);else mount(ctx);}
