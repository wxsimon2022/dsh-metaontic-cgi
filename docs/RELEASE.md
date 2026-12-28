# DSH 插件打包及 npm 发布规范

**此文档是本仓库唯一有效的正式发版规范。** 仅允许 Git 正式版本标签触发 GitHub Actions 的 npm Trusted Publishing（OIDC）；旧的 Token、手工发布及其他备用方式全部废止。历史记录仅供审计，不是操作依据。配置教程仅维护可信发布绑定，不另设发版流程。

## 1. 固定标识
| 用途 | 固定值 |
| --- | --- |
| npm package、插件 bundle、浏览器 loader、settings slot | dsh-metaontic-cgi |
| cordis.patch 插件实例、配置表单 namespace | metaontic-cgi |
| preset 条目 | preset-metaontic-cgi-director |
| 用户可选 Agent preset ID | metaontic-cgi-director |
| npm registry（发布） | https://registry.npmjs.org/ |
| 源码仓库 | https://github.com/wxsimon2022/dsh-metaontic-cgi |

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

## 4. Tag 驱动版本规范（唯一版本来源）

- 项目采用三段正式版本号 major.minor.patch，第三位范围 0–99，第二位范围 0–9；第三位到 100 时归零并向第二位进一，第二位到 10 时归零并向第一位进一。例如 0.1.98 → 0.1.99 → 0.2.0；0.9.99 → 1.0.0。
- 正式 Git 标签统一为 `v<major>.<minor>.<patch>`（如 `v0.1.23`），无前导零、不接受预发行/构建后缀。**正式发布版本只取 Git Tag**，源码 package.json 与 lock 顶层/根包版本仍需内部一致，但只是开发版本，不要求与新 Tag 相等，也不再为了发版修改并提交它们。
- verify 阶段先校验标签、包名、固定仓库、registry、源码锁文件及 npm 是否已占用；在只读权限的临时 CI checkout 中执行 `node scripts/npm-release.mjs prepare "$GITHUB_REF_NAME"`，仅同步 package.json.version、package-lock.json.version 和 lock 根包 version，保持所有依赖版本与完整性不变。随后严格校验三处版本等于 Tag，再安装依赖、构建、测试、打包。实际 tgz 的 package.json、dist/build-info.json、文件名及 SHA512 均须匹配；publish/finalize 不再次同步版本、不重建包、不修改仓库。
- `npm run --silent release:next -- 0.1.22` 仅按给定版本计算进位；不可作为发版依据。正式发版先运行 `npm run --silent release:plan`，以远端及本地全部正式 Git 标签和公开 npm 正式版本中的最高值计算下一未占用版本，包括失败标签，**不以源码开发版本计算**。网络失败、版本异常或 registry 无法核实必须停止。
- 日常开发维护 [CHANGELOG.md](CHANGELOG.md) 中的用户可见变更说明。发版无需单独的版本 PR；待发布内容必须已合入最新 master，并验收代码与锁定依赖。npm Versions 审核中的版本可能尚未出现在公共 registry，人工核对后才可创建新 Tag。
- 历史失败标签（例如旧流程 v0.1.21、v0.1.22）必须保留。不可删除、移动、覆盖、重跑错误上传或重新发布，下一标签必须取自最新 master 已合入的新流程。新流程不改变历史标签所包含的旧工作流。

## 5. Git 标签触发 npm 自动发布

### 发布前置条件

本包已通过 npm Trusted Publishing 完成正式发布（v0.0.6 的 verify、publish、finalize 均成功，且核实 npm `latest` 为 0.0.6）。保持同一 npm 包、GitHub 仓库、工作流与 environment 绑定：详细字段见 [可信发布配置教程](NPM-TRUSTED-PUBLISH.md)。

- 唯一认证方式为 GitHub OIDC；不配置或读取长期 npm 发布凭据。禁止从本地、普通 CI、非正式标签直接发布，也禁止绕过项目发布门禁。
- npm 包必须已存在；registry 查询失败、可信发布配置失效或 OIDC 不可用时停止发布，修复原绑定后再继续。
- GitHub 的 `npm-publish` 环境仅允许授权的正式发布标签；保护 master 及版本标签。npm 侧须允许 `npm publish` 与 `npm dist-tag`。不引入其他发布工作流。

### 正式发版
经明确授权发布，且待发布功能已合入 master、完成测试/安装验收后，由授权用户创建并推送**一个**新正式标签。先核对 [npm Versions](https://www.npmjs.com/package/dsh-metaontic-cgi?activeTab=versions)（包括 Validating/审核中）及 Actions，确认前一版已结束、目标版本未被接收。用以下命令只从最新干净 master 计划和预检；仅在明确要真实发布且人工核对通过时执行整个命令序列。

```bash
git switch master
git pull --ff-only
git status --short # 必须干净
VERSION=$(npm run --silent release:plan) || exit 1
npm run release:preflight -- "v$VERSION" || exit 1
# 人工核对 npm Versions / Actions 及已授权目标；预检本身不授权发布。
git tag -a "v$VERSION" -m "Release v$VERSION"
git push origin "v$VERSION"
```

不再执行 npm version、不为发版单独提交版本文件、不使用源码 package.json.version 决定 Tag。不修改历史标签。`release:preflight` 只读检查 HEAD 为远端 master、工作树干净、标签为下一未占用版本、npm 未存在且不回退；仍需复核审核中版本。网络失败必须停止。

`.github/workflows/npm-publish.yml` 仅响应新推送的正式版本标签（标签移除/移动、PR、普通分支推送和合并不发布）。Actions 按仓库串行执行；请等待一版完成并确认 latest 后再推下一标签。

### 自动化发版状态（verify → publish → finalize）

| 阶段 | 实际动作 | 完成含义 |
| --- | --- | --- |
| verify | Node 22，检查 master 祖先、标签和发布身份、registry；仅在临时 checkout 按 Tag 同步根包三处版本，严格校验，npm ci、构建、测试、dry-run、实际 tgz 白名单、内部版本及 SHA512/SHA256 | 产物验收通过，尚未发布 |
| publish | 下载同一产物、检查 SHA256、再次查 registry；Node 24（可信发布最低 Node 22.14.0、npm 11.5.1），仅 OIDC `npm publish <tgz> --ignore-scripts --access public --tag latest` | npm 已接收上传；新版本可能仍在自动审核，不能直接宣布上架 |
| finalize | 独立下载同一产物；等待版本公开、核对 SHA512；检查包元数据及 `latest`；若指向旧版/缺失且新版本为最高正式版本，使用 OIDC `npm dist-tag add dsh-metaontic-cgi@<version> latest`；最后重新验证 `latest` 和 SHA512 | 公开版本可安装，且默认安装指向该版本 |

仅 publish 与 finalize 具备 `id-token: write`，共用固定的 `npm-publish` 环境，不注入 npm Token；publish 和需要写入 latest 的步骤必须具备 GitHub OIDC 身份。收尾的 dist-tag 写入使用固定 npm 11.21.3（OIDC dist-tag 支持 npm 11.21.0+ 或 12.2.0+），只允许 `latest`、本次已验证的包及版本；写入前重新读 registry，任何更高正式版本、异常标签或完整性不符均禁止推进。若 latest 已正确，跳过写入。

本地 `npm publish` 的生命周期脚本会主动报错，阻止误从源码目录发布；CI 仅发布已经过 verify 验收的同一 tgz，不执行其生命周期脚本。不得使用参数或其他客户端绕过该约定；该脚本不是 npm 账号级访问控制。

发布后公开查询每 15 秒重试，版本/包元数据各最多等待 10 分钟，latest 更新后最多等待 3 分钟。404、408、429、5xx 或临时网络故障予以等待，权限异常、元数据异常、SHA512 不一致则立即阻断。若超时，finalize 明确提示仍待核实；publish 已成功的状态不会被改写。Actions Summary 仅在公开版本完整性和 latest 都核验后标记完整发布。

### 异常恢复与操作边界

- 版本已存在、标签无效或低于更高正式 Git 标签、源码包与锁文件自身不一致、测试失败、包清单异常、OIDC 未配置/绑定过期或 registry 预检失败均停止，不发布或覆盖。
- 上传阶段失败：查日志和 npm Versions（包含审核中），只有确认未被接收且修复问题后，才能重试已授权标签的失败发布任务。
- 上传成功但 finalize 失败：**仅重跑失败的 finalize job**，不重跑 publish、不重新推标签。审核未通过/尚在 Validating 时等待；若 SHA512 不一致或 npm 显示更高版本，先人工核对，不自动推进。
- 历史标签与旧工作流的发布记录仅供核对，禁止重跑其上传步骤或执行旧的修复命令。遗留异常若无法通过当前独立 finalize 解决，停止并提交维护者核查，不切换认证方式，不重发已接受版本。
- 只在 `latest` 和公开版本都确认后报告完整发版成功；若 npm 已接收上传但尚在审核或标签同步，报告该状态。禁止强推历史标签。若平台需同时创建 GitHub Release 才能创建标签，必须获得额外明确授权；未经授权不生成 GitHub Release、不部署、不执行真实付费请求。普通开发、PR、打包不触发发布。

具体凭据说明参考 [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) 与 [GitHub Actions npm publishing](https://docs.github.com/en/actions/tutorials/publish-packages/publish-nodejs-packages)。
