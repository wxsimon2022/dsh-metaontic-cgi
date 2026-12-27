import {AGENT_ID,SCENES,TASKS,MODELS,KNOWLEDGE} from '../core/manifest.js';
import {corePrompt,loadRules} from '../core/prompt-loader.js';
import {validatePlan} from '../core/plan-validator.js';
import {createVideoTools} from './video-tools.js';

export function selectedPreset(context,ctx) {
  const agent=context?.agent, session=agent?.session;
  if(!session) return null;
  for(const owner of [agent?.ctx,ctx]) {
    try{
      const service=owner?.get?.('agentPresets');
      if(typeof service?.presetForSession==='function') return service.presetForSession(session)??null;
    }catch{return null;}
  }
  return session.header?.agentPreset??null;
}
export const isDirector=(context,ctx)=>selectedPreset(context,ctx)===AGENT_ID;
const str={type:'string'}, int={type:'integer'};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
function guard(exec,ctx){if(!isDirector(exec,ctx))throw new Error('请切换至 AI影视导演预设再使用该工具。');}
export function makeTools(ctx,config={},dependencies={}) {
  return [
    {
      name:'film_director_rules', description:'只读加载本次创作需要的摄影、场景、Seedance规则，无生成、网络、计费。按主要题材、当前任务及实际模型系列选择。',
      parameters:object({
        scene:{type:'string',enum:SCENES},task:{type:'string',enum:TASKS},modelFamily:{type:'string',enum:MODELS},
        auxiliaryScenes:{type:'array',maxItems:2,items:{type:'string',enum:SCENES}},
        extras:{type:'array',maxItems:3,items:{type:'string',enum:KNOWLEDGE}}
      },['scene','task','modelFamily']),
      execute(args,exec){guard(exec,ctx);return loadRules(args);},
    },
    {
      name:'film_director_validate', description:'只读检查结构化分镜时间轴、生成段合法时长和素材引用。不会执行生成或评估实际成片。',
      parameters:object({
        totalDurationMs:int,modelFamily:{type:'string',enum:MODELS},
        shots:{type:'array',items:object({id:str,startMs:int,endMs:int,purpose:str},['id','startMs','endMs','purpose'])},
        segments:{type:'array',items:object({id:str,startMs:int,endMs:int,prompt:str,referenceIds:{type:'array',items:str}},['id','startMs','endMs','prompt','referenceIds'])},
        references:{type:'array',items:object({id:str,kind:{type:'string',enum:['image','video','audio']},role:str},['id','kind','role'])},
      },['totalDurationMs','modelFamily','shots','segments','references']),
      execute(args,exec){guard(exec,ctx);return validatePlan(args);},
    },
    ...createVideoTools(ctx,config,guard,dependencies),
  ];
}
export function mount(ctx,config={},dependencies={}) {
  const cleanups=[];
  const add=fn=>{if(typeof fn==='function')cleanups.push(fn);};
  let disposed=false;
  function dispose(){
    if(disposed)return;disposed=true;
    for(const fn of cleanups.reverse())try{fn();}catch{ctx.logger?.warn?.('MetaOntic Film 清理失败');}
  }
  try {
    // 启动时校验核心资源存在，避免发布空提示词。
    corePrompt();
    add(ctx.inject(['systemPrompt'],promptCtx=>promptCtx.systemPrompt.section({
      name:'plugin:metaontic-film',order:5200,
      text:context=>isDirector(context,ctx)?corePrompt():'',
    })));
    for(const tool of makeTools(ctx,config,dependencies)) {
      add(ctx.tools.register({
        output:{
          schema:{type:'object'},
          render(_args,value){return [{type:'text',text:JSON.stringify(value)}];},
        },
        ...tool,
      }));
    }
    return dispose;
  } catch(error){dispose();throw error;}
}
