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
  function lookup(input){
    const requested=input?.sections;
    if(!Array.isArray(requested)||requested.length<1||requested.length>names.length||
      requested.some(key=>typeof key!=='string'||!Object.hasOwn(sections,key))||Object.keys(input).some(k=>k!=='sections'))
      throw Error('请用 sections 一次指定要查的草稿模块：'+names.join('、'));
    const result={};
    for(const key of new Set(requested)){
      const identity=lists[key]?.[0];
      result[key]={...(identity?{entryId:identity}:{}),...describe(sections[key],identity)};
    }
    const section=requested[0],first=result[section];
    return {
      sections:result,
      usage:'required 是该对象存在时的必填子字段。entryId 在包顶层传，代替 id 或 shotId。path 相对模块，用点连接，不写 fields。indexed 数组按 0、1 顺序写子路径；texts 每次最多12项。text 每段最多240字符。示例只示范格式，不作为商品事实。',
      example:{section,...(first.entryId?{entryId:'example1'}:{}),fields:[sampleField(first)]}
    };
  }
  // Each milestone is derived from the staged draft, so retries and resumed
  // sessions need no separate progress cache.
  function stage(source){
    const s=source.storyboard;
    if(s.shots.length||s.visualDesign?.motionDesign?.events?.length)return 4;
    if(s.visualDesign?.creativeSelection||s.visualDesign?.approach)return 3;
    if(s.campaign||s.editorial)return 2;
    if(s.visualBible.subjects.length||s.visualBible.locations.length)return 1;
    return 0;
  }
  const stages=[['treatment','style','subject','location'],['editorial','campaign'],['visualDesign','motionArt'],['shot','effect','motionEvent']];
  function guide(source,previous){
    const index=stage(source);
    if(previous&&index<=stage(previous))return {};
    const next=stages[index];
    return {
      ...(next?{fieldGuide:lookup({sections:next}).sections}:{}),
      fieldHelp:'缺少字段定义时调用 cgi_director_draft_fields，sections 可一次查多个模块。按 fields 下的相对路径写入，数组用数字索引，entryId 代替条目 ID。不得用假字段或枚举试写。'
    };
  }
  return {parameters,lookup,guide};
}
