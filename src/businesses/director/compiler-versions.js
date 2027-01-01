// Frozen project IDs are independent of the menu aliases "previous" and
// "compact". Keep rollback order, execution format and feature flags together.
const releases=[
  ['legacy',16,0],['v17',17,1],['v18',18,2],['v19',19,3],['v20',20,4],['previous',21,5],['compact',22,6],['product',23,7]
].map(([mode,n,format],i,all)=>Object.freeze({
  mode,id:'seedance-storyboard-v'+n,version:'v'+n,
  priorMode:all[i-1]?.[0],diagnostic:format?'seedance-execution-v'+format:'legacy',
  compact:format>0,layered:format>=2,timed:format>=3,commercial:format>=4,fullFrame:format>=5,soundDirection:format>=6
}));
export const currentCompiler=releases.at(-1);
export const findCompiler=id=>releases.find(c=>c.id===id);
export function compilerByMode(mode){
  const compiler=releases.find(c=>c.mode===mode);
  if(!compiler)throw Error('编译实验模式无效');
  return compiler;
}
export function executionProfile(version){
  const compiler=releases.find(c=>c.version===version&&c.compact);
  if(!compiler)throw Error('执行编译器版本无效');
  return compiler;
}
