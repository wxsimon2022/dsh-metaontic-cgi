# DSH 插件打包及 npm 发布规范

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

## 4. 版本规范
- 项目采用三段正式版本号 major.minor.patch，第三位范围 0–99，第二位范围 0–9；第三位到 100 时归零并向第二位进一，第二位到 10 时归零并向第一位进一。例如 0.1.98 → 0.1.99 → 0.2.0；0.9.99 → 1.0.0。
- 正式 Git 标签统一为 `v<major>.<minor>.<patch>`（如 `v0.1.17`），无前导零、不接受预发行/构建后缀。标签、package.json、package-lock.json 顶层和根包版本必须一致；CI 检查包名、发布 registry 与公开范围不变。版本不得倒退或覆盖。
- `npm run release:next --silent` 只计算基于当前 package.json 的下一版，不改任何文件、不提交、不创建标签。

明确批准发版后，使用以下命令**先更新版本与锁文件**（示例采用 bash）：

```bash
npm version "$(npm run --silent release:next)" --no-git-tag-version --ignore-scripts
npm run release:check
```

提交版本变更和发布说明，合入 master，再推送与版本完全一致的新标签。CI 允许跨过未实际发布的内部开发版本，但不会发布比 npm 现有最高正式版本更低的版本，不会覆盖已存在版本。未明确批准发版时不得执行上述版本变更或创建标签。开发测试使用固定版本或同次构建 tgz，不使用 @latest。

## 5. Git 标签触发 npm 自动发布

### 一次性设置（仓库所有者）
长期发布默认使用 **npm Trusted Publishing（GitHub OIDC）**，不需要 npm Access Token。详细字段、首次发包和首次绑定验证见 [可信发布配置教程](NPM-TRUSTED-PUBLISH.md)。

1. 确认包 `dsh-metaontic-cgi` 的发布权限、公开范围、对外许可和需要的真实宿主验收。保持现有固定标识。
2. 对已存在的 npm 包，进入它的 Settings → Trusted publishing，选择 GitHub Actions，配置 owner `wxsimon2022`、repository `dsh-metaontic-cgi`、workflow filename `npm-publish.yml`、environment `npm-publish`，允许直接 `npm publish`。当前 npm 新配置要求首次成功发布在 2 天内完成，因此在准备好第一次真实发布时再绑定。
3. GitHub 上将 `npm-publish` 环境限制为授权发布标签，保护 master 与 `v*`。OIDC 模式无需任何 npm Secret；如果有旧变量 `NPM_PUBLISH_AUTH=bootstrap`，删除或改成 `oidc`。成功验证 OIDC 后，可从 npm 选择禁止传统 Token 发布，并删除 GitHub Secret/revoke npm automation token。
4. 若 npm 尚没有这个公开包，先进行一次用户授权的首次发布（本地 2FA，或显式仓库变量 `NPM_PUBLISH_AUTH=bootstrap` 加 GitHub Secret `NPM_TOKEN`）。bootstrap 只允许 registry 查无包时使用，一旦包已存在即拒绝；没有自动降级。首次发布后立即切回默认 OIDC 并按第2步配置。在 Token 模式时若旧 Token 不具备权限，须按 npm 正常账户/包权限处理，不能绕过安全规则。

### 正式发版
仅在版本变更已合入 master、测试/安装和版本归属确认后，由授权用户创建并推送**一个**新标签。标签名必须匹配该提交的实际版本；以下命令仅在明确要真实发布时执行：

```bash
git switch master
git pull --ff-only
VERSION=$(node -p "require('./package.json').version")
git tag -a "v$VERSION" -m "Release v$VERSION"
git push origin "v$VERSION"
```

`.github/workflows/npm-publish.yml` 仅响应新推送的正式版本标签（标签移除/移动、PR、普通分支推送和合并不发布）。验证 job 检查标签提交在 master 祖先链上、版本格式与 lock 文件、npm 已有版本、npm ci、构建、全部测试、dry-run 和实际成品 tarball 清单。通过后在独立 publish job 验证同一产物 SHA256，再次检查 registry；发布 job 使用 Node 24 并检查 Node >=22.14.0/npm >=11.5.1，只有该 job 获得 GitHub OIDC 权限；默认不注入 Token，显式 bootstrap 首发步骤才注入 Secret。使用已验收 tgz 和 `--ignore-scripts --access public --tag latest` 发布正式版本，发布后核对远端版本及 SHA512 integrity。Actions 按仓库串行执行；请等待一版完成再推下一标签。

版本已存在、标签无效、测试失败、包清单异常、OIDC 未配置/绑定过期、bootstrap Secret 缺失/过期或 registry 查询失败均停止，不发布或覆盖。发布后验证失败时可能已真实发布，先查 npm 版本和 Actions 日志，不重复推相同 tag；有未发布版本且修复后仍需发布时可重跑获授权的失败工作流。禁止强推历史标签。未经授权不生成 GitHub Release、不部署、不执行真实付费请求。普通开发、PR、打包不触发发布。

具体凭据说明参考 [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) 与 [npm access tokens](https://docs.npmjs.com/creating-and-viewing-access-tokens/) 和 [GitHub Actions npm publishing](https://docs.github.com/en/actions/tutorials/publish-packages/publish-nodejs-packages)。
