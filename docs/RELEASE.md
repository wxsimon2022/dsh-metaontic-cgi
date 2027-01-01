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

## 3. 开发阶段的构建与验收
以下步骤供开发测试使用，发版时无需重复执行。开发验收从干净工作树开始。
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
- 用户未指定版本时，同步远端 master 和正式标签，按本地及远端最高正式标签递增，包括失败标签。可用 `npm run --silent release:next -- <去掉 v 的版本号>` 计算进位。用户指定的版本也必须符合下一版本规则，禁止覆盖、回退、删除或移动历史标签。
- 日常开发维护 [CHANGELOG.md](CHANGELOG.md)，发版时无需单独修改版本文件、提交或创建 PR。

## 5. Git 标签触发 npm 自动发布

### 日常发版

用户明确要求“发版”即授权执行一次。以最新远端 master 为目标，创建并推送一个正式标签。无需切换分支、清理工作区或提交本地改动。以下命令中的 `TAG` 为已选定的完整标签名（含 v）。

```bash
git fetch --tags origin refs/heads/master:refs/remotes/origin/master || exit 1
git tag -a "${TAG:?}" -m "Release $TAG" refs/remotes/origin/master &&
git push origin "refs/tags/$TAG"
```

fetch 失败时停止。未指定版本时在 fetch 成功后选取版本，再执行后两条命令。推送成功即完成本次操作，报告标签和提交，说明 npm 和 GitHub 发行版由 CI 接手。无需再次确认、运行本地测试或打包、安装验收、人工查看 npm Versions 或 Actions，也无需等待 CI。`release:plan` 和 `release:preflight` 仅供排查时选用。推送失败时先确认远端状态，禁止强推或自动换号重发。

### CI 自动发布

仅允许 GitHub Actions 通过 npm Trusted Publishing（OIDC）发布，沿用 `npm-publish` 环境及[可信发布绑定](NPM-TRUSTED-PUBLISH.md)。禁止本地发布、长期 npm Token 和备用发布方式。

`.github/workflows/npm-publish.yml` 仅响应新推送的正式版本标签（标签移除/移动、PR、普通分支推送和合并不发布）。Actions 按仓库串行执行；每次授权只推送一个标签。

`verify` 在完整检出后、改写版本前自动执行预检。标签指向的提交、HEAD 与检出时的远端 master 必须一致，CI 工作树须干净。`docs/CHANGELOG.md` 的“待发布”章节至少应有一条以 `- ` 开头的说明。计算下一版本时仅排除本次推送的标签，保留其他正式标签（含失败标签）及 npm 公开正式版本。跳号、回退和重复版本均阻止上传。公开 registry 可能暂未列出审核中的版本，上传状态不明时按异常恢复流程处理。

### 自动化发版状态（verify → publish → finalize → github-release）

| 阶段 | 实际动作 | 完成含义 |
| --- | --- | --- |
| verify | Node 22，执行 `ci-preflight`，检查最新 master、标签、发布身份、锁文件、发布说明和公开 registry；仅在临时 checkout 按 Tag 同步根包三处版本，严格校验，npm ci、构建、测试、dry-run、实际 tgz 白名单、内部版本及 SHA512/SHA256 | 产物验收通过，尚未发布 |
| publish | 下载同一产物、检查 SHA256、再次查 registry；Node 24（可信发布最低 Node 22.14.0、npm 11.5.1），仅 OIDC `npm publish <tgz> --ignore-scripts --access public --tag latest` | npm 已接收上传；新版本可能仍在自动审核，不能直接宣布上架 |
| finalize | 独立下载同一产物；等待版本公开、核对 SHA512；检查包元数据及 `latest`；若指向旧版/缺失且新版本为最高正式版本，使用 OIDC `npm dist-tag add dsh-metaontic-cgi@<version> latest`；最后重新验证 `latest` 和 SHA512 | 公开版本可安装，且默认安装指向该版本 |
| github-release | 下载同一份已验证的 npm 包，再次核对 npm latest、SHA512 和标签提交，上传发行版草稿并核对三份附件的 SHA256 | 发布正式版并核对 GitHub 最新版入口 |

### GitHub 发行版和固定下载

仅此任务获得 `contents: write`，仅发布步骤使用短期 GitHub Token。使用已存在的正式标签，不重新构建安装包。取当前标签与上一正式标签之间“待发布”章节新增的条目作为中文说明。创建成功后直接使用返回的发行版 ID，不依赖列表立即刷新。附件和 latest 同步延迟时仅重试读取，累计退避最多各 30 秒。仅补齐相同草稿缺少的附件，已有附件内容冲突则停止。

- [最新版安装包](https://github.com/wxsimon2022/dsh-metaontic-cgi/releases/latest/download/dsh-metaontic-cgi.tgz) 与带版本号的安装包字节相同。
- [最新版 SHA256SUMS](https://github.com/wxsimon2022/dsh-metaontic-cgi/releases/latest/download/SHA256SUMS) 列出上述两个文件名及摘要。单独下载其中一份时可用 `sha256sum --ignore-missing -c SHA256SUMS`。
- [全部发行版](https://github.com/wxsimon2022/dsh-metaontic-cgi/releases) 可下载特定版本，地址格式为 `https://github.com/wxsimon2022/dsh-metaontic-cgi/releases/download/vX.Y.Z/dsh-metaontic-cgi-X.Y.Z.tgz`。流水线变更从下一个正式标签生效，不自动补建旧版。

### npm 权限与校验

仅 publish 与 finalize 具备 `id-token: write`，共用固定的 `npm-publish` 环境，不注入 npm Token；publish 和需要写入 latest 的步骤必须具备 GitHub OIDC 身份。收尾的 dist-tag 写入使用固定 npm 11.21.3（OIDC dist-tag 支持 npm 11.21.0+ 或 12.2.0+），只允许 `latest`、本次已验证的包及版本；写入前重新读 registry，任何更高正式版本、异常标签或完整性不符均禁止推进。若 latest 已正确，跳过写入。

本地 `npm publish` 的生命周期脚本会主动报错，阻止误从源码目录发布；CI 仅发布已经过 verify 验收的同一 tgz，不执行其生命周期脚本。不得使用参数或其他客户端绕过该约定；该脚本不是 npm 账号级访问控制。

发布后公开查询每 15 秒重试，版本/包元数据各最多等待 10 分钟，latest 更新后最多等待 3 分钟。404、408、429、5xx 或临时网络故障予以等待，权限异常、元数据异常、SHA512 不一致则立即阻断。若超时，finalize 明确提示仍待核实；publish 已成功的状态不会被改写。npm 校验结果与 GitHub 发行版结果分别记录，两个阶段通过后才算完整发布。

### 异常恢复与操作边界

- GitHub 发行版步骤失败时，在原产物有效期内只重跑失败的 github-release 任务。不得重新上传 npm、移动标签、删除历史附件或覆盖不匹配的发行版。
- 版本已存在、标签无效或低于更高正式 Git 标签、源码包与锁文件自身不一致、测试失败、包清单异常、OIDC 未配置/绑定过期或 registry 预检失败均停止，不发布或覆盖。
- 上传阶段失败：查日志和 npm Versions（包含审核中），只有确认未被接收且修复问题后，才能重试已授权标签的失败发布任务。
- 上传成功但 finalize 失败：**仅重跑失败的 finalize job**，不重跑 publish、不重新推标签。审核未通过/尚在 Validating 时等待；若 SHA512 不一致或 npm 显示更高版本，先人工核对，不自动推进。
- 历史标签与旧工作流的发布记录仅供核对，禁止重跑其上传步骤或执行旧的修复命令。遗留异常若无法通过当前独立 finalize 解决，停止并提交维护者核查，不切换认证方式，不重发已接受版本。
- 只在 `latest` 和公开版本都确认后报告完整发版成功；若 npm 已接收上传但尚在审核或标签同步，报告该状态。禁止强推历史标签。若平台需同时创建 GitHub Release 才能创建标签，必须获得额外明确授权；除上述已授权正式标签的自动发行外，不擅自生成 GitHub Release、不部署、不执行真实付费请求。普通开发、PR、打包不触发发布。

具体凭据说明参考 [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) 与 [GitHub Actions npm publishing](https://docs.github.com/en/actions/tutorials/publish-packages/publish-nodejs-packages)。
