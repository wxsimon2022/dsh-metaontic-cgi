// Only the host question service can select the illustrative path. The result
// grants no permission to generate, approve an asset or charge the user.
export function createResearchChoice(ask){
  const decisions=new Map();
  async function choose(owner,creation,turn,exec,strict){
    const key=JSON.stringify([owner,creation,turn,strict]);
    if(!decisions.has(key)){
      if(decisions.size>=64)decisions.delete(decisions.keys().next().value);
      const choices=[{id:'upload',label:'上传商品实拍图'}];
      if(!strict)choices.push({id:'illustrate',label:'先做创意示意',description:'外观尚未核实，仅设计分镜，生成前另行确认。'});
      decisions.set(key,ask(exec,{id:'cgi_research_source',header:'商品外观依据',
        question:strict?'检索未取得可用资料。按实物还原需要商品照片，请上传或暂停。':'检索未取得可用资料。请选择商品外观依据。',
        choices,rejectLabel:'暂停创作'}).then(answer=>answer?.choice==='illustrate'&&!strict?'illustrate':answer?.choice==='upload'?'upload':'pause'));
    }
    const choice=await decisions.get(key);
    if(choice==='illustrate')return {nextAction:'illustrate',notice:'用户选择创意示意，保留未知项，不得声称已查证或已授权生成。'};
    return {nextAction:choice==='upload'?'await_upload':'pause',stopRetry:true,
      notice:choice==='upload'?'等待用户上传商品图，再继续当前简报。':'本轮暂停。不要自动重试或在正文追问。'};
  }
  return {choose,clear:()=>decisions.clear()};
}
