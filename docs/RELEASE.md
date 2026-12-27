# DSH 插件打包及 npm 发布规范

## 1. 固定标识
| 用途 | 固定值 |
| --- | --- |
| npm package、插件 bundle、浏览器 loader、settings slot | dsh-metaontic-cgi |
| cordis.patch 插件实例、配置表单 namespace | metaontic-cgi |
| preset 条目 | preset-metaontic-cgi-director |
| 用户可选 Agent preset ID | metaontic-cgi-director |
| npm registry（发布） | https://registry.npmjs.org/ |
| 源码仓库（当前 PR 目标） | https://github.com/wxsimon2022/dsh-metaontic-film |
| 计划仓库名（合并后单独重命名） | dsh-metaontic-cgi |

本次经明确授权进行一次性独立产品重命名；以上是新固定标识。此后不得因改显示名、发布版本或切换渠道而改唯一标识。旧标识不注册别名、不共享任务和配置；迁移见 [MIGRATION.md](MIGRATION.md)。不得依赖旧插件；所有能力由独立插件提供。保留一个 Agent。

## 2. 打包约定
- Node >=22.12.0，DSH >=0.2.0（声明值，实际最低可用版本需实机验收）。使用 npm + package-lock.json，禁止 @latest；更新依赖需同步锁文件。
- 源码维护在 src/，dist/ 由 scripts/build.mjs 从零构建；devDependencies 不进入成品运行时。
- package.json 须声明 main、exports 根入口/client/preset/locale/icon、dsh.bundle.patch 和 dsh.client(platform=web/inject)，files 白名单。
- cordis.patch.yml 声明插件实例、唯一导演预设及宿主原生工具。浏览器入口使用 DSH ModuleLoader；运行时不依赖开发机 node_modules。
- schema 依赖及客户端用 esbuild 打包；Markdown 提示词资源、locale、图标随包交付。不得把路径写死到开发机。
- 不得包括 .git、.env、npm token、私钥、用户配置、任务记录、真实生成结果、测试数据、临时日志、node_modules 或旧的 dist 成品。源码仓库也不提交 dist/tgz。
- 成品包含 package.json、dist、cordis.patch.yml、locale、presets/icons、icon.svg、README、plugin-detail.md、docs、第三方声明。
- npm 标准文件名 dsh-metaontic-cgi-<version>.tgz；若另行提供 DSH 本地安装包，使用同一经过验收的 tgz。

## 3. 构建与验收
从最新授权的目标分支及干净工作树开始：
```bash
npm ci
npm run check
npm pack --dry-run
npm pack
```
验证 npm pack 清单和实际 tgz 解包：入口、单 Agent、client、schema、规则、locales、icon、patch 齐全，无秘密或本机路径。普通构建/测试/打包不调用付费生成接口。
在支持的 DSH 桌面端安装实际 tgz，验证唯一预设、设置页保存/重启读取、拒绝/取消确认不提交；Win/macOS 分别实测。渠道生成、模型、费用仅在得到独立明确授权后验收。没有实机测试只能记录为未验证。

## 4. 版本规范
- 项目采用三段版本号 major.minor.patch，遵循项目约定：patch 到 100 进位 minor，minor 到 10 进位 major；如 0.1.99 → 0.2.0，0.9.99 → 1.0.0。版本不得倒退或覆盖。
- 当前版本见 package.json。仅在明确发版时同步更新 package.json、package-lock.json、变更记录、Git tag；版本发布前须核对 npm 现存版本。
- 不使用 @latest 安装开发测试版本；使用固定版本或同一次构建的 tgz。
- 同一版本只发布一次；npm 不允许覆盖既有版本。错误应发新版本并说明，不强推历史标签。

## 5. npm 正式发布（必须单独授权）
保留主分支现有公开包元数据（license: UNLICENSED），普通开发、PR 和构建不触发发布。实际 npm 发布前：
1. 确认用户授权、包名归属、公开范围、版本号、项目对外许可和发布账户；实际 GitHub 仓库完成重命名后更新 package.json repository.url 和本表的源码链接；确认真实宿主验收以及已知限制。未获授权不得执行 publish，也不得自动更改发布状态或许可。
2. 核验 npm 包名及当前远端版本、登录账户；使用 npm 安全登录/受保护的 CI 凭据，不能把 token 写入 Git、命令文档或聊天。
3. 仅在批准的发布提交中按需调整发布状态，并更新版本与锁文件；再次执行构建、自动测试、pack 和实际安装验证。
4. 使用同一个已验收 tgz 执行 `npm publish ./dsh-metaontic-cgi-<version>.tgz --access public --registry https://registry.npmjs.org/`。预发行版应显式使用 prerelease tag，不污染正式 dist-tag。
5. 发布后核对 npm 版本与包完整性；安装固定 npm 版本验证后再打相同版本 Git tag。未经明确授权不生成 GitHub Release、不部署、不自动发布。
