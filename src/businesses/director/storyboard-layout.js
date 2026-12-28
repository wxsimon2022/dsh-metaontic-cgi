import {isDeepStrictEqual} from 'node:util';
import {visualBibleSchema,storyboardSiblingSchemas} from './storyboard-schema.js';

const own=(value,key)=>Object.hasOwn(value,key);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const type=value=>value===undefined?'missing':value===null?'null':Array.isArray(value)?'array':typeof value;
const root='storyboard.visualBible';
const issue=(path,message,expected,actualType)=>({
  code:'STORYBOARD_LAYOUT_INVALID',severity:'error',path,message,expected,actualType,
  recommendation:'按该字段契约修正原分镜，分块草稿使用 cgi_director_compile_draft 重新编译；短结构兼容入口仍为 cgi_director_compile。'
});

export class StoryboardLayoutError extends Error{
  constructor(issues){
    super('视觉一致性档案格式无效：'+issues.map(i=>i.path+' '+i.message).join('；'));
    this.name='StoryboardLayoutError';
    this.issues=issues;
  }
}

// Report only schema-defined paths and types, never raw values or arbitrary
// names that might contain user data. Existing semantic checks still run.
function inspect(value,schema,path,issues){
  if(issues.length>=12)return;
  const actual=type(value),expected=schema.type;
  const add=(message,want=expected)=>issues.push(issue(path,message,want,actual));
  if(expected==='object'&&!record(value)||expected==='array'&&!Array.isArray(value)||
    expected==='string'&&typeof value!=='string'||expected==='integer'&&!Number.isSafeInteger(value)){
    add(actual==='missing'?'缺少必填字段':'字段类型不匹配');return;
  }
  if(schema.enum&&!schema.enum.includes(value)){add('字段取值不在允许范围内',schema.enum.join(' / '));return;}
  if(expected==='object'){
    const fields=schema.properties;
    if(Object.keys(value).some(k=>!own(fields,k)))add('存在不支持的额外字段','仅允许 '+Object.keys(fields).join(', '));
    for(const key of schema.required??[]){
      if(!own(value,key)||value[key]===undefined){
        if(issues.length>=12)return;
        issues.push(issue(path+'.'+key,'缺少必填字段',fields[key].type,'missing'));
      }
    }
    for(const [key,child] of Object.entries(fields)){
      if(own(value,key)&&value[key]!==undefined)inspect(value[key],child,path+'.'+key,issues);
    }
  }else if(expected==='array'){
    if(value.length<(schema.minItems??0)||value.length>(schema.maxItems??Infinity)){
      add('数组数量超出允许范围',(schema.minItems??0)+'–'+(schema.maxItems??'不限')+' 项');return;
    }
    value.forEach((item,i)=>inspect(item,schema.items,path+'['+i+']',issues));
  }
}

// Accept a misplaced sibling only when moving it is unambiguous. Duplicated
// but identical values can be collapsed; conflicting values must be revised.
// Never invent defaults, erase unknown fields, or alter assets or shot content.
export function normalizeStoryboardLayout(value){
  if(!record(value))return {storyboard:value,repairs:[]}; // existing root guard
  const source=value.visualBible;
  if(!record(source)){
    throw new StoryboardLayoutError([issue(root,'必须为包含 style、subjects、locations 的对象','object',type(source))]);
  }
  const storyboard={...value},visualBible={...source},repairs=[],issues=[];
  for(const key of Object.keys(storyboardSiblingSchemas)){
    if(!own(source,key))continue;
    const from=root+'.'+key,to='storyboard.'+key;
    if(own(value,key)&&!isDeepStrictEqual(value[key],source[key])){
      issues.push(issue(from,'与 '+to+' 内容冲突；请保留唯一明确的同级字段',to,type(source[key])));
      continue;
    }
    inspect(source[key],storyboardSiblingSchemas[key],to,issues);
    storyboard[key]=source[key];delete visualBible[key];
    repairs.push({from,to});
  }
  if(issues.length)throw new StoryboardLayoutError(issues);
  inspect(visualBible,visualBibleSchema,root,issues);
  if(record(storyboard.visualDesign)&&own(storyboard.visualDesign,'creativeSelection'))inspect(storyboard.visualDesign.creativeSelection,storyboardSiblingSchemas.visualDesign.properties.creativeSelection,'storyboard.visualDesign.creativeSelection',issues);
  if(issues.length)throw new StoryboardLayoutError(issues);
  return {storyboard:{...storyboard,visualBible},repairs};
}

export function storyboardLayoutFailure(error,fields={}){
  if(!(error instanceof StoryboardLayoutError))throw error;
  return {...fields,status:'needs_revision',code:'STORYBOARD_LAYOUT_INVALID',canPrepare:false,
    quality:{readyForReview:false,issues:error.issues},
    notice:'请在当前对话内部按 quality.issues 的字段路径修正源分镜并重新编译，保留用户已确认的画幅、时长、创意与素材。无需用户处理技术格式。未保存、未调用生成渠道、未扣费。'};
}
