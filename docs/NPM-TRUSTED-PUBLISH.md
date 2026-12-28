# MetaOntic CGI 长期自动发布配置教程

适用于 `wxsimon2022/dsh-metaontic-cgi`。正式发版由 Git 版本标签触发，默认采用 npm Trusted Publishing（GitHub Actions OIDC 短期身份凭据），无需长期 npm Token。**本教程不自动发布、配置账号或改变权限。请在计划正式发版时操作。**

## 1. 首先确认 npm 包已经存在

打开 [dsh-metaontic-cgi 的 npm 包页面](https://www.npmjs.com/package/dsh-metaontic-cgi)，登录拥有该包维护权限的 npm 账号。

- 如果可以进入该包 Settings，直接从第2步开始。
- 如果包从未注册/发布，还不能对它设置 Trusted Publisher。只需首次使用正常 2FA 或临时 Token 发布，之后即可长期走 OIDC，不需要长期保留 Token。详见第6步。
- 已有包但没有维护权限，需要先取得包所有者授权，不要重新注册或更换包名。

## 2. GitHub 环境配置

进入 [仓库 Settings → Environments](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/environments)。

创建或选择环境，名称必须是 **npm-publish**。在 deployment branches/tags（部署分支和标签）配置中，推荐只允许受保护的正式标签 `v*`。若想推标签后自动发版，不新增 required reviewers；若要求每次人工审批，可按团队需要设审批，但自动发布会等待审批。

保护 `master` 与 `v*` 标签，限制正式 tag 的创建和修改权限，只让有发版权限的用户操作。

进入 [仓库 Actions Variables](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/variables/actions)。`NPM_PUBLISH_AUTH` 不需创建；如果因首次发包曾配置为 `bootstrap`，删除该变量或改为 `oidc`。环境同名变量也需要清理。

## 3. npm Trusted Publisher 配置

登录 npm，进入包 `dsh-metaontic-cgi` 的 **Settings → Trusted publishing**，选择 Add trusted publisher / GitHub Actions。

准确填写：

| 配置字段 | 填写值 |
| --- | --- |
| CI provider | GitHub Actions |
| Organization or user | wxsimon2022 |
| Repository | dsh-metaontic-cgi |
| Workflow filename | npm-publish.yml |
| Environment name | npm-publish |
| Allowed actions | 勾选 `Allow npm publish` 与 `Allow npm dist-tag` |

Workflow filename 只填文件名，不能填写 `.github/workflows/npm-publish.yml` 的完整路径。Environment 必须与工作流一致，不填分支名。`Allow npm dist-tag` 是独立权限（默认不勾选），首次 `0.0.5` 发布时发现 npm 显示 Published 但 latest 仍在 `0.0.4`，此后收尾流程按需使用该权限修复 `latest`。已有连接直接 Edit → 勾选该权限 → 保存，不必删除连接、重新绑定仓库或配置 Token；操作可能要求 2FA。正常情况下若 latest 已正确则不执行 tag 写入。CLI 需要 npm 11.21.0+ 或 12.2.0+，项目收尾任务锁定 npm 11.21.3。

保存可信发布配置。npm 当前规定新配置需要在 **2 天内完成首次成功发布** 才会绑定仓库身份；超期须删除该条失效配置重新添加。因此在准备好正式版本（且 OIDC PR 已合并）时再配置。配置本身不触发发布。

## 4. 正式发布新版本

版本规则：主.次.修订，修订到100进次，次到10进主。例 `0.1.99 → 0.2.0`、`0.9.99 → 1.0.0`。

先核对最新 master、远端标签、npm Versions（包括审核中的版本）。若当前版本已准备且未打标签、未提交 npm，不必再进位；否则获取下一版，更新 package 和 lock 文件（仅当你确定要发版时执行）：

```bash
git switch master
git pull --ff-only
npm version "$(npm run --silent release:next)" --no-git-tag-version --ignore-scripts
npm run release:check
```

将版本变更和发布说明按正常 PR 流程提交、审核并合入 master。确认 npm 尚无这个版本，且版本比 registry 已发布的最高正式版本更大，必要的实机测试已完成。随后从合入版本的 master 创建并推送与 package.json 一致的标签：

```bash
git switch master
git pull --ff-only
VERSION=$(node -p "require('./package.json').version")
git status --short # 确认工作区干净
git ls-remote --tags origin "refs/tags/v$VERSION" # 确认没有已存在的同名标签
node scripts/npm-release.mjs validate "v$VERSION"
node scripts/npm-release.mjs registry "v$VERSION"
git tag -a "v$VERSION" -m "Release v$VERSION"
git push origin "v$VERSION"
```

注意：推送该标签会触发真实 npm 公开发布，必须是你明确授权的正式版本。普通提交或 PR 合并不发版。

## 5. 检查发布并清理旧 Token

1. 打开 [GitHub Actions](https://github.com/wxsimon2022/dsh-metaontic-cgi/actions)，查看 Publish npm on version tag。
2. verify job 检查标签、锁文件、npm 已有版本、构建/测试、打包产物；publish job 检查 SHA256，使用 Node 24 和符合要求的 npm CLI，从 GitHub 获取短期 OIDC 凭据，发布同一个已验收 tgz。publish 成功仅表示上传已接收，npm 可能仍在 Validating。
3. 独立 finalize job 等待公开审核完成并校验 SHA512，检查是否为最高正式版本；若 latest 尚未指向本次版本，使用 OIDC 按需推进 `latest`，最后再核验。看到 finalize 的 `Confirm latest and public package integrity` 成功及 Actions Summary 后，在 [npm Versions](https://www.npmjs.com/package/dsh-metaontic-cgi?activeTab=versions) 核对 Published 和 Current Tags 的 latest 同时指向新版本。源码仓库公开时，可信发布通常自动附加 provenance 证明。
4. 成功验证后，可在 npm 包 Settings → Publishing access 选择 Require two-factor authentication and disallow tokens，阻止传统 Token 发布（OIDC 仍可用）。从 npm 端撤销不再使用的 automation token，并删除 [GitHub Actions Secrets](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/secrets/actions) 或 npm-publish 环境中的 `NPM_TOKEN`。

长期状态：GitHub 不需要存任何 npm 发布 Token，日常发版只使用版本标签。Trusted Publisher 已完成首次绑定验证后，无需像长期 Token 一样定期轮换。平台政策、账号权限或仓库/工作流身份变更时可能需要重新配置。

## 6. 仅首次注册 npm 包的引导模式（已存在包跳过）

如果 npm 尚无此包，可使用 npm 本地正常 2FA 完成第一次发布；或者使用本仓库的显式一次性 bootstrap 模式：

1. 在 [Actions Variables](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/variables/actions) 新建 `NPM_PUBLISH_AUTH`，值为 `bootstrap`。
2. 在 [Actions Secrets](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/secrets/actions) 或 `npm-publish` 环境新建 `NPM_TOKEN`，填入具有首次公开发布权限的短期 Granular Access Token（npm 发布许可允许时启用 Bypass 2FA）。不能创建具有任意包发布权限的永久 token，也不要共享明文。
3. 确定首次授权版本后按第4步推标签。首次成功后，立即删除 bootstrap 变量/改成 oidc；后续 Token 路径会因 registry 已有包而拒绝发布。
4. 返回第3步创建 Trusted Publisher，并在 2 天内完成一个**下一正式版本**的 OIDC 首次验证。验证成功后撤销第一次发包的 Token。

若用户不想创建 Token，选择本地交互式 2FA 首发即可。不要用一个已发布的 tag 再次尝试；npm 不允许覆盖已有版本。

## 7. 常见问题

| 错误 | 处理 |
| --- | --- |
| OIDC 失败、E404 / E403 | 首先确认包已存在、账号有维护权限、可信发布配置已保存且未过期，四个 GitHub 字段和 npm publish 权限准确 |
| GitHub environment 等待批准 | 环境配置了 reviewer 或不允许该标签，需要授权/更改正确的环境规则 |
| 版本不一致 | package.json 与 lock 文件一起更新、提交并合并，再为正确的新版本打标签 |
| npm 已发布此版本 | 不覆盖、不强推旧标签；核对成功记录，继续下一版 |
| 启用 bootstrap 后提示已有包 | 删除 bootstrap 变量，配置 Trusted Publisher，使用默认 OIDC |
| npm 正在 Validating | 上传已接收，等待 npm 自动审核；不要重复推 tag 或再次 publish |
| finalize 超时或失败 | 先查 npm Versions/Actions；只重跑失败的 finalize job，最多各等待版本/包元数据 10 分钟、latest 3 分钟 |
| 版本已 Published 但 latest 指向旧版本 | 检查 Trusted Publisher 的 `Allow npm dist-tag`、CLI 版本；启用并只重试 finalize。不重发包。旧工作流的遗留版本请遵循 RELEASE.md 的 2FA 手工修复流程 |
| latest 已是更高版本 / SHA512 不一致 | 禁止回退标签或绕过完整性检查，需要维护者人工核对 |

2026-12-28 首次 OIDC 上传 `0.0.5` 已被 npm 接收并生成 provenance；曾出现公开审查延迟和 latest 未同步，新的 finalize 流程针对这两类情况整改。每次发布以实际 Actions 与 npm 状态为准；当前版本通过不代表后续标签自动更新逻辑已经过实际 CI 验收。

官方文档：[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) · [GitHub OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect) · [npm publishing access](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)
