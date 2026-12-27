# MetaOntic Film · AI影视导演

全新独立 DSH 视频创作插件，单 Agent、模块化导演知识、Seedance 优先。与旧视频插件无运行时依赖。

## 当前开发能力（P0 + P1）
- 一个 DSH 原生 Agent 预设「AI影视导演」，使用宿主会话模型。
- 11 种题材策略、9 个专业知识模块、Seedance 2.0 / 2.5 系列适配及未知模型降级。
- 自主镜头语言选择、创意/剧本/分镜/提示词/改稿/审查。
- 文生视频、HTTPS 首帧图/首尾帧图生视频；图片全参考在明确启用渠道能力时可用。
- 支持 MetaOntic AI 中转默认渠道或火山方舟直连；真实 HTTP 提交、查询、局部任务持久化及 MP4 下载。
- 方案审核与逐段费用确认均通过 DSH 原生问答服务，缺失/拒绝/取消均不提交。任务提交不确定时禁止自动重发。
- DSH 原生插件设置页：默认只输入 API 密钥，高级设置支持火山直连、实际模型 ID、模型系列；配置原子保存。
- **尚未实测真实付费 API 与桌面 DSH；未实现素材上传、自动续拍和自动合成长视频。**

## 开发
Node.js 22.12+。开发依赖固定版本，构建时将 schema 和浏览器入口打包；运行时无额外 npm 依赖，DSH 宿主提供其原生预设。
```bash
npm ci
npm run check
npm pack --dry-run
npm pack
```
在 DSH 使用本地包安装能力，或解压开发 tgz 后按宿主本地目录安装方法。尚未进行真实桌面宿主安装验收，也未发布 npm。

## 视频接口配置
在 DSH 插件管理中打开 MetaOntic Film 的配置页，输入 MetaOntic AI API 密钥并保存。默认模型为 `doubao-seedance-2-0-mini-260615`（Seedance 2.0 mini）。不需要填写地址或模型；高级设置可切换火山方舟，填写实际模型 ID 或接入点与模型系列。切换渠道必须重新填对应密钥，避免跨渠道误用。保存后下一次制作读取当前配置；既有任务保持原配置绑定。

也支持宿主 config 字段 `apiKey` 或 DSH 进程环境变量 `METAONTIC_FILM_API_KEY`；直连环境方式需明确 `METAONTIC_FILM_PROVIDER=ark` 和实际模型 ID。密钥输入隐藏，保存到 DSH 宿主配置，不在对话、Git 或任务文件保存明文；宿主实际存储加密状态及真实设置页显示仍需实机验证。更多配置见 [生产逻辑](docs/PRODUCTION.md)。

## 插件标识与交付
- 宿主实例和配置命名空间：`metaontic-film`
- npm 包名、浏览器模块与设置槽标识：`dsh-metaontic-film`
- 唯一 Agent 预设：`metaontic-film-director`
- [DSH 打包及 npm 发布规范](docs/RELEASE.md)：未经明确授权不得实际发布。

## 示例
- 为民勤白兰瓜制作15秒横屏720P广告，真实田间摄影，无对白。
- 根据已有商品 HTTPS 参考图，设计并生成15秒 Seedance 图生视频。
- 只优化第三个镜头的运镜，不生成。
- 查询之前的任务，成功后下载原视频，不重做。

## 开发文档
[架构与路线图](docs/ARCHITECTURE.md) · [生产逻辑](docs/PRODUCTION.md) · [验收场景](docs/ACCEPTANCE.md) · [Seedance 官方资料核对](docs/SOURCES.md)
