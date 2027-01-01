import {photographyOnly} from '../businesses/director/visual-direction.js';
import {recommendCreativeDirection} from '../businesses/director/creative-engine.js';
import {writeInstructions} from './draft-contract.js';
import {IDEA_FEATURE_ASPECTS} from '../businesses/director/product-idea.js';

// Return only a few exact references from the current draft. Never rewrite
// evidence or infer that the facts have passed the subsequent quality checks.
export function featureSources(story){
  const id=story.visualDesign?.productIdea?.subjectId;
  const products=story.visualBible?.subjects?.filter(s=>s.kind==='product'&&(!id||s.id===id))??[];
  const choices=[];
  for(const product of products){
    for(const fact of product.knowledge?.facts??[]){
      if(!IDEA_FEATURE_ASPECTS.includes(fact?.aspect)||!fact.statement||fact.statement.length>250)continue;
      choices.push({subjectId:product.id,aspect:fact.aspect,statement:fact.statement});
      if(choices.length===3)break;
    }
    if(choices.length===3)break;
  }
  return choices.length?{featureSources:choices,featureNote:'草稿中的候选依据，仍须核实。known_feature 只从同一主体同一条记录逐字复制 aspect 和 statement，不能改写。'}:{};
}

// Project the actual write schemas into a read-only guide. Never include
// draft values, session state, or references to mutable schema arrays.
function describe(schema,identity){
  if(schema.type==='object'){
    const fields=Object.entries(schema.properties).filter(([key])=>key!==identity);
    return {
      required:(schema.required??[]).filter(key=>key!==identity),
      fields:Object.fromEntries(fields.map(([key,value])=>[key,describe(value)]))
    };
  }
  if(schema.type==='array'){
    const type=schema.items.type==='string'?'texts':'indexed';
    return {type,items:describe(schema.items),minItems:schema.minItems??0,maxItems:schema.maxItems??120};
  }
  const type={integer:'number',boolean:'flag',string:'text'}[schema.type];
  if(!type)throw Error('未知草稿字段类型');
  if(schema.enum)return {type,enum:[...schema.enum]};
  if(schema.maxLength!==undefined)return {type,maxLength:schema.maxLength};
  return type;
}

// Keep the example specific to a requested module and use a real leaf path.
function sampleField(node,path=[]){
  if(node.fields){
    const key=node.required.find(k=>node.fields[k]==='text')??node.required[0]??Object.keys(node.fields)[0];
    return sampleField(node.fields[key],[...path,key]);
  }
  if(node.type==='indexed')return sampleField(node.items,[...path,'0']);
  const type=node.type??node;
  const value=node.enum?.[0]??({text:'按实际内容填写',number:1,flag:true,texts:[node.items?.enum?.[0]??'按实际内容填写']})[type];
  return {path:path.join('.'),[type]:value};
}

export function createDraftGuide(sections,lists){
  const names=Object.keys(sections);
  const parameters={type:'object',additionalProperties:false,required:['sections'],properties:{
    sections:{type:'array',minItems:1,maxItems:names.length,items:{type:'string',enum:names}}
  }};
  function validate(input){
    const requested=input?.sections;
    if(!Array.isArray(requested)||requested.length<1||requested.length>names.length||
      requested.some(key=>typeof key!=='string'||!Object.hasOwn(sections,key))||Object.keys(input).some(k=>k!=='sections'))
      throw Error('请用 sections 一次指定要查的草稿模块：'+names.join('、'));
    return [...new Set(requested)];
  }
  function lookup(input){
    const requested=validate(input);
    const result={};
    for(const key of requested){
      const identity=lists[key]?.[0];
      result[key]={...(identity?{entryId:identity}:{}),...describe(sections[key],identity)};
    }
    if(result.shot)result.shot.writeHint='顶层必填 shotNo 或 entryId。openingImage、heroComposition 写到 visualDesign 的 productionDesign，不放进单镜。';
    if(result.subject)result.subject.nameRule='紧凑草稿唯一核心商品可省略 name，沿用简报原名。仅原名 identity 事实可自动引用商品名，其余 user 事实须用 evidence 逐字引用简报事实。示意说明填 appearance 或 knowledge。specific 的 facts 禁用 general，缺依据用 illustrative 并保留未知项。';
    if(result.motionEvent)result.motionEvent.handoffRule='首镜禁止 handoff，误填用 {"path":"handoff","empty":true} 删除。其余镜头须写 handoff.via 与 handoff.connection，描述上一镜如何进入本镜。';
    const section=requested[0],first=result[section];
    return {
      sections:result,
      usage:'required 是该对象存在时的必填子字段。entryId 在包顶层传，代替 id 或 shotId。path 相对模块，用点连接，不写 fields。indexed 数组按 0、1 顺序写子路径；texts 按字段上限整体替换。'+writeInstructions+'示例只示范格式，不作为商品事实。',
      example:{section,...(first.entryId?{entryId:'example1'}:{}),fields:[sampleField(first)]}
    };
  }
  // Each milestone is derived from the staged draft, so retries and resumed
  // sessions need no separate progress cache.
  function stage(source){
    const s=source.storyboard;
    if(s.shots.length||s.visualDesign?.motionDesign?.events?.length)return 5;
    if(s.visualDesign?.creativeSelection||s.visualDesign?.approach)return 4;
    if(s.campaign||s.editorial)return 3;
    if(s.visualBible.subjects.length||s.visualBible.locations.length)return 2;
    if(s.visualBible.style||Object.keys(source.creative.treatment).length)return 1;
    return 0;
  }
  const stages=[['treatment','style'],['subject','location'],['editorial','campaign'],['visualDesign','motionArt'],['shot','effect','motionEvent']];
  function guide(source,previous){
    const index=stage(source);
    if(previous&&index<=stage(previous))return {};
    const request=source.creative.request;
    const intent=request?.goal&&recommendCreativeDirection(request).type;
    if(intent&&photographyOnly(request,intent)){
      const next=index===2?['editorial',...(intent==='standard'?[]:['campaign'])]:index<2?stages[index]:null;
      return { ...(next?{fieldGuide:lookup({sections:next}).sections}:{}),
        fieldHelp:'自然摄影只写真实画面和声音。单主体用 cgi_director_draft_shot，每镜只写画面、摄影和节拍，不写 kind、动态事件、效果或 visualDesign。末镜 endMs=15000，时间线完整后直接编译。'};
    }
    const next=stages[index];
    return {
      ...(previous&&next?.includes('visualDesign')?featureSources(source.storyboard):{}),
      ...(next?{fieldGuide:lookup({sections:next}).sections}:{}),
      fieldHelp:'单主体 CGI 新镜优先 cgi_director_draft_shot 合写 shot、motionEvent，开场与高潮可同时写齐六个 effect 字段。基础资料可用 bundle 合写，其他批量每次一个模块，visualDesign 按候选拆写，批量只用顶层 path1/value1、path2/value2 等成对标量，列表用 .0 等连续索引。高潮 effect.technique 沿用选中效果，motionEvent.element 可沿用同镜 effect.element。缺项用 cgi_director_draft_fields 定向查询，数组用数字索引，entryId 代替条目 ID；shot/effect/motionEvent 可改用同一 shotNo。'
    };
  }
  return {parameters,validate,lookup,guide};
}

// Track only schema names already returned to this session, never draft text.
// A new brief, a different draft or expiry restores normal full delivery.
export function createGuideDelivery(guide,now=Date.now){
  const sessions=new Map();
  function state(owner,draftId){
    const entry=sessions.get(owner);
    if(!entry)return;
    if(now()-entry.started>=300000||draftId&&entry.draftId&&entry.draftId!==draftId){
      sessions.delete(owner);
      return;
    }
    return entry;
  }
  function begin(owner,draftId){
    sessions.delete(owner);
    if(sessions.size>=48)sessions.delete(sessions.keys().next().value);
    const entry={started:now(),draftId,seen:new Set(),current:[]};
    sessions.set(owner,entry);
    return entry;
  }
  function automatic(owner,result){
    const entry=state(owner,result.draftId)??begin(owner,result.draftId);
    entry.draftId=result.draftId;
    // Keep the first model response focused on the three authored lines.
    // Defer the full definitions until a write, without marking them seen.
    if(result.nextAction&&result.fieldGuide?.treatment&&!result.resumed){
      entry.current=['treatment','style'];
      entry.outlineFirst=true;
      const {draftId,status,nextAction}=result;
      return {draftId,status,nextAction,nextTool:'cgi_director_draft_outline',fields:['hook','development','ending']};
    }
    if(entry.outlineFirst&&result.committed){
      entry.outlineFirst=false;
      result={...result,fieldGuide:{...guide.lookup({sections:['treatment','style']}).sections,...result.fieldGuide}};
    }
    if(!result.fieldGuide){
      const writes=result.section?[result]:result.written;
      if(result.committed&&writes?.some(item=>['shot','motionEvent'].includes(item?.section)))entry.current=[];
      return result;
    }
    const current=Object.keys(result.fieldGuide);
    entry.current=current;
    const fresh=current.filter(k=>!entry.seen.has(k));
    for(const k of fresh)entry.seen.add(k);
    if(fresh.length===current.length)return result;
    const {fieldGuide,...rest}=result;
    return {...rest,...(fresh.length?{fieldGuide:Object.fromEntries(fresh.map(k=>[k,fieldGuide[k]]))}:{}),
      alreadyProvided:current.filter(k=>!fresh.includes(k))};
  }
  function query(owner,input){
    const {refresh=false,...args}=input??{};
    if(typeof refresh!=='boolean')throw Error('refresh 必须为布尔值');
    const requested=guide.validate(args);
    const entry=state(owner);
    if(!entry)return guide.lookup(args);
    const reused=requested.filter(k=>!refresh&&entry.seen.has(k));
    const pending=requested.filter(k=>!reused.includes(k));
    // Before shooting, deliver later modules on the transition that needs
    // them. Querying modules one at a time must not bypass the stage limit.
    const later=entry.current.includes('subject')||entry.current.includes('treatment')?['editorial','campaign','visualDesign','motionArt','effect','shot','motionEvent','typographyPlan']:
      entry.current.includes('editorial')&&!entry.current.includes('visualDesign')?['visualDesign','motionArt','effect','shot','motionEvent','typographyPlan']:
      entry.current.includes('visualDesign')?['effect','shot','motionEvent','typographyPlan']:[];
    const covered=requested.length>4&&entry.current.some(k=>requested.includes(k));
    const selected=refresh?pending.slice(0,4):pending.filter(k=>!later.includes(k)&&(!covered||entry.current.includes(k))).slice(0,4);
    const deferred=pending.filter(k=>!selected.includes(k));
    const result=selected.length?guide.lookup({sections:selected}):{sections:{}};
    for(const k of selected)entry.seen.add(k);
    return {...result,...(reused.length?{alreadyProvided:reused}:{}),...(deferred.length?{deferred}:{}),
      ...(!selected.length||deferred.length?{notice:'请先写当前阶段。后续字段随进度提供，确需提前编辑或恢复缺失定义时指定模块并用 refresh=true。'}:{})};
  }
  return {begin,automatic,query,clear:()=>sessions.clear()};
}
