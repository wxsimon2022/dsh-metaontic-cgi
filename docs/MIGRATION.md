# MetaOntic Film → MetaOntic CGI：一次性独立产品换名

本次是新独立插件，而不是原包升级；不迁移原插件状态，不自动复制密钥、项目、视频、审核或费用授权。

| 项目 | 原标识 | 新标识 |
| --- | --- | --- |
| 插件展示名 | MetaOntic Film / MetaOntic 商业广告导演 | MetaOntic CGI |
| npm 包、bundle、client loader 和设置 slot | dsh-metaontic-film | dsh-metaontic-cgi |
| 插件实例与设置表单 | metaontic-film | metaontic-cgi |
| Agent preset 条目 | preset-metaontic-film-director | preset-metaontic-cgi-director |
| Agent ID | metaontic-film-director | metaontic-cgi-director |
| Agent 显示名 | MetaOntic 商业广告导演 | CGI广告导演 / CGI Commercial Director |
| 预设导出 | /presets/film-director | /presets/cgi-director |
| 工具、问答 ID | film_* | cgi_* |
| 模型校验路由 | /plugins/dsh-metaontic-film/check-model | /plugins/dsh-metaontic-cgi/check-model |
| 环境变量 | METAONTIC_FILM_* | METAONTIC_CGI_* |
| 项目目录 | ~/.dsh/metaontic-film | ~/.dsh/metaontic-cgi |

## 切换操作

1. 先检查旧插件任务，完成已有任务或在原渠道核实任务状态；不要用 CGI 插件重复提交同一个未决任务。
2. 在通过宿主安装验收后安装已发布的 CGI npm 包，选择 CGI广告导演。新插件不自动卸载旧插件；旧插件及文件路径不被本次代码改动删除。
3. 在新插件设置页重新选择原来实际使用的渠道、模型、能力开关，并通过宿主安全配置填写 API Key；也可由宿主进程配置 `METAONTIC_CGI_API_KEY` 等新环境变量。旧环境变量不会被隐式继承。火山直连继续支持显式选择 `ark` 时使用 `ARK_API_KEY`。
4. 老项目的本地文件和记录继续由原 Film 插件访问；不可直接移动/重命名任务目录或手改原项目凭据、状态、任务 ID。暂不提供自动导入、跨插件续拍、旧任务自动关联或授权迁移；已生成视频可按用户意愿作为新创作素材使用。
5. GitHub 源码仓库已重命名为 [wxsimon2022/dsh-metaontic-cgi](https://github.com/wxsimon2022/dsh-metaontic-cgi)，保留原仓库历史与 PR；旧仓库地址不再作为正式源码地址。已有本地克隆请更新 Git remote。后续正式发版仅遵循 [RELEASE.md](RELEASE.md)。

以上切换不改变默认 MetaOntic AI / Seedance 2.0 mini、480p、画幅询问、单 Agent、方案确认与逐段费用确认。历史数据不静默迁移，也不产生新收费调用。
