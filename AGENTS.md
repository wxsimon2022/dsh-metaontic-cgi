# 项目开发约定
- 单 Agent。专业模块按需加载，不新增导演、编剧、摄影等独立 Agent。
- 以用户意图和实际能力为准；不虚构生成、审批、任务、成片。
- 规则使用 Markdown 维护，模型执行和宿主适配独立；不要把渠道参数写进核心导演指令。
- 不依赖旧视频插件。没有经核实的 API 与用户授权前不实现付费提交。
- 每一阶段先自动测试及实际宿主验证；Windows/macOS 兼顾，测试报告明确范围。
- 只在用户明确要求时发布、部署和收费调用；开发任务不得自动发版。
- 提交前运行 npm run check、npm pack --dry-run，密钥、日志、成果、安装包和 dist 不入库。
- 打包与 npm 发布遵循 docs/RELEASE.md；同一标识保持稳定，锁定依赖版本。仓库推送不代表 npm 发布，未经明确批准不得修改发布状态或执行 npm publish。
- 正式发版以最新 master 和 docs/RELEASE.md 为准：按三段进位准备版本与 lock，检查已存在及审核中的 npm 版本和 Git 标签；仅经明确授权推送新的 `v*` 标签。默认 GitHub OIDC 无长期 Token。verify → publish → finalize：只有公开版本 SHA512 和 `latest` 均确认才算完整发版；已被 npm 接收后只重试 finalize，不重新发布、不移动旧标签。后续任何发版任务均遵循此流程。
