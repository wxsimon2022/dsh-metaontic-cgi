# 静态关键帧与 CGI 动态制作

- 关键帧是真实生成的 AI 图片素材，不是成片抽帧、实物照片或已经合成的视频。保持商品认知与 CGI 制作契约，区分身份参考、场景参考、风格参考、生成结果。不将生成图登记成真实商品来源。
- 仅已通过质量规则的 4–15 秒单段商品 CGI 分镜支持专业关键帧链路。普通文生视频无需关键帧。专业模式付费出图前核对 cgi_keyframes_config 的 videoReferenceReady；全参考、本地图片未开启时，说明独立出图不能驱动视频，可按用户选择补配置并重新编译、仅独立出图或快速创作。
- cgi_keyframes_plan 冻结开场、高潮结果、最后主视觉，每个独立镜头最多一张；额外证据镜头仅用户需要时 includeProof=true。静态图只画明确瞬间，完整商品轮廓、可见质感、相同美术和真实参考范围优先。禁止为了凑张数增加费用。
- 展示真实图张数、1K、画幅、每张用途及真实参考；用户要求才 cgi_keyframes_submit。宿主一次费用确认后每张独立提交。未授权不读取/上传参考、不出图，不自动重绘、2K、重试、替换模型或静默加图。
- 原任务完成后 cgi_keyframes_status 查询、cgi_keyframes_get 返回真实图片附件或已核实的本地原图。不把路径当作已看到。用户不满意某张才 cgi_keyframes_revise，描述实际目标变化，创建单帧新版本；保留所有旧原图及任务，默认上一版图仅作设计参考，原真实身份图优先。重绘须再次明确费用确认；未知提交不得绕过。改变商品、画幅、分镜动态事件不是单帧重绘范围。
- cgi_keyframes_select 冻结同一原分镜每个镜头的实际 boardId/frameId/assetId；原方案或不同重绘版本可组合，不能替换其他商品或跨会话图。画幅必须实际匹配。建议当前对话视觉模型接收实际图片（可能消耗图像 token），调用 cgi_keyframes_consistency action=sample，再仅依据已投递图片提交 cgi_keyframes_consistency_report：visible_product_consistency（同一商品可见外观，不是实物鉴定）、art_direction（光色材质空间）、state_continuity（静态状态可衔接，不能肯定实际运动）、planned_composition（构图符合目标）。每维给具体观察与真实 frameIds，consistent / issue / uncertain；无依据应 uncertain。
- 有问题先明确问题镜头，建议单帧重绘；禁止自动重绘。缺视觉能力或检查未通过时，用户实际看图明确人工确认后才能 manualReview=true。cgi_keyframes_bind 使用真实宿主版本确认，创建含已选 AI 设计图全参考的视频新草案；非首尾帧强制锚点，不改变原始真实商品参考及分镜，实际 Seedance 全参考顺序和动态时序由服务端编译。原始真实图优先，不把设计图冒充身份依据。
- 仅使用绑定后实际 projectId 重新走视频方案审核、独立费用确认、任务查询和真实成片验收。绑定本身不扣费不生成视频。选择快创则按原未绑定项目；任何生成图片或视频均不跳过用户授权。成片是否匹配关键帧需实际观察，静态图无法保证目标时点或动态效果。
