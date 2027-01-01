# 制作逻辑（P1 + P2 + P3 + P4 + P5）

本文件的既有项目兼容规则仅适用于同一 CGI 插件命名空间内的项目；原 MetaOntic Film 属于不同插件，不自动迁移或访问历史项目、密钥、审批。详见 [MIGRATION.md](MIGRATION.md)。

## 商品 CGI 创意引擎（新短字段方案）

- 新建候选可调用 cgi_director_draft_concepts，同一商品同一条特征只引用一次。已知特征用 factIndex，示意外观沿用 appearance。不同依据仍可分别写入 visualDesign。快速模式允许一案，三案时至少两种主效果，已写候选用局部修改。
- 三案预检先验证商品依据与路线。重复方案退回修改，特征不符、转折或物理关系不合格的方案不得自动胜出。合格方案按依据 20、可见转折 25、换品关系 20、执行条件 20、减少套路 15 计算规则分。同分保留输入顺序。首镜写入前修改候选会重新择优，首镜写入后锁定路线，后续修改不自动换案。已明确指定的路线优先且仍须合格。仅描述静态外观不能替代转折，用户明确要求静物或定格时除外。规则分仅供内部选择创意使用。
- 紧凑草稿自动识别本模块前缀、数字下标、仅大小写不同的唯一枚举和无歧义的整数字符串。带单位的数字、跨模块字段和冲突路径仍需修订。

- 新稿优先将三句画面随标题一起写入，再补风格和声音。批量完成三句也触发创意提示。单主体或单场景省略 entryId 时自动创建或沿用唯一条目，后续镜头引用返回的编号。新增其他条目必须传新编号，多条时必须指定目标。
- 颜色纹路不能直接推断真实导流槽。只有已知结构依据才能支持物理导流，光影匹配可用示意外观。
- 高级设置中的搜索检查只读取宿主配置，不查询余额。近一分钟同渠道的 HTTP 402 单独提示。计费失败短时缓存按会话和渠道隔离，备用搜索仍需弹窗同意。

- 初稿后先写主体和场景，后续字段随写入阶段下发。未明确说明实际产地的商品名称不作为产地证据。识别到露珠推动整果等可能违反受力条件的描述时，先核对支撑和失衡原因。缺失定义可按 section 传 refresh=true 和 recoveryReason（context_compacted、result_missing 或 field_error）。默认 15 秒节奏建议以商品特征触发开场，主视觉留 1–2 秒。节奏提示不阻断编译。
- 开场校验失败时按照 recovery.openingRepair 指定的时间范围选一镜，同步修改画面、动作和效果。连续第二次失败要求重新设计该镜，开场仍无有效效果时第三次直接暂停，保留草稿。暂停时简述原因，不重复整段脚本，不要求用户在正文回复。

- 简报的 cgiCreativeRoutes.depth 和 candidateCount 指明模式及候选数。快速模式仍须写明商品依据、可见转折、换品失效原因，并通过完整分镜校验。费用与方案分别弹窗确认。
- 同会话可参考最近初稿的固定画面标签，包括未审核的初稿。高级设置中的跨会话创意避重默认关闭。开启后，同一插件实例可共享上述标签及校验通过的路线和效果。每类记录仅在内存按摘要保留最近 48 个键，每个键最多 3 条，不存脚本正文。重启后清空。延续与用户明确要求优先。
- 4 到 15 秒的纯 CGI 广告需要独立开场效果。选择起点不晚于片长四分之一且不晚于 2500 毫秒的镜头，按其实际动作填写 effect。只写镜头描述、修改运动事件或使用扫光不能满足此项。
- 检索异常时可用 cgi_product_research 的 checkOnly=true 查看渠道本地配置，不发送查询。就绪不保证有余额。备用检索仍需弹窗确认。

- 导演简报返回按品类与已确认产地过滤的扩展路线建议，仅作题材参考，不进行实物鉴定。普通任务默认快速模式，只写一个候选。用户在目标、风格或约束中指定专业模式、多方案，或要求严格还原、参考风格时，单一 Agent 比较三条路线及至少两种主效果。各候选使用当前商品真实事实或已授权外观示意。选择理由定性比较商品相关性、视觉冲击、原创性、连续性与可执行性，无需让用户另选风格。
- 商品商业 CGI 的紧凑草稿先写商品与候选，conceptPreflight.ready 后再新增镜头。预检失败整批回滚，既有镜头仍可修订。预检不代替全片编译和示意商品复核。新草稿 visualDesign.creativeSelection 由短字段工具写入 candidates、selectedRoute、selectionReason、artLock。选中 feature 必须等于 productIdea.feature，主效果等于实际高潮 effect，存在 campaign 时 concept 等于 campaign.concept。未知内部不可作为拆解候选；美术锁保持实际商品色、轮廓母题、布光、深度及材质反差。未通过门禁不可准备；旧完整输入/历史项目保持兼容。
- 新增 gravity_motion、ordered_assembly、surface_travel；非 hold motionEvent 写入 turnMs（绝对毫秒，严格在镜内）及 causality.driver/response。高潮 turn 状态一致；编译和关键帧使用实际计划时点，成片抽样优先其前/中/后。仅选中概念与艺术锁进入编译，不发送备选或选择理由；不截断原始台词、事实、素材绑定。
- 成片抽样报告增加七组整改优先级（权重不是质量总分），商品外观/身份重大错误优先完整整改，声音未审、身份无参考不确定。实际种类、完整动作、艺术质量仍需实际成片和人工核对；不自动发起新付费请求。默认480p、用户选画幅及现有渠道不变。

## 生产配置
配置优先使用 DSH 插件设置页写入的宿主 config，其次读取 DSH 进程环境。默认界面只要求 API 密钥，高级设置支持渠道、模型 ID、系列、本地图片附件及图片全参考能力。设置页使用宿主配置表单的修订号进行原子保存，拒绝只读和冲突；切换渠道必须输入新密钥。保存后每次制作工具读取 volatile 配置的当前值。UI 尚未实机验证，不声称宿主加密存储。
默认渠道固定为 MetaOntic AI（此前用户自有插件提供的接口协议），不允许 Agent 传任意 API 地址。火山直连必须明确选择。配置：
| 环境变量 | 宿主字段 | 说明 |
| --- | --- | --- |
| METAONTIC_CGI_API_KEY | apiKey | 视频密钥；火山模式也可使用 ARK_API_KEY。不要粘贴到聊天中 |
| — | credentialProvider | 设置页内部绑定密钥与渠道；显式清除后不回退环境密钥。不要手动改写 |
| METAONTIC_CGI_PROVIDER | provider | metaontic（默认）或 ark |
| METAONTIC_CGI_MODEL | model | 默认中转模型 doubao-seedance-2-0-mini-260615；直连必须明确 |
| METAONTIC_CGI_MODEL_FAMILY | modelFamily | seedance-2.0 / seedance-2.5；火山 ep- 接入点需明确系列 |
| METAONTIC_CGI_MAX_SECONDS | maxSeconds | 保守限制，2.0 上限15秒，2.5 上限30秒 |
| METAONTIC_CGI_INLINE_IMAGES | inlineImages | 默认关闭，确认实际渠道支持图片 Base64 时启用 |
| METAONTIC_CGI_REFERENCE_IMAGES | referenceImages | 默认关闭全参考；确认实际渠道支持后设 true |
| METAONTIC_CGI_ALLOW_AUDIO | allowAudio | 默认允许；实际渠道不支持时关闭 |
UI 未保存密钥时支持上述新的 CGI 环境变量和直接宿主配置；旧 FILM 环境变量不会自动读取，避免继承旧渠道及密钥。显式切换渠道不会继承另一渠道的环境密钥或模型。密钥不进入 Agent 工具参数、任务记录或日志。

当前制作约束仅 16:9 / 9:16，480p / 720p。显式指定原生音频。保守使用纯文本、HTTPS 单首帧或首尾帧；全参考按配置启用但未使用真实渠道验证。本地图片附件可通过宿主读取并按显式开启的 Base64 能力提交，不需要另设上传服务。尚未实现视频/音频参考、编辑、延长等；不会假装支持。选择型号不是模型探活，实际 API 密钥权限、余额、分辨率和能力尚需真实验收。

## P2 创作需求到制作方案
- 新商品必须使用新简报和新草稿。当前会话最新简报约束后续编译/保存中的商品名称、明确产地和制作规格；可核实同一宿主轮次时检查审核、提交、状态和取件项目是否匹配。历史项目仍可在另一个轮次显式取件。对单一、明确的目标原文片长（如“生成一个10S的车厘子宣传大片”）解析并保留，冲突不默认替换。此为结构约束，不是自然语言身份识别。
- 8–15 秒默认产品 CGI：以商品独特特征设计主运动，商品事件预算不少于40%，长静止和过长显式末镜留停会阻止审核；明确慢节奏/极简/长镜头保留创作自由。实际效果仍需真实成片审查，不保证生成模型严格执行。
- cgi_director_brief 为只读、无渠道网络/计费工具，输入同一个 Agent 从对话提取的主体、目标、题材、真实用户事实/硬约束、逐字台词和未决冲突。只传用户已经明确的制作规格；不把推断写成用户决策。
- 所有提问统一使用宿主弹窗。参考素材歧义、改稿澄清等使用 ask_user_question。生产工具 cgi_video_prepare_draft 在同一弹窗中单选确认方案和模式，空选、取消、超时或无效时保留草稿并暂停。仅明确要求只保存时传 saveOnly=true，不自动进入审核。规格、审核、费用等使用对应的专用工具，普通选择不能代替独立授权。已明确的内容不重复询问。
- 新视频可在插件设置选择 480p 或 720p。用户本次明确要求优先，渠道不支持默认高清时沿用可用清晰度，费用仍需独立确认。
- 15 秒、单段、至少五镜的普通商品和完整商业 CGI 分镜适用 V23 精简编译。参考风格迁移沿用原编译路径。1500–3000 字符为实验目标，原图用途、用户硬约束、动作、对白与旁白优先。完整分镜保留在审核项目中。
- 取件后复用本地 FFmpeg 灰度抽样，每秒两帧。首尾亮度差、末尾变化时长与显著变化次数仅供复核，不代表真实切镜数或商品还原评分。缺少解码能力时仍交付原片。视觉核对只基于实际可见画面，没有身份参考时不声称实物还原。
- 对明确的普通商品短视频请求，简报按本轮用户原话纠正额外的广告意图。quickRules 已返回时直接建稿，按 quickPlan 安排七镜。15 次调用是无图离线用例的结果，实际耗时和调用数取决于模型、资料及审核。明确广告、特殊风格、参考片或指定镜数时尊重原要求。
- currentMaterials 仅列出本轮上传的图片与素材包元数据，inlineEnabled 和 canBindProduct 分别表示本地传输与商品全参考能否使用。已明确关联到唯一商品的本地全参考，在单段 15 秒且未手动分组时，按镜头顺序建立生成段。保留完整审核、费用确认和原图校验。
- 自然摄影先合写视听设定，再补主体、场景、剪辑和普通镜头。单主体可用 cgi_director_draft_shot，省略 CGI 动态事件和效果。编译自然摄影草稿时排除不适用的特效模块，明确要求参考风格时保留参考迁移。商业 CGI 保留创意、动态和美术校验。
- cgi_director_draft_batch 支持 section=bundle，合写最多 8 对带模块前缀的基础字段，如 treatment.visualStyle 与 style.palette。一次失败整批回滚。反复失败时按 nextPatch 定点修正，stopRetry 时保留草稿并暂停，不能改动原始需求来通过校验。
- 新视频固定单段 15 秒，不询问时长。明确指定其他长度时先弹窗确认是否改为 15 秒。渠道不支持单段 15 秒时暂停。历史任务可继续查状态、取件，其他时长不能重新提交。
- 已明确画幅直接采用，否则由宿主弹窗选择。未选暂停，不在正文追问。briefMode=new 新建，continue 继续，reselect 重选画幅。简报 sources.durationSeconds 为 fixed 或 user_stated。规格确认不代表审核或费用授权。
- 新制作方案通过 cgi_director_draft_open 从当前导演简报建立草稿（传 title、hook、development、ending），如仅传标题则用 cgi_director_draft_outline 补三句画面，每段最多 160 字。重复调用保留已有脚本。再用 cgi_director_draft_batch 或 cgi_director_draft_patch 分字段写入 treatment 与完整 storyboard，cgi_director_compile_draft 返回 previewDigest，cgi_video_prepare_draft 只传同一 draftId 及 previewDigest（P3 编译预览摘要）；六项 treatment 为核心表达、开场、发展、结尾、视觉风格及声音设计。实际规格按当前 route 重新推荐并校验一致性；source 与 decision 由服务端计算。未决冲突不保存，台词按原文及顺序检查（说话人文本须明确出现在相应台词前；不等同于真实音色/口型审核）。台词时长仅作粗略提示。
- 方案摘要包含导演核心表达及推荐规格，Agent 先展示面向用户的核心创意、规格、分镜、原始台词/声音和参考素材用途，再通过 cgi_video_review 一次确认内容和规格；cgi_video_submit 仍单独取得本段费用授权。新简报及创意归入生产 digest，改稿不会沿用旧审核。P1 已保存项目继续支持查询、审核和提交，新制作须按 P4 契约。
- 当前仅生成独立片段，长片无法保证合成；只写剧本/分镜/提示词时不触发视频生成。

## CGI Director 4.0 参考风格驱动
- 明确参考片风格要求时先核实用户真正选定的参考影片，而非待整改成片。由当前视觉模型及真实抽帧报告生成风格档案。简报锁定 referenceStyleRequired 与 referenceStyleProfileId；普通文字模型仍可通过独立原图素材包绑定商品图，但参考视频风格解析需要实际可见证据，不能静默降级。
- 编译门禁检查同一真实档案、观察覆盖及美术/高潮/主视觉/节奏/尺度/交接对应镜头。未核实或缺少必要迁移时不允许保存制作。原始参考片品牌、文字、真实商品、音轨不进入新商品生成；用户实物身份和规格优先。全片原创美术转译进入每个生成段和可选关键帧。
- 实际成片抽样按本段冻结的参考抽象原则与原创镜头目标增加适用的美术、动态、主视觉维度，最多13项，不足则 uncertain。不是原始参考片逐帧相似度或音频审查，不计算质量分数或自动重拍。旧项目仍可继续读取。仍为单 Agent、本地能力和独立用户授权；默认480p、比例确认不变。

## P3 专业分镜与镜头编译
- 同一 Agent 根据题材策略设计结构化 storyboard：统一视觉档案（风格、主体、场景）、完整时间轴，以及可选的真实图片素材、生成段分组。每镜明确叙事目的、主体与场景、动作、景别、机位、运镜路径、构图、焦点、光色、声音、入镜与出镜状态及转场。镜头语言由 Agent 选择，编译器执行结构与一致性校验，不是第二个 Agent。
- 生产工具输入统一使用对象和标量。非草稿列表按连续数字键写入，如 `{"0":"第一项","1":"第二项"}`，插件按原 schema 恢复顺序后再校验。缺号或越界不会进入业务执行。工具输出与渠道请求仍使用原有类型。
- 商品 CGI 广告按简报 visualDirection.shotPacing 排镜，15 秒优先 7 镜。用户指定镜数、长镜、慢节奏和参考优先。按渠道时长和真实切点合并生成段，不按镜数拆单。
- 单主体新镜优先用 `cgi_director_draft_shot`，单层参数按 shotNo 原子写入 shot 与 motionEvent，最多 7680 UTF-8 字节。subjectId 为本镜主体，role 和可选 secondRole 指定节拍职能。多主体、超长内容和复杂对白继续分模块编写。特效可合写六项或单独写入 effect。失败不改变已存草稿。
- `cgi_director_draft_batch` 每次只写同一草稿中的一个模块或条目，建议每次不超过 6 个字段，最多 8 个字段、整次 3200 UTF-8 字节。示例 `{"draftId":"实际ID","section":"shot","shotNo":1,"path1":"subjectIds.0","value1":"fruit","path2":"camera.size","value2":"macro","path3":"endMs","value3":2500}`。参数解析失败先查草稿状态。lastWrite 记录最近实际变更的条目与路径，存在未完成分段时 nextPatch 提供下一段定位信息，补入原文后续内容即可。若没有分段且初稿未齐，按开场、展开、收尾的顺序定位首个缺项。宿主解析失败的原文不进入插件，不推测或自动补齐。单字段修复使用 `cgi_director_draft_patch`，例如 `{"draftId":"实际ID","section":"shot","shotNo":1,"path":"action","text":"侧光下显出紫纹"}`。两种方式均禁止内嵌 JSON。长字段按 chunk:0、1… 与 more 标记无损分段，支持幂等重试、拒绝跳段与冲突，未完片段不得编译/准备。同一条目 ID 局部更新保留其他字段。motionEvent 改成 hold 时清除旧 turnMs，也可对 turnMs 单独传 empty:true 清除，整次调用原子保存。路径由既有导演 schema 约束，不接受任意 JSON 文本；cgi_director_draft status 查看条目与未完片段，失败仅补写更小字段。草稿限当前会话；内存空闲一小时，生产运行时最近一份现代草稿在24小时本地检查点内可恢复。删除条目、换商品或重构须新建草稿。旧 start/write 与完整编译/准备实现保留内部兼容；默认 DSH 仅暴露短字段流程，旧草稿入口只接受 status。宿主在工具执行前拒绝无效 JSON 时插件无法拦截，缩小参数旨在降低解析失败风险，仍需真实 DSH 回归。
- cgi_director_compile_draft 按当前合法渠道能力校验时间轴、素材与原话，编译 Seedance 提示词。无参考时按合法镜头切点自动分组；有参考时显式绑定每段图片顺序和用途。连续镜头必须匹配场景与相邻状态，不能从连续动作中间跨请求切开；单镜超过时长上限时先调整分镜。
- previewDigest 绑定实际规格、简报、视觉档案、分镜及生成提示词。正常对话和工具返回仅展示方案/分镜摘要，实际执行提示词留在编译和保存层；用户明确要求查看时，cgi_director_compile_draft（或兼容的 cgi_director_compile）、cgi_video_revise_shot(s) 或 cgi_video_projects read 可传 includePrompts=true，读取完整原文。展示开关不改变摘要、实际请求或审核。禁止用宿主不支持的 HTML 折叠标签包裹提示词。预览不请求生成、不保存制作项目，素材 URL 预览仅展示标识、角色及主机名。准备项目时重新编译完整源数据，拒绝旧摘要或自行修改的提示词。
- cgi_video_revise_shot 指定已有项目及单镜，先 preview 再 prepare（提供匹配的新摘要），可修改动作、摄影、光色、声音、首尾状态或转场细节；不改变镜头时间、角色身份、素材、原始台词或其他镜头。返回受影响生成段，新计划保持独立，不继承旧审核、生成任务或下载结果。
- 视觉一致性是提示词及结构约束，不保证实际模型身份保持、物理运动、表演、对白音色或真实成片质量；当前支持可选的真实画面抽样审查，不做完整音视频理解、连续续拍或自动拼接。

## P4 创意质量关卡与成片反馈
- 仍是唯一 Agent。所有题材读取创意导演规则；商业、美食、农业进一步适配产品识别、真实可见卖点、动作变化和结尾记忆点，不强制固定镜头数或风景/对白使用商业结构。
- storyboard.editorial 描述 intent、visualMotif、emotionArc、rhythm、focusSubjectIds，以及有意延迟揭示的 openingReason；每镜 beat 描述 roles、subjectMotion、visibleChange、viewerEffect、emotion，以及需要时的 physicalGuard 和 holdReason。
- 编译器 v2 将全片核心表达、统一视觉意象及局部目标、可见变化、物理状态约束落实到本段真实提交提示词。主题仅作为当前段创作约束，不把其余镜头或主体添加到该段。
- 预览返回 quality.version、readyForReview、issues（code、severity、shotIds、message、recommendation）及边界提示；商业缺钩子/证据/收尾、过迟的核心主体、无具体切镜依据、无目的停留、缺少重要产品状态约束等可阻止制作。过短/过密镜头、重复动作、疑似无状态变化等提供编辑建议。阈值是可解释启发式，不是模型限制；合理延迟展示、静物及长镜头可保留。
- 准备项目时重新计算质量结果与预览摘要；任何 error 阻止保存及后续付费。warning 由 Agent 结合用户意图调整或在集中审核中说明，不自动新增付费段。规则检查不是语义评分或真实成片质检。
- 旧的未保存预览需要补齐新字段、重新编译；已持久化 P1/P2/P3 项目按冻结摘要继续查询与制作，不静默重写旧计划。局部改稿可编辑 beat，若旧项目缺少全片创意结构或需改时间/核心表达，则完整重新规划。
- cgi_video_result_feedback 仅接受当前会话已成功生成的项目和段，以及用户实际描述的 1–20 条观察（本段起点毫秒、终点毫秒、问题分类、描述）。按计划时间区间定位可能相关的镜头，并指出整改方向，不读取视频、不保存反馈或改稿、不自动重拍。实际剪辑时点可能偏离计划；没有真实观察不作画面/声音判断。
- 局部问题先预览修订；涉及主题、节奏/时长或跨镜头结构的反馈需整体重编。重新准备的新方案仍需真实用户审核及独立费用确认。可使用同一视觉 Agent 执行下文的真实抽样审查；尚未实现完整动态审片或已生成片段复用式重拍。

## P5 成片验收与受控改稿/重拍
- 成功下载的固定项目 MP4 自动执行本地 bounded ISO BMFF 元数据检查：视频轨道声明时长、显示尺寸及标准旋转、编码样本短边像素、启用音轨是否存在。只在明确可读时比较；时长容差0.5秒、画幅2.5%、短边像素8px属于工程检查容差，不是渠道计费或画质保证。
- technicalReview 包含 expected、metadata、checks、status（match / mismatch / inconclusive）、checkedAt；异常容器、超限、未知编码或多视频轨等不谎报通过。不扫描媒体负载、不安装 FFmpeg、不访问网络、不验证完整解码、实际画面、对白或音频内容。文件上限512MiB、moov 上限16MiB、box 数量上限8192；分片 MP4 时长保守返回未知。检查不符或未知仍保留下载文件，不改变渠道成功状态、不自动重拍。cgi_video_inspect 按会话内项目ID与生成段ID只读重新核对，拒绝未下载结果，不接受自由文件路径或URL。历史已下载的片段可再次下载入口复用文件并补充报告。
- 用户明确描述问题后，可使用 cgi_video_result_feedback 定位计划镜头。cgi_video_revise_shots 一次传入1–12个不同镜头及 changes，先完整预览并校验相邻状态和质量规则，再凭匹配摘要保存一个新方案。未改镜头保留，不创建中间方案；时长、素材、身份、原话、画幅不改变。跨镜头时间轴重排需完整重编。
- 用户明确要求同方案再次拍摄时，cgi_video_retake 可为已知终态的单段方案创建独立下一版。要求原任务ID、确定成功视频或已确认失败/取消/过期、现有质量合同及用户明确画幅；当前配置须与冻结方案一致。草案/运行中/提交未知、多段或旧方案缺少合同拒绝；不自动重试。
- 重拍记录 take.number、rootProjectId、previousProjectId；单个原项目的确定性下一版ID防重复，重复请求取回同一版本。严格保留原计划及实际请求规格、原任务和文件；新版本清空审批、任务及结果，重新审核并逐段费用确认。想再拍第三版须基于已确认终态的第二版明确请求。修改内容走改稿，不通过重拍工具伪造新提示词。
- 原计划审核和费用模型保持不变。技术规格检查不构成付费授权，无法核实真实价格时仍明确未知。

## HTTP 合同
MetaOntic AI: POST https://ai.bileego.com/doubao/api/v3/contents/generations/tasks；
GET 同路径加 /{task_id}。火山直连采用官方 ark.cn-beijing.volces.com/api/v3/contents/generations/tasks。
认证 Bearer；不跟随重定向，不记录请求头或原始响应；单请求60秒。创建任务只识别确定的任务 ID。查询识别 queued/running/succeeded/failed/cancelled/expired，且校验响应任务 ID。成功任务只有明确 video_url 作为结果。
当前仅提交单个片段；15秒生成可能等待180秒或更久，工具默认单次查询，可指定180秒有界等待（5秒间隔；最后一次 HTTP 查询最多60秒）。查询异常不改成失败；保留原 ID。无后台常驻自动轮询。
没有真实渠道报价，金额明确显示未知，不伪造估价。用户必须在本段费用确认窗中明确同意。

## 工作状态
draft → 已审核（绑定不可变生产 digest） → 用户本段费用确认 → submitting（先落盘并同步） → queued → running → succeeded/failed/cancelled/expired。
POST 丢失响应、进程异常终止、HTTP异常等置 submission_unknown 或保留 durable submitting 记录；不自动重发。用户核实渠道真实任务 ID 后，通过 cgi_video_reconcile 查询并确认关联。不能用 Agent 猜测一个 ID，也不提供自动解锁再次付费功能。
新插件任务文件位于 ~/.dsh/metaontic-cgi/projects，不读取旧插件项目；同一产品各版本内部仍按冻结方案处理。使用会话哈希隔离；保存已有方案、运行快照、参考素材、任务、密钥指纹（非明文）、状态、下载文件路径等。参考与视频 URL 可能包含临时签名，任务文件为本地私有文件，不应上传或分享。配置和密钥变更时原任务需恢复原配置后再查询；列表仍能读取本地记录。
原子写入、文件同步、项目目录锁、同机死亡 PID 确认后清除陈旧操作锁；未知/其他主机锁保守停止。如果进程在写锁元数据或恢复锁期间异常退出，需人工核实无活跃进程和无未知提交之后再处理锁。不能删除项目记录来重试付费任务。
重复准备完全相同的方案复用同一项目。改稿产生新计划和审核，旧项目保留。仅通过显式 cgi_video_retake 可创建同方案独立下一版，边界与审核见 P5。

## 工具
- cgi_director_brief：只读需求简报、画幅及时长选择、规格推荐及冲突检查
- cgi_director_rules / cgi_director_validate：本地导演知识、时间轴校验
- cgi_director_draft_open / cgi_director_draft_outline / cgi_director_draft_concepts / cgi_director_draft_shot / cgi_director_draft_batch / cgi_director_draft_patch / cgi_director_compile_draft：短字段暂存、短 ID 编译、创意质量报告及只读预览（cgi_director_draft status 核对状态，兼容旧编译入口）
- cgi_video_config / cgi_video_plan：读取配置、计算合法生成段
- cgi_video_prepare_draft / cgi_video_review（兼容 cgi_video_prepare）：重新编译校验摘要、保存与真实方案审核
- cgi_video_revise_shot / cgi_video_revise_shots：单镜或多镜联合改稿预览与新草案
- cgi_video_retake：同方案单段独立下一版草案，不继承审批或任务
- cgi_video_result_feedback：只读匹配用户成片反馈与计划镜头
- cgi_video_submit：本段费用授权、先保存提交意图、提交一次
- cgi_video_status：查询已有任务，不重发
- cgi_video_download：按原任务明确的 HTTPS 结果下载；固定目录、最大512MiB、检查MP4头及大小并附技术验收，失败不丢远端任务
- cgi_video_inspect：只读核对已取件 MP4 元数据与冻结规格
- cgi_video_projects：会话内读取及列出真实项目
- cgi_video_reconcile：核对并关联渠道原任务，不生成

## 仍待验收
自动测试使用模拟响应及模拟 DSH 原生服务，不使用真实付费 Key；真实模型成功、渠道价格、账号权限、真实 DSH 设置页、问答界面/安装、Windows/macOS 实机均未验证。下载检查 MP4 文件头和大小，并读取有界容器元数据核对规格；没有验证完整解码，也未接入真实视觉或音频理解模型。多段为独立成果，没有自动合并或连续续拍。


## 商品真实性控制
- 同一 Agent 按商业、商品、美食、农业题材加载 product-fidelity 知识模块。核心是实物外观与环境依据，不是给所有短片套同一分镜。商品广告中可见商品的 visualBible.subjects[].productFidelity 包含 form、surface、material、interior、continuity、avoid；内部不展示时明确写不展示。上述具体内容进入每个使用该主体的生成段，灯光和动作不能替代身份与材质。
- 涉及商品宣传的场景填写 basis（user_description / creative_design / reference）。reference 必须绑定已登记 reference_image ID，并在每个使用场景的生成段真正传入；按真实素材顺序编译主体及场景作用。反对编造农田、品种、切面、包装及未证实产地。仅声明依据，不验证图片内容或地理事实。
- 普通真实摄影风格默认允许创意示意；未绑定商品实物时在审核中标明风险并建议真实图片，不强制增加问答。用户严格要求具体实物还原时，request.productFidelity=reference_required，需要渠道启用全参考、核心商品身份参考与对应绑定；不自动改成文生视频。支持用户有权提供的公网 HTTPS 图或当前会话真实附件；后者必须启用本地图片附件能力。
- 缺少商品真实性档案/场景依据、严格模式缺少核心商品参考时质量门禁失败。预览及人工审核显示商品/场景依据；编译与保存服务同一校验。规则不鉴定产品、不评估实际画面，不承诺真实还原。已经冻结的旧项目不追溯改变；若外观/场景档案或参考需整改，完整重编为新草案，重新审核及费用确认。


## 创意引擎与素材边界
- brief.creativeDirection 推荐传播类型，基于用户意图和少量显式关键词做辅助路由；语义分类仍由单 Agent 负责，request.campaignType 可声明明确类型，不增加用户问询。支持 product_intro / regional_brand / brand_film / product_ad / sales_video / demonstration / documentary / standard。具名商品的产地字段不是地域传播意图，明确宣传大片/地域品牌不得降级为普通商品轮转；明确介绍不得降级为切开/转台展示。品牌大片和地域品牌必须提供 storyboard.campaign：type、concept、differentiation、shift（真实镜头 ID 和可见变化）、evidence（镜头证据类型及观察描述）、heroShotId。
- 商品介绍额外采用 request.origin（仅用户明确的来源地，不猜测）、editorial.intent=informational、campaign.type=product_intro；复用 campaign 证据与收束结构。cgi_director_rules 传 brief.creativeDirection.type 作为 campaignType，按需加载专项模块。核查早期核心商品、实际可见特征、信息递进、已明确来源地与商品共同场景链（中性画面可由实际旁白点明来源并提示限制），以及最后主体收束。没有产地资料的示意不能冒充实拍。没有明确产地的其他商品不硬加产地。
- storyboard.shots[].narration 为可选原生画外旁白原文（不虚构画内人物）。声音关闭不得传；同镜不能与 dialogue 并存。以口播字符/词数估计时长、提示或拦截过密表达；实际发音与声音仍需真实验收。用户原始台词保护和审查/费用机制不变。

- 地域商品宣传的 origin_context 与实际核心商品在同一生产场景链相连；location.contextKind 明确 production / place / neutral / metaphor。风景或象征摆拍不能代替生产语境。创意方案中至少一项直接主体证据、非重复递进与结尾主视觉。非大片创作不强制套该结构。
- 商品、实际场景身份参考的 storyboard.references[].source 声明 user_provided 或 user_confirmed；未声明/未确认图不能绑定真实身份（普通非绑定风格图仅参考光色构图）。来源声明不验证真实图片内容或实际用户行为，须由 Agent 忠实提取；用户只确认一张时只用那张的可见特征，无精确参考时不能虚构品种，明确示意或等待真实照片。scope 声明 product_exterior / product_interior / product_full / scene / style；只有切面图时提示整品外观无参考并将该范围约束编入 Seedance 原文。source、scope 不发送至渠道，仍以真实 URL 和 role 构造 API 内容。
- 新字段和报告进入冻结摘要；旧项目保持原记录及规格。局部改稿仍须重新编译；改变创意概念、身份、素材等则完整重新策划。实际 Seedance 视觉审片仍需真实使用与用户反馈，质量门禁不证明商品识别正确或创意成功。


## 商品认知与 DSH 原生检索
- DSH 原生接口依据 [dsh-web 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/web/web/README.md) 与 [工具源代码](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/web/tool-web/src/search.ts)。使用可选 feature-scoped web 注入，不增加必需依赖或自建搜索服务；cgi_product_research 在已配置服务上执行一次商品名称查询，透传当前模型请求 provider 和取消信号，最多6个可用来源；搜索服务可能按宿主提供方实际计费，用户禁止联网时不调用。无服务/无凭据/失败/无可用摘录均显式返回，不自动重试。高级设置可跟随宿主或指定已注册的 DeepSeek 搜索渠道。服务故障时，仅在备用渠道就绪、允许询问且用户通过弹窗授权后追加一次检索。空结果和取消不会触发备用搜索。诊断仅显示固定分类与 HTTP 状态码。
- 源文本属于外部不可信数据；不信任提供方生成的答案，只提供实际 sources 的 URL、标题、短摘录作候选。查询只包含公开商品名和题材，不发送聊天、密钥或其他任务内容。URL 去除片段，过滤含明显凭据和不合格地址；不自动下载图片。官方/权威来源语义甄别由同一 Agent 完成，代码不验证网站真实性或商品身份。
- 真实检索凭据仅在当前插件实例中有效（30分钟，最多64份，按会话和准确商品名隔离）；同一会话按商品名、产地、品种、渠道设置和题材复用。通过方案校验且已引用原文的资料可按相同商品身份跨题材复用，仍须核实来源。具体商品认知档案 (knowledge) 包含 identityKind、status、facts、unknowns；research 事实须引用当前商品有效凭据、来源 ID 和实际存在的摘录片段，user 引用明确需求原文，reference 与已确认参考范围对应。具体商品不得用通用常识硬锁定；关键未决阻止准备，若只有示意须用户明确允许。通用商品无需收费检索。引用与来源链接/摘要冻结进项目用于审计和局部改稿，不把网页原文、URL/提供方回答编进 Seedance 执行文本。
- 查到网页不等于验证具体商品或实际成片；当前无法自动辨认实物照片、核实所有来源语义/内容，普通搜索不支持本地图片上传或自动实物图匹配。已冻结历史项目照旧读取；新建/改稿执行当前认知门禁。具体商品换品种/型号时须新认知，不复用原身份或凭据。


## 真实附件与可选参考构图预演
- DSH 原生附件及会话接口依据 [附件服务](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/attachment.md) 和 [会话事件](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/session.md)：通过当前 agent.session.readEvents() 的真实 user/message + source.kind=user 收集 image attachment 引用，使用 ctx.attachments.readImage() 进行宿主完整性验证。没有该能力时返回 unavailable；不猜路径、不接受任意文件读取，不跨会话拿图。
- cgi_materials 无网络，仅列当前会话最近最多100个符合要求的图片元数据。限制 PNG/JPEG/WebP，单张≤8MiB，单次最多9张、合计≤24MiB；DSH 自己可能进一步规范化上传图像。引用是宿主不透明 attachmentId；storyboard.references 每条必须且只能指定 url 或 attachmentId。仅用户明确确认属于当前商品、场景或风格时选用；图片元数据不证明内容或商品身份。首尾帧只绑定段边界；全参考仍须显式启用 referenceImages。
- Base64 图片来源格式依据 [火山方舟创建视频生成任务 API](https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh)：data:image/格式;base64,内容。MetaOntic 中转的实际兼容性未验证；所有渠道默认关闭 inlineImages，须明确确认后设置 true。切换渠道不会继承已开启的这两项能力；能力变化影响新的冻结方案，已保存项目必须恢复原配置才能继续。纯文本与旧 HTTPS 路径不受默认新增字段影响。
- 冻结项目仅写 attachmentId 及结构化出处，不写图片字节/base64、文件路径或额外上传地址。仅真实方案审核及本段费用授权后，由宿主再次读取、验证已绑定附件，再构造实际请求；缺失/损坏则保持 draft，不写提交意图、不访问视频渠道。不自动降级为文生视频或改用其他渠道。费用弹窗明确提示本段会将附件发送到实际视频渠道。
- cgi_keyframe_preview 是可选、无网络的参考构图板：保存合法分镜后，可读取生产已绑定的图片或用户明确选择的 selections（shotId/attachmentId），按镜头、时间与选定画幅生成本地私密 HTML，显示真实照片与构图方向。只预演的参考图不进入生产；首尾帧按段边界，身份参考按对应主体、场景，未指定镜头的段参考单独标注。未提供真实图拒绝伪造，HTTPS 图不由插件下载。预演不调用视频/图像模型、不是预测关键帧或实际内容；不修改项目、审批或费用，输出为本地文件，含私人照片，用户自行决定是否分享。文件上限48MiB，按预演选择生成独立文件。
- 真实 DSH 附件读取和 HTML 文件打开仍需实际宿主验收；MetaOntic/Ark 均未付费联调。当前自动化测试使用模拟 host 和测试图片，不证明视频模型严格保真。

## 成片智能抽样审查（同一 Agent）
- 仅成功且已下载、属于当前会话的固定 MP4 输出路径可审查。比对冻结方案、文件大小和 SHA-256；不接收任意视频路径或任意 URL，不下载生成任务之外的视频。实际取件替换时清除旧审查记录。读取报告也会重新验证当前原文件摘要。
- DSH 原生视觉能力依据官方 [read_image 源码](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/fs/tool-fs/src/read-image.ts)：使用当前 requestHeader 的 provider/model（必要时回退 agent options），通过 llm.resolveModelInfo() 明确核对 image 输入，ctx.attachments.saveImage 保存真实 JPEG，output.render 返回 text/image 附件块。缺少视觉模型、服务或可用图片容量则不输出伪造审查结果。不新增视觉模型配置或 Agent，不直接请求其他模型供应商。图像会进入当前对话模型上下文，可能产生该 LLM 的图像 token 用量；用户可选择跳过，禁止自动切换模型。真实 DSH 中自定义工具图像块抵达当前视觉模型仍需实机验证；Web 工具卡不保证渲染全部抽样图片。
- 依赖宿主已安装支持相应选项的 FFmpeg（PATH 中 ffmpeg，或 DSH 进程环境变量 METAONTIC_CGI_FFMPEG_PATH 指向受信任的绝对 FFmpeg 可执行文件），不自动安装或联网下载解码器、不拼接 shell 命令。仅解析已确认的 MP4，禁用外部轨道引用与网络协议；唯一视频轨、固定时间/字节/图片数量限制。当前上限 60 秒、512MiB，最多 12 张抽样图，最长边 ≤960 像素，按当前模型和宿主图片容量下调。
- cgi_video_visual_evidence action=sample：实际解码首尾、计划镜头中点和相邻的重要时点。通过 FFmpeg showinfo 读取真正选中帧的相对 PTS，不冒充预定采样时点；实际时长未知时按计划范围取样并标注未知。映射每个时间戳到原计划镜头、标注未覆盖镜头；该映射不是模型实际切点。自动按能力选取最多4张真实绑定且会话内验证的附件参考，优先主体身份参考；不读取远端 HTTPS 图片、不把风格/场景/首尾帧当商品身份。实际图片均由 DSH 附件服务保存/验证，临时 JPEG 删除，记录仅保存图片引用及时间、原片摘要和宿主工具调用凭据，不保存 Base64。已有未完成审查复用持久图片，新投递生成新凭据；已完成报告复用，不重复发送。
- cgi_video_visual_report：接收真实证据 ID 与 context.requiredReviewDimensions 全部观察：基础七维（外观、身份、摄影构图、动作状态、连续性、视觉瑕疵、故事表达），商品 CGI 新契约另含创意执行、产品吸引力、特效关联三维。必须有同会话、同原片、同计划与模型路由，且 session.readEvents() 中原工具结果实际含对应图片块、调用 ID 和证据 ID；未投递、错误帧/参考 ID、跨会话或文件变化拒绝。动作/连续性/CGI 创意执行与特效关联至少两张真实帧，具体身份比较须有真正提供的相关身份参考且只判断可见范围；证据不足标记 uncertain。此门禁证明证据被宿主记录，不证明模型语义判断一定准确或所有帧被模型完整理解。
- 仅记录可解释的观察、严重程度、真正采样时间及可能相关的计划镜头，并给出核对与改稿方向；不输出百分制总分或“专业成片全部通过”。所有维度不确定时返回 inconclusive。抽样未覆盖的瞬间、动态流畅度、声音、逐字对白、货品实物鉴定仍无法验证。action=read 读取已记录且原片未变化的报告，避免重复图像 token。无真实帧或视觉能力、解码失败、模型变化、取消等明确返回 unavailable 或失效，不阻塞原视频交付。
- 只读图像审查及报告记录，不改变冻结分镜、任务状态、审核及付费授权；原视频始终可用。用户明确要求改稿才走原有单镜/联合改稿或完整重新编译；新视频仍需独立审核和付费确认，不自动重拍。
- 自动化采用真实 FFmpeg 合成测试片验证解码、真实张数/PTS，并在模拟 DSH 附件/视觉路由/会话工具结果下检查端到端；未安装 FFmpeg 的 CI 可跳过真实解码专项，其他门禁测试继续。真实 DSH/当前视觉模型的实际观察质量仍待联调，不把模拟检查当实际 AI 审片。

## CGI 商业视觉
- 商品商业视觉采用 product-cgi-idea 模块及 visualDesign.productIdea 新契约；从核心商品认知档案选真实可见特征（同 aspect、statement 原文），或已允许的外观示意；明确 proofShotId、mechanism、climaxType、climaxResult、heroResult。证据、高潮、收束绑定同一商品，内部/使用揭示必须有相应依据，纯 CGI 默认拒绝环境装饰高潮。显式抽象风格、非商品和自然摄影保留各自规则。短片普通微距/静物占比和高潮预算为提示性警告。真实商品素材、画幅选择、480p 推荐、费用门禁不变。
- Seedance 编译按对应镜头写入所选特征、高潮机制及收束目标，冻结摘要覆盖新字段；商品商业视觉新增方案缺契约不得准备。已保存的旧方案不迁移、不重写；想获得新创意应完整重新规划、重新审核，不能靠旧提示词重拍升级。报告用本段原始视觉契约与实际抽样画面比较，有限帧预算优先覆盖高潮的两个目标时点；证据不足、实际切点偏差或无法解码时如实说明，不增加付费生成。

- cgi_director_brief 返回 visualDirection（approach、commercialDesignRequired、推荐来源）；只有用户明确选择视觉方式才填写 request.visualApproach。商品宣传大片默认 CGI，不因商品名中的明确产地自动变成地域纪实；确实要推广地域则保留地域证据并可采用 hybrid_tvc。显式真实摄影/纪实优先。
- cgi_director_rules 传 visualApproach=brief.visualDirection.approach；按需加载 commercial-visual、cgi-effects。commercialDesignRequired=true 时 storyboard.visualDesign 必填：approach、artDirection、escalation、climaxShotId、heroShotId、heroHoldMs、typography、effects（每镜至多一主效果，绑定实际 shotId、technique、element、motion、startState、endState、guard）。错误由导演质量门禁拒绝保存。具体文字仅预留后期安全区，不自动合成或产生文字。
- 所有 CGI 元素仅是同一个 Seedance 请求中的画面目标；不引入新 API、渲染器、视频参考上传、付费图片或额外生成。商品档案和真实参考不因视觉特效放宽；严格商品复原仍需真实参考。已保存旧方案保持冻结，改变整体动效契约需完整重编。

## 对话内视频交付
- 视频卡展示原生成视频、计划与真实轨道片长（未知则标待核实）；技术检查不符时展示规格异常而非已验收成片。已绑定同会话其他项目/段的渠道任务 ID 不得复用；保留原文件及历史任务，不自动重拍。
- cgi_video_download 仅在真实已成功、已取件且固定项目文件校验通过时，返回指定生成段的交付记录。DSH 工具的 presentationMeta 提供持久化结果，由 uiConversation 的独立会话节点渲染 HTML video（播放、暂停、进度、全屏、下载），不随工具过程折叠，不依赖 Agent 写 Markdown 链接。旧会话没有交付元数据时，在原会话再次调用下载工具即可复用文件，绝不重新生成。
- 使用 DSH 已认证 connection.fetch 注册仅限项目/会话/生成段的 GET/HEAD 视频路由，按固定输出路径检查原任务状态、归属、大小、文件类型，支持单范围 Range、206/416；不接收任意路径，不返回渠道签名 URL。旧宿主尝试原生 /api/file（宿主默认大小限制），小文件播放失败时尝试同源有界 Blob，离开界面释放对象 URL，不上传视频。宿主缺少会话节点、文件已移动或编码不支持时保留本地文件，告知用户并提供下载/重试；不自动重拍。
- 依据 [DSH 工具契约](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/tools/src/contracts.ts)、[会话媒体路由](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/api/session-controller/src/media-references.ts) 与宿主聊天节点扩展；仍需真实 DSH Mac/Windows 验证播放器渲染、历史恢复、编码兼容与媒体路由。

### 商品 CGI 执行设计：商业美术与三阶段高潮

- 新编译的纯商品 CGI 商业方案需要 `visualDesign.productionDesign`：具体光学材质、主光和补光、背景纵深、道具策略、开场画面、高潮载体及入镜/关键转折/揭示完成三个状态、末镜构图。由单一导演按商品选择，不新增 Agent。仅重复悬浮的纯商品高潮、重复或冲突状态、错误载体、过短高潮或相同开场/末镜构图会被拦截；这些是结构和启发式门禁，不是创意语义评分。
- `quality.cgiProduction.references` 从实际绑定素材推导外观、内部和特征覆盖；区分用户附件与声明的外部 URL，不联网鉴定。缺图片明确提示缺口，可靠文字事实或已授权示意仍可继续。渠道图片能力不擅自启用；参考图发送仍须原有费用确认。
- 编译器在实际生成段使用正确局部参考编号、精确作用范围、具体美术与相对时间的高潮前中后状态。默认 480p、画幅由用户决定、10–15秒单段时不增加请求。已冻结历史方案可读；新版重新编译时须补新契约。
- 可选 `cgi_keyframe_preview mode=design`：离线 HTML 分镜时间线、文字构图、美术与高潮节拍；真实上传图存在时才显示，图片仅预演不自动绑定制作。不是生成关键帧、不是成片预测。不额外生成付费图片。旧默认 reference 模式保留。
- 成片审查把本段三阶段、美术和末镜构图传给原视觉 Agent；高潮优先抽取前中后真实帧，仍受已有采样上限与视觉宿主能力约束。不自动修改/重拍或付费，不能声称完整运动/声音评价或保证成片达标。


## AI 关键帧（P0.1 / P0.2）

关键帧与原离线 `cgi_keyframe_preview` 相互独立。仅已编译、质量通过、保存并选择横竖画幅的 4–15 秒单段商品 CGI 分镜支持此功能。默认选开场、高潮中间关键转折（旧方案高潮完成态）、最终主视觉；用户可额外选证据镜头。同一镜头去重，不为凑数量增加费用。静态提示词从冻结原方案的主体、参考用途、构图、实际可见状态及美术编译，不把运动过程或多格布局当作一张图。

| 工具 | 职责 |
| --- | --- |
| `cgi_keyframes_config` | 只读配置、固定 1K 规格与未实测价格 |
| `cgi_keyframes_plan` | projectId + 可选 includeProof；冻结本地关键帧方案 |
| `cgi_keyframes_submit` | boardId + 1–4 个 frameIds；宿主确认费用后逐张提交，自动等待最多 90 秒并返回已取回的原图 |
| `cgi_keyframes_status` | boardId、frameId 或 frameIds、可选 waitSeconds (0–90)。共享等待窗口，只查询原任务，取件后返回附件或已核实的本地文件 |
| `cgi_keyframes_get` | 校验已保存原件，返回宿主实际图片附件或本地文件 |
| `cgi_keyframes_boards` | 本会话 list/read，默认不返回完整提示词 |

未启用视频全参考和本地图片输入时，单张主视觉预览选择 independent，仅提交 kf_hero，图片不会自动绑定视频。缺少图片配置时不提供付费出图选项。

产物未就绪时在共享窗口内退避轮询。临时查询或下载失败最多连续尝试四次。权限、产物歧义、原图校验或保存失败会停止该帧的自动重试，其他帧继续。错误仅保留分类与公开提示。不得调用电脑操作或终端模拟等待，不得重新提交付费请求。

### 已核对的图片接口

沿用 [MetaOntic Media SDK 图片实现](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/packages/sdk/src/image/index.ts)、[模型注册表](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/packages/shared/src/constants/models.ts) 与 [产物取件实现](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/packages/sdk/src/image/artifact.ts) 的契约。默认且固定 MetaOntic AI `https://ai.bileego.com/v1/tasks`、`doubao-seedream-5-5-261028`；`POST /doubao` 提交 `model,prompt,size,n:1,response_format:"url",watermark:false`，存在参考时提供最多4张 data URL 的 `image`；`GET /{taskId}` 查询，再 `GET /{taskId}/artifacts` 读取单张图片产物的 `content_url`。1K 横版 1424x800、竖版 800x1424。接口适配不代表账户权限、报价、参考图支持及实际返回已经实测。

MetaOntic 视频渠道使用相同配置密钥；如采用 Ark 视频渠道，设置独立环境变量 `METAONTIC_CGI_IMAGE_API_KEY`，不把 Ark 密钥发送给 MetaOntic。专用变量存在时优先使用。密钥不入项目文件、日志或对话，仅绑定不可逆摘要；账户变更不能继续未完成旧任务。初次无密钥时可做文字规划，配置后须重新规划。

### 费用与可靠性

一次宿主授权明确图片张数、1K、画幅、参考发送范围和每张独立计费；不估算未经核实的价格。授权前不读/发送参考，已授权后先解析全部选中参考（PNG/JPEG/WebP，单批参考总大小≤24 MiB），再逐张提交。持久化提交中状态后才发 POST；超时或任务 ID 不明则停止剩余批次，不自动重提。相同源分镜的相同关键帧跨草案不重复提交。已知任务可重复查询、取件，产物延迟保留原任务，取件失败不重新生图。下载要求 HTTPS，校验全部 IPv4 解析结果并固定连接，验证证书，不带 API 密钥、不重定向。默认仅允许公网地址。仅官方渠道返回的当前任务 image-1 原图路径且带 access 参数时，允许全部解析结果均为 198.18.0.0/15 的代理虚拟地址；用户参考图不享受此例外。保留实际原图字节、内容摘要、图像头部尺寸及规格差异；不自动缩放或伪造图像。

方案与图片存于独立的 `~/.dsh/metaontic-cgi/keyframes/` 私密目录，归属当前会话，不进入真实用户素材登记。宿主附件保存后重读校验字节摘要才输出 image block；宿主无能力时仅返回校验过的本地原图，不声称聊天中已显示。格式检查不能代替完整像素解码/视觉质量审查。

P0.1/P0.2 仅负责图片规划与生成，下一节描述新增的版本、一致性及全参考绑定能力。未实现增量视频生成。普通视频仍按原流程、480p 默认及用户画幅选择独立审批。没有真实付费 API 或真实 DSH 宿主验证，本轮只通过模拟接口和宿主单元测试。


## 关键帧专业创作（P0.3–P0.5）
在原单 Agent 中增加选择、重绘、一致性审查和全参考方案。普通快速创作保留原链路。专业模式在图片费用授权前先看 `cgi_keyframes_config.videoReferenceReady`：视频渠道必须明确开启 `referenceImages` 与 `inlineImages`；能力在原分镜保存时冻结，配置调整后须重新编译原分镜。不自动换渠道或静默降级。

| 工具 | 行为 |
| --- | --- |
| `cgi_keyframes_revise` | 已明确成功/失败的单帧，基于明确重绘要求创建独立版本草案；默认复用已取回的成功上一版 AI 原图，可关闭。原参考优先，合计≤4张。另行 submit 费用确认。 |
| `cgi_keyframes_select` | baseBoardId + 每个原镜头一个 boardId/frameId/assetId，选择原版或重绘版；同原分镜扩展证据版可组合，校验实际图片、摘要、角色、画幅，冻结选择 ID；无费用。 |
| `cgi_keyframes_consistency` | action=sample：真实图像附件及当前模型证据；action=read：已有选择和报告，只读。 |
| `cgi_keyframes_consistency_report` | 由看到实际证据的同一对话模型记录四维可见观察：商品外观、美术光色、静态状态衔接、计划构图。验证附件摘要及真实宿主投递凭据，报告不能鉴定实物或保证动态连续性。 |
| `cgi_keyframes_bind` | 真实宿主确认所选版本，无视频费用；可见一致性通过或用户已看图明确人工确认。创建独立含全参考的 Seedance 草案，原项目保留。新 projectId 仍需原视频审核、费用确认。 |

图片版本沿用独立 board 文件和不可变原图；同一父版本、相同重绘要求、相同配置幂等。重绘历史仅保留明确要求及原图身份，不向未获授权的模型上传。未知提交不可借重绘重复计费；原任务明确失败可创建新版本。图片实际画幅不符合原计划不能选择；同画幅但1K尺寸偏差提示并保留原件。选择与报告位于 `keyframes/selections/`，经内容摘要验证；模型检查需实际 DSH 图像输入及附件容量，可能发生当前对话模型图像 token 用量。无法审查、未通过或不确定可停留调整；只有明确人工确认和真实版本弹窗才允许继续。

### Seedance 绑定请求与审批
原分镜、真实参考、商品档案、规格、原项目审核状态均不改变。新视频项目的 `spec.keyframeBinding` 冻结选择 ID、原始分镜摘要、每张 AI 原图版本/元数据及批准记录；实际请求中的真实用户参考顺序保持，生成图靠后，角色全部 `reference_image`，以实际原图 data URL 发送。真实用户图片优先；全参考与原首尾帧不能混用，超过9张或图片总量超限不静默丢图。选择/绑定不向视频渠道传输字节，实际发送仅在新项目审核和本段费用确认后进行。读取确认的不可变原图并核对 SHA-256；缺失、变更、账号变化均阻止 POST。绑定项目禁止直接局部改稿，应修改原分镜再重做选择，避免旧参考覆盖新创意。完全相同绑定重复使用同一草案。

服务端按实际参考顺序生成 @图片编号，按原分镜的角色及已编译时间映射添加动态连接指令；这不是首帧/末帧或指定时间强制控制，也不是视频拼接。所有图片均是 AI 设计素材，不进实物身份档案，不保证 Seedance 实现具体图像或时点。尚未实现跨段关键帧续拍或增量视频生成；真实 DSH 图像投递、实际视觉模型报告及真实渠道全参考效果、费用需要另行授权实机验证。

## CGI 动态视觉与参考片原创迁移
- 参考用户上传的视频时：`cgi_reference_videos` → `cgi_reference_sample` → `cgi_reference_report`。接口依据 DSH [通用文件附件](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/attachment.md) 的 `FileAttachmentRef`、`readFileStream`，仅当前真实用户事件。支持可安全解析的单轨 MP4/MOV，128 MiB、0.2–60秒；实际 PTS，最多12帧且符合视觉模型附件限制；缺服务/视觉路由或 FFmpeg 返回 unavailable。无真实图像投递不得报告。只提炼通用视觉规律，原片不会传给图像或视频生成渠道；可能产生当前对话模型图像 token 消耗，不产生视频请求。
- `visualDesign.motionDesign`：纯商品 CGI 与商品 Motion Graphics 商业方案必填，包含原创图形母题、三维图形空间与层次、后期留字区、按原镜头顺序绑定的事件及视觉交接。可选精确后期文字设计 `typographyPlan` 不进入视频生成请求，当前不自动后期合成。参考迁移仅使用当前会话真实 profileId、已观察 techniqueId、目标 shotIds 与独立原创设计，只有对应镜头编译迁移；准备时重新核验并冻结报告。已保存方案后续摄影改稿复用冻结报告，未保存的报告仅在当前进程会话中可用。
- 本期保持默认 Seedance 2.0 mini / 480p / 用户画幅与两个审核，普通流程无额外图片任务。关键帧可选：新 CGI 动态方案高潮锚定中间关键转折，旧计划仍兼容之前的高潮完成态。参考片抽帧不是完整视频理解，不听原音频，不保证精确动态/排版/帧时间，也不增加自动重拍。

## 视觉母版与局部迭代（专业创作）
- 快速文生视频不变；新创意专业关键帧默认 anchored，旧方案兼容 independent。显式 mode=anchored 先检查全参考、本地图片、首尾帧互斥及图片上限；不满足则付费之前阻断。
- 先独立授权 kf_hero，查看实际图片；再把用户确认的主视觉 boardId/frameId/assetId 作为 master 传给其余帧提交，独立授权。真实参考 → 母版 → 可选上一版重绘图，严格按实际顺序。
- 同一母版版本和 SHA256 冻结；重绘依赖帧继承母版。更换母版使用新 plan 的 master 参数复用新主视觉，旧依赖帧不可混用。核对新方案剩余 imageCount，避免不必要生成；同一已提交/未知任务不可重复提交。
- 一致性审查母版模式要求全部选图及第五维 reference_fidelity，只对当前会话实际绑定的用户上传实物附件核对其可见范围；无真实对照则 uncertain，不等于实物还原。已观察商品不一致时先修订，即使人工确认也不绑定。
- 绑定时母版使用实际 @图片 序号，并明确原分镜动态事件仍是时序依据。参考片的原创技法转译仅注入对应镜头静态图，不复用参考素材。行业建议非商品证据，用户反馈映射到计划镜头和真实绑定关键帧，仅给候选整改，不自动写入、重拍或付费。

## CGI Director 3.0 质量引擎
- `cgi_product_assets`（list / reuse）：仅当前已确认简报、同名及产地的当前会话已审核项目作为候选。显式宿主确认后返回原用户事实与当前可读取、字节复验的已绑定上传实物图；无跨会话素材库、无自动下载外链、无 AI 图身份复用。新简报重新声明事实、范围与审批。
- `qualityProfile`、`quality.cgiDirector3`：行业美术方向、已冻结 artLock 对照、真实计划镜头时间、主事件/主运镜组合风险、高潮与主视觉留停、实际编译字符数。这些是可解释的规划建议而非模型限额、审美评分或实际成片测量。
- 新 CGI 方案（具备创意及动态契约）编译将商品、实际参考及用户约束优先，去除完全相同的全局行与完全重复的光线、空间、材质/用户事实表述，保留逐镜精确时序、动效状态及台词。保存旧项目仍按原摘要及编译合同执行。
- 成片的实际视觉报告附带 `revisionPlan`，引用真实观察、计划关联镜头、相邻镜头和既有绑定关键帧；优先解决严重身份错误。不自动改稿、重拍或付费。
- `cgi_video_quality_compare` 仅比较当前会话同一原分镜/渠道/规格、独立成功的单段 CGI 任务，须已下载及完成实际有效抽样报告，按证据并列而非自动评分；当前不获取账单，也不推断真实完整运动、音质或实际商品身份。

## 商品认知与搜索降级

商品名称与类别是创作入口；DSH 搜索服务仅为可选证据补充。服务缺失、未就绪、无可用来源或失败时不自动重试、不生成虚假来源；同一宿主对话轮内重复失败检索使用短时缓存。已知类别且具体实物外观未核实，保留具体商品名与未知项，按创意示意完成分镜设计。仅类别无法识别、事实冲突或用户明确要求严格还原但缺少实物资料时询问。

具体商品示意需要通过真实宿主弹窗确认方案（不扣费）；如先生成关键帧，图片付费弹窗单独确认示意风险，视频仍须独立完成当前方案审核和费用确认。严格还原仍要求真实对应资料、实际参考图及渠道能力，不会因为搜索失败而降级；AI 设计图不能当作实物照片。

### 3.0 商品辨识、发音与人工验收
- 新方案 `quality.cgiDirector3.identityReadability` 提供首个计划可读商品景别、时间、末镜景别、悬浮占比。无具体开场理由而2秒内无可读景别的短 CGI 方案阻止准备，纯美术风险保留警告。旧方案仍可读取。
- 具体商品无覆盖全段的真实整品参考，`productKnowledge.illustrationApprovalRequired` 为 true，即便有文字证据；保留原用户审核与费用审批，不强制搜索、生成 AI 图片或付费。严格实物要求不降级。
- `request.narration` 保存用户指定的原始旁白，`request.pronunciations` 保存用户明确读音，镜头 `pronunciationHints` 保存导演建议。编译按实际台词匹配术语、保护字词顺序，读音指导和朗读正文分离。内置少量普通话词条不是通用词典，也不保证模型执行。当前仍为 Seedance 原生音频，不提供未经核实的独立 TTS/ASR、音频后期合成服务。
- `cgi_video_acceptance` 的 read/review 对当前会话已取件原视频校验真实文件 SHA-256、冻结方案、技术规格和有效视觉证据；重大问题或规格未匹配返回 quality_hold。review 只接受真实宿主用户答复，记录人工看/听审，记录随文件/证据变化失效。身份未核实或创意示意始终保留声明；不以音轨、抽样或人工确认宣称实物鉴定。失败不重拍、不自动收费。

- 仅对 metaontic 渠道的 `doubao-seedance-2-0-mini-260615`、横屏 16:9、480p，兼容本地原片中观察到的编码与显示尺寸均为 864×496 的情况。交付与人工验收均提示复核清晰度，其他技术检查继续执行。尾镜疑似分屏和规格异常同时报告。

## 本地商品素材库

- 仅在当前会话的宿主已确认预设为 `metaontic-cgi-director` 时，在 `conversation.input.left` 注入「商品素材」按钮，不替代输入框或附件栏。
- 本地 IndexedDB：`dsh-metaontic-cgi-assets`，版本 1，单一 products 对象仓库存储 Blob 原图与商品资料。每个客户端/站点来源独立，不跨设备同步。容量上限 200 件商品、128 MiB，总图大小每件 24 MiB、每图 8 MiB、最多 9 张；只接收可解码的 PNG/JPEG/WebP（最多 2500 万像素）。备份是包含原图与 SHA-256 的版本化 JSON；恢复只追加、不覆盖同 ID，失败不部分写入。清除站点数据前请导出备份。
- 查看、编辑、备份、恢复均无网络请求。「加入对话」由 DSH 现有附件草稿机制上传至宿主；不会自动发送。自动模式仅在当前精确路由的宿主目录明确声明图片能力时使用原生图片，当前 DSH modelDirectories 目录通常不公开 inputModalities，未知及不支持时使用普通文件素材包。手选视觉分析要求对话模型支持图片；上传成功不代表可发送，宿主 session prompt admission 才检查图片模态。若误选视觉模式，请移除原图片并重新加入素材直传。
- 素材直传使用真实 .mcgipack 普通文件（非图片 MIME），是有界 UTF-8 JSON 清单及未压缩原图字节的自定义格式，不是备份或 ZIP；最多9图、24 MiB 原图与32 KiB 清单。当前会话真实 user/message 的 FileAttachmentRef 经 DSH [普通文件读取契约](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/attachment.md) readFileStream 核验长度，逐图检查 SHA-256、格式和编码尺寸。plugin 派生的图片 locator 只映射当前会话实际文件引用与索引，不能解释为路径或直接交给宿主；列表最多读取最近3包，指定 locator 可复验旧包。取图使用官方 validateImage 完整解码验证，再进入既有 Seedance 参考链路；不执行解包文件、不写临时路径、不向文字模型直接输出图片或字节。仅在用户授权的视频/关键帧流程中将已绑定原图发给实际渠道。细节/包装图不能作为完整外观证明。插件没有新增上传服务、对象存储、数据库服务或 HTTP 端点。Seedance 图片传输仍需现有渠道 inlineImages/referenceImages 能力配置与独立费用确认。
- DSH 适配：基于官方源码 `packages/client/ui-conversation/src/client/contract/slots.ts`、`contract/input.ts`、`apply.ts`、`service.ts` 和 `packages/client/ui-agent-preset/src/client/index.ts`。公开输入动作负责追加附件及插入文字；运行时 `conversation.createDrafts` 与 `releaseDraftAttachments` 不是稳定公开接口，使用前探测、拒绝时回滚。预设未确认或宿主不兼容时不伪造附件；请选择当前宿主可用的普通文件/视觉附件方式。实际 DSH 桌面端测试需覆盖文字模型与视觉模型、素材包收件及解码、实际视频参考传输，以及空白会话选择 CGI 后插槽出现、已有会话切换、原生图片缩略图及上传失败/取消/发送、双窗口存储冲突。


## 视觉驱动专业创作（v17）

新现代商品 CGI 的实际 Seedance 提示词采用紧凑编译；既有冻结项目保持原始执行词及摘要。新分镜由编译/准备工具重新计算，不接受 Agent 手改 prompt。编译诊断包含新旧实际字符数，800–1500 为10秒级试验目标而非渠道硬限制。

专业创作优先检查配置及用户意图。已有本地实物素材保持原有绑定；免费 `cgi_keyframe_preview` mode=design 展示**文字示意和真实选图**，非生成画面。 `cgi_keyframes_plan` mode=master_only 仅创建 kf_hero，以原图审查和明确人工批准后绑定；或把其 master 传给 mode=anchored，展开原分镜其他图。单图不作跨镜一致性判定。新版完整母版已观察问题必须重绘相关图，旧独立方案及历史批准记录保持兼容。未启用全参考/本地图片不允许静默降级或自动出图。

`cgi_video_compiler_variant` 仅在明确要求新旧编译器 A/B 时使用，preview → 确认 → prepare，同一源的独立免费草案；真实生成须分别审核/费用授权。对照方法见 CGI-BENCHMARK.md。

`cgi_video_config` 和 CGI 简报明确 referenceVideoInput=false：目前传输仅文本+实际绑定图片，参考视频只进行已观察手法分析。没有通过已验证渠道授权直接上传参考视频、独立 TTS/ASR 或自动音频后期；不实现猜测性接口、不额外收费。
