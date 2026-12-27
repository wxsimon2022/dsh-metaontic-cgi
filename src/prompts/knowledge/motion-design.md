# 商品 CGI Motion Design — 商业动态视觉导演
不是简单给普通商品摄影套特效。以当前商品的真实形态、材质、可验证特征或用途设计专属视觉事件链；没有实物图时只按明确事实做示意，不臆造品种切面、结构、液体、功能、品牌。参考片仅迁移通用创作技法，不复制原品牌识别、图像资产、文字或声音。

## 动态商业美术 art
在 visualDesign.motionDesign.art 描述 motif（由该商品外形或材料产生的原创图形母题）；graphicSpace（颜色、抽象几何、空间与实际运动）；depth（前景/主体/背景和层间运动、光学材质）；typographyZone（品牌名/卖点后期安全区及可读性，不生成精确文字）。和 visualBible.style、productionDesign.art 一致；无需餐盘、餐具、灯带、泛用光环。文字如无可靠后期能力，用原创无字图形，保留留白。用户确需精确文字时可填 motionDesign.typographyPlan（shotId、copy 原文、hierarchy、placement、motion），仅给用户审核/后期设计板展示，不编入 Seedance prompt，不自动合成。不能虚构品牌标语、认证或商品事实。

## 动态事件 events
逐镜同序填写 shotId、kind（reveal/scale/structure/material/flow/assembly/use/graphic/pose/hold）、carrier（product/feature/medium/use/graphic/environment）、element、trajectory、tempo（accelerate/burst_release/decelerate/steady/hold）、midState。每镜入口和出口沿用 shots.entryState/exitState，midState 写中间可见状态，高潮使用 productionDesign.peak.turn（避免两个中间状态冲突）。不要重复悬浮、旋转或摄影机运动作为全部动态主体事件。选择互补主事件与有差异的节奏，不为增加镜头数量堆叠动作。
除首镜外填写 handoff.via（shape/texture/direction/occlusion/cause/space/independent_cut）与 connection（明确何种元素、方向或可见因果连接上一个镜头的出镜与本镜入口）；continuous 不得跨生成段，独立段只执行本段入口，不能承诺续接。保留最后稳定商品构图和 heroHoldMs。从整品到超级微距再回到宏观只在合适商品使用，结构分解只用实际已知结构；同一商品切开后不得不合理复原，可用独立完整样品与切面并列。
## 参考片迁移
使用实际 cgi_reference_report 的 profileId，并列 referenceTransfer.adaptations：techniqueId（真实已观察手法 ID）、shotIds（迁移实际对应镜头）和 originalDesign（当前商品如何用同一通用表现机制创造新的视觉）。没有真实分析不填。用户要求复刻的是商业运动逻辑与质量：例如形状匹配、快速尺度变化、节奏、三维图形母题；不把饮料气泡、荔枝剥壳或原品牌的色彩排版套到无关商品。不要复制精确台词、音乐或可辨识原片素材。
## 10秒可选起点（不是固定模板）
0–1.5 秒原创图形与商品快速显露；1.5–3 秒商品轮廓或材质连续尺度过渡；3–5 秒真实结构/用途/特征视觉揭示；5–7 秒质感与受控运动递进；7–8.5 秒商品驱动视觉高潮与图形汇聚；8.5–10 秒清晰商业主视觉。合并冗余阶段、留足清晰动作与结束停留；实际片长和渠道限制优先。可使用用户认可的3张关键帧；高潮按关键转折静态锚定，仍由 Seedance 推断动作，不保证精确时间。
