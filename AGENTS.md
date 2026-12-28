# 项目开发约定
- 单 Agent。专业模块按需加载，不新增导演、编剧、摄影等独立 Agent。
- 以用户意图和实际能力为准；不虚构生成、审批、任务、成片。
- 规则使用 Markdown 维护，模型执行和宿主适配独立；不要把渠道参数写进核心导演指令。
- 不依赖旧视频插件。没有经核实的 API 与用户授权前不实现付费提交。
- 每一阶段先自动测试及实际宿主验证；Windows/macOS 兼顾，测试报告明确范围。
- 只在用户明确要求时发布、部署和收费调用；开发任务不得自动发版。
- 提交前运行 npm run check、npm pack --dry-run，密钥、日志、成果、安装包和 dist 不入库。
- **唯一正式发版规范：[docs/RELEASE.md](docs/RELEASE.md)**。每次发布任务必须先读取它，任何旧文档、历史对话、旧标签或旧脚本都不能作为发版依据。以 Git Tag 为唯一正式版本来源；只允许最新 master 完成代码、锁文件和发布说明核对及验收，取得明确授权后，必须先用 release:plan 读取远端、本地标签与公开 npm 版本，再执行 release:preflight 并核对审核中版本；通过后创建并推送一个新正式版本标签。verify 在临时 CI checkout 自动同步三处根包版本，不修改或提交源码版本，由 GitHub Actions 的 npm Trusted Publishing（OIDC）发布；禁止直接/本地发布、长期 Token 或其他备用发布方式。遵守第三位满100进第二位、第二位满10进第一位；禁止覆盖、回退或改动历史标签。verify → publish → finalize 全部完成、公开版本 SHA512 与 npm `latest` 均核实才算发版成功。已接受上传后只重试失败的 finalize，不再发布。不经明确授权不得额外创建 GitHub Release。
