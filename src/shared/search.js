// Fixed DSH search provider IDs. No model, endpoint or credentials are supplied by tool inputs.
export const searchLabels=Object.freeze({
  host:'跟随宿主', 'deepseek-search-api':'DeepSeek 搜索 API','deepseek-official':'DeepSeek 官方联网搜索'
});
export const searchReasons=Object.freeze({
  auth:'搜索认证失败，请检查宿主的搜索凭据',
  permission:'搜索权限不足，请检查搜索服务权限',
  billing:'搜索服务要求付费，请检查搜索账户的计费状态和可用额度',
  limit:'搜索请求受限，请稍后再试',
  endpoint:'搜索接口不可用，请检查搜索地址和接口类型',
  upstream:'搜索服务暂时异常',
  network:'无法连接搜索服务，请检查网络或代理',
  timeout:'商品资料检索超时',
  response:'搜索接口未返回可识别的搜索结果',
  unavailable:'搜索渠道未加载或不可用',
  credentials:'搜索渠道未就绪，请检查宿主搜索配置',
  empty:'搜索完成，未找到匹配资料',
  filtered:'检索结果缺少可引用的安全来源',
  unknown:'商品资料检索服务暂时不可用，未取得外部资料'
});
export function describeSearchFailure(d){
  const reason=Object.hasOwn(searchReasons,d?.reason)?searchReasons[d.reason]:searchReasons.unknown;
  return reason+(Number.isInteger(d?.httpStatus)&&d.httpStatus>=400&&d.httpStatus<=599?'（HTTP '+d.httpStatus+'）':'');
}

export const searchCheckChannel='/metaontic-cgi/search-status';
export function searchStatusText(report){
  const states={ready:'配置就绪',not_ready:'未就绪',unavailable:'不可用',unknown:'状态未知'};
  return [report.primary,report.backup].filter(Boolean).map((item,i)=>
    (i?'备用':'主渠道')+' · '+(searchLabels[item.channel]??'未知渠道')+' '+(states[item.state]??'状态未知')+
    (item.recentBillingError?'（最近一分钟收到 HTTP 402，请检查额度）':item.balanceStatus==='unknown'?'（余额未核实）':'')).join('。');
}
