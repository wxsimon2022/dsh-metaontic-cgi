// Adapt only schema-declared lists at the host boundary. Business validators,
// authorization and provider payloads continue to consume canonical arrays.
function adapt(schema){
  if(schema?.type==='array'){
    const child=adapt(schema.items);
    const {minItems=0,maxItems,uniqueItems,description}=schema;
    const indexed={type:'object',description:'按连续数字键传对象，从 "0" 开始。'+(description??''),
      minProperties:minItems,...(maxItems===undefined?{}:{maxProperties:maxItems}),
      additionalProperties:child?.schema??schema.items};
    return {schema:indexed,read(value,path){
      // Existing decoded callers keep their original validation path.
      if(Array.isArray(value))return value;
      if(!value||typeof value!=='object')throw Error(path+' 请按从 0 开始的数字键写入');
      const n=Object.keys(value).length;
      if(n<minItems||n>maxItems)throw Error(path+' 条目数不符合限制');
      const list=[];
      for(let i=0;i<n;i++){
        if(!Object.hasOwn(value,i))throw Error(path+' 数字键需从 0 连续递增，缺少 '+i);
        list.push(child?child.read(value[i],path+'.'+i):value[i]);
      }
      if(uniqueItems&&new Set(list.map(v=>JSON.stringify(v))).size!==n)throw Error(path+' 条目不能重复');
      return list;
    }};
  }
  if(schema?.type!=='object'||!schema.properties)return;
  const properties={...schema.properties},children=[];
  for(const [key,field] of Object.entries(properties)){
    const child=adapt(field);
    if(!child)continue;
    children.push([key,child]);
    properties[key]=child.schema;
  }
  if(!children.length)return;
  return {schema:{...schema,properties},read(value,path){
    if(!value||typeof value!=='object'||Array.isArray(value))return value;
    const out={...value};
    for(const [key,child] of children)if(Object.hasOwn(value,key)&&value[key]!==undefined)
      out[key]=child.read(value[key],path+'.'+key);
    return out;
  }};
}
export function productionInput(tool){
  const input=adapt(tool.parameters);
  if(!input)return tool;
  return {...tool,parameters:input.schema,execute(args,...rest){
    return tool.execute(input.read(args,tool.name),...rest);
  }};
}
