import {searchCheckChannel,searchLabels} from '../shared/search.js';

// Owner-only diagnostics. No search terms, credentials or network queries.
export function registerSearchCheck(ctx,research){
  return ctx.inject(['connection','webServer'],scope=>{
    scope.connection.rpc.handle(searchCheckChannel,async(method,payload,signal,peer)=>{
      if(peer?.principal?.kind!=='owner'||method!=='check'||typeof payload?.channel!=='string'||
        !Object.hasOwn(searchLabels,payload.channel)||typeof payload.fallback!=='boolean')
        return {ok:false,error:{code:'search/invalid',message:'无法检查该渠道',details:{}}};
      const {channel,fallback}=payload;
      return {ok:true,value:await research.check({signal},{channel,fallback})};
    });
  });
}
