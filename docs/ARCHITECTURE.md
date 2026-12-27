# 从零重建的技术架构

## 目标
一个独立的视频插件、一个 AI Agent、一条产品主链路。导演能力与制作基础设施分开；不依赖旧插件；不复制旧工作台；不强制项目化操作。平台仅依赖 DSH 的原生预设、系统提示词和工具机制。不需要自建服务才能完成提示词设计。

## 当前工程目录（P0 + P1）
```text
src/
  index.js                  宿主入口
  presets/film-director.js  唯一原生预设
  platform/dsh.js           DSH 适配、会话隔离、工具注册和卸载
  core/manifest.js          题材/阶段/专业模块选择
  core/prompt-loader.js     固定资源白名单、模块缓存
  core/plan-validator.js    分镜/生成段/素材引用校验
  adapters/seedance.js      系列参考时长，不是生产渠道能力
  providers/seedance/       渠道配置、HTTP运输与结构化响应解析
  businesses/video/         计划校验、生成段规划、持久化、审批、提交、查询与下载
  platform/video-tools.js   DSH 原生问答审核与制作工具
  prompts/
    system-prompt.md        唯一 Agent 的导演宪章
    knowledge/              摄影、构图、光色、叙事、编辑、表演、声音、连续性、审核
    strategies/             11种主要题材
    adapters/               Seedance共同规则、2.0、2.5、未知模型
cordis.patch.yml            宿主原生预设与插件声明
locale/                     中英文元数据
src/settings/              原生配置 schema、共享校验及安全原子保存
src/client.js              DSH 浏览器原生配置入口
scripts/build.mjs          跨平台构建（bundle schema/client）
tests/                      路由、校验与模拟宿主生命周期
```
不创建第二个 Agent。LLM 每次仍是同一会话模型；规则工具只返回文本知识，不发起第二个模型调用。系统提示词作用域以 DSH 当前预设为准，不依据普通聊天推断；工具执行也校验预设。规则加载严格白名单，不读用户传入路径。每次只加载任务+场景所需规则，辅助场景最多2种，知识最多3项。

## 数据流
用户 → AI影视导演 → film_director_rules(题材/任务/模型) → 导演方案 → film_director_validate(可选) → 分镜/可复制提示词。
设计时间轴使用毫秒整数；shot=叙事镜头，segment=一次生成请求，不一一对应。素材列表是当前请求真实资产映射，模型提示词编号不能代替真实资产。
实际制作：用户确认规格 → config / plan → prepare 持久化 → review 原生问答审核 → submit 独立费用确认 → 记录任务 → status → download。本阶段独立片段，不自动续拍/合成。详见 PRODUCTION.md。

## 路线图与边界
1. **P0 基础与导演**：DSH 预设/模块化提示词/Seedance 设计/离线测试已开发；真实宿主安装待验收。
2. **P1 制作基础（本次）**：独立 MetaOntic AI/Ark HTTP 接入、能力配置、合法分段、审批、持久化、防重复提交、查询恢复、取件已实现。仅模拟渠道测试通过；原生配置页已开发并模拟验证；真实付费与桌面宿主未验证。
3. **P2 完善真实制作**：实际宿主与 API 联调、可靠报价、原生错误提示、可选显式重拍版本、设置页实机验证以及结果审核。
4. **P3 素材与长片**：本地素材上传、参考视频/音频、连续续拍、自动合并，均以实际渠道能力为准。
5. **P4 工作台（可选）**：仅在对话主链路稳定后增加时间轴，与 Agent 同一业务服务，不创建第二个 Agent。

不依赖旧插件，不先增加复杂 UI。所有阶段分别验证；未实现不注册空壳工具。
