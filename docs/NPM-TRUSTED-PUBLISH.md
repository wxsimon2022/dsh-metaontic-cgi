# MetaOntic CGI 可信发布配置教程

适用于 `wxsimon2022/dsh-metaontic-cgi`。唯一正式发布方式为 Git 版本标签触发 npm Trusted Publishing（GitHub Actions OIDC），无需长期 npm Token。每次发版必须遵循 [唯一正式发版规范 RELEASE.md](RELEASE.md)；本教程只负责配置与排查，不重复定义版本操作，也不触发真实发布。

## 1. 确认 npm 包及维护权限

[dsh-metaontic-cgi](https://www.npmjs.com/package/dsh-metaontic-cgi) 已正式发布；v0.0.6 已通过可信发布流程验证。只有在原可信绑定失效或配置需要维护时才进行后续配置。若 registry 查不到已有包或当前账号没有维护权限，停止并核对原包及账号，不注册新包、不启动其他发布方式。

## 2. GitHub 环境配置

进入 [仓库 Settings → Environments](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/environments)。

创建或选择环境，名称必须是 **npm-publish**。在 deployment branches/tags（部署分支和标签）配置中，只允许受保护的正式标签 `v*`。若想推标签后自动发版，不新增 required reviewers；若要求每次人工审批，可按团队需要设审批，但自动发布会等待审批。

保护 `master` 与 `v*` 标签，限制正式 tag 的创建和修改权限，只让有发版权限的用户操作。

旧的发布认证变量和 Secret 均已从工作流移除。可以检查 [Actions Variables](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/variables/actions)、[Actions Secrets](https://github.com/wxsimon2022/dsh-metaontic-cgi/settings/secrets/actions) 及 npm-publish 环境，清理旧变量 `NPM_PUBLISH_AUTH` 和专用于本包的旧 Secret `NPM_TOKEN`，不要新建它们。清理前核对其他项目是否共用凭据，不撤销无关凭据。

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

## 4. 发版及验收

正式操作统一见 [RELEASE.md](RELEASE.md)。不得根据旧指南、旧标签或历史脚本发版。打开 [GitHub Actions](https://github.com/wxsimon2022/dsh-metaontic-cgi/actions) 核对 verify、publish、finalize 三个阶段，并在 [npm Versions](https://www.npmjs.com/package/dsh-metaontic-cgi?activeTab=versions) 同时核对公开版本与 `latest`。只有 finalization 成功并核实 SHA512 和 latest 才算完整发布。

## 5. 账号安全配置

为避免有权限的人员在仓库之外误用旧凭据，建议包维护者在 npm Settings → Publishing access 选择 Require two-factor authentication and disallow tokens（OIDC 仍可用），清理或撤销仅供该包且不再使用的旧发布凭据。账户权限修改需维护者明确授权；本仓库的 OIDC-only 工作流不依赖该清理操作。

## 6. 常见问题

| 错误 | 处理 |
| --- | --- |
| OIDC 失败、E404 / E403 | 确认既有包、维护权限、有效的可信发布绑定、四个 GitHub 字段及 npm publish 权限；修复后才继续，不切换认证方式 |
| GitHub environment 等待批准 | 核对受保护的标签规则与审批配置 |
| 版本不一致或已经存在 | 新流程只在 CI 按 Tag 同步打包版本；源码与锁文件自身不一致或已存在版本仍拒绝。按 RELEASE.md 核对标签与 npm 记录，不覆盖，不强推旧标签 |
| npm 正在 Validating | 上传已接收，等待审核，不重新发布 |
| finalize 超时或失败 | 按 RELEASE.md 核对 npm 和 Actions；仅重跑失败的 finalize |
| 版本已 Published 但 latest 指向旧版本 | 核对 Trusted Publisher 的 Allow npm dist-tag 权限和收尾 CLI；只重试 finalize |
| latest 已为更高版本 / SHA512 不一致 | 停止并人工核对，不回退，不绕过完整性检查 |

v0.0.6 已验证 OIDC 上传、公开版本及 latest 核验，实际 latest 自动同步，备用 OIDC dist-tag 写入未触发；后续以每次真实 Actions 与 npm 状态为准。

官方文档：[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) · [GitHub OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect) · [npm publishing access](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)
