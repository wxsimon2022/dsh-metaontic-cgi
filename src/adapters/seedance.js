// 官方系列的参考值仅用于设计校验；实际接口能力必须另由渠道核对。
const profiles=Object.freeze({
  'seedance-2.0':Object.freeze({minSeconds:4,maxSeconds:15}),
  'seedance-2.5':Object.freeze({minSeconds:4,maxSeconds:30}),
});
export function getPlanningProfile(modelFamily) {
  return Object.hasOwn(profiles,modelFamily)?profiles[modelFamily]:null;
}
