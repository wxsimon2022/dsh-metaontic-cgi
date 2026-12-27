# MetaOntic Film · AI影视导演

全新独立 DSH 视频创作插件，单 Agent、模块化导演知识、Seedance 优先。与旧视频插件无运行时依赖。

## 当前开发能力（P0 + P1）
- 一个 DSH 原生 Agent 预设「AI影视导演」，使用宿主会话模型。
- 11 种题材策略、9 个专业知识模块、Seedance 2.0 / 2.5 系列适配及未知模型降级。
- 自主镜头语言选择、创意/剧本/分镜/提示词/改稿/审查。
- 文生视频、HTTPS 首帧图/首尾帧图生视频；图片全参考在明确启用渠道能力时可用。
- 支持 MetaOntic AI 中转默认渠道或火山方舟直连；真实 HTTP 提交、查询、局部任务持久化及 MP4 下载。
- 方案审核与逐段费用确认均通过 DSH 原生问答服务，缺失/拒绝/取消均不提交。任务提交不确定时禁止自动重发。
- **尚未实测真实付费 API 与桌面 DSH，未提供图形化设置页、素材上传、自动续拍和自动合成长视频。**

## 开发
Node.js 22.12+，无需 npm 三方依赖；DSH 宿主提供其原生预设。
```bash
npm run check
npm pack --dry-run
npm pack
```
在 DSH 使用本地包安装能力，或解压开发 tgz 后按宿主本地目录安装方法。尚未进行真实桌面宿主安装验收，也未发布 npm。

## 视频接口配置
默认渠道 MetaOntic AI，模型沿用用户原渠道的 Seedance 2.0 mini ID。启动 DSH 的实际进程需获得环境变量 `METAONTIC_FILM_API_KEY`；也支持宿主传入插件 config 对象字段 `apiKey`（宿主 UI 配置尚未实现/验证）。不在对话、Git 或任务文件保存明文密钥。
需要直连时显式设置 `METAONTIC_FILM_PROVIDER=ark` 和实际模型 ID；更多配置见 [生产逻辑](docs/PRODUCTION.md)。

## 示例
- 为民勤白兰瓜制作15秒横屏720P广告，真实田间摄影，无对白。
- 根据已有商品 HTTPS 参考图，设计并生成15秒 Seedance 图生视频。
- 只优化第三个镜头的运镜，不生成。
- 查询之前的任务，成功后下载原视频，不重做。

## 开发文档
[架构与路线图](docs/ARCHITECTURE.md) · [生产逻辑](docs/PRODUCTION.md) · [验收场景](docs/ACCEPTANCE.md) · [Seedance 官方资料核对](docs/SOURCES.md)
