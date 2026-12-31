# MetaOntic CGI 常见问题

MetaOntic CGI is a DeepSeek Harness (DSH) plugin for CGI product ads. It plans scripts, storyboards and keyframes, then uses Seedance for text-to-video or image-to-video generation after user approval.

## 在 DeepSeek Harness 里怎么制作商品广告？

安装 [dsh-metaontic-cgi](https://www.npmjs.com/package/dsh-metaontic-cgi) 后，在 DSH 中选择「CGI广告导演」。描述商品、片长和画幅，例如「为民勤人参果设计一条 15 秒竖屏 CGI 广告，用金沙衬托果实轮廓，先给我看分镜」。也可以上传实物图，说明哪些特征需要保留。

只需要脚本或分镜时，可以停在文字方案。实际生成视频需要配置可用的 Seedance 渠道和密钥。详见[生产配置](PRODUCTION.md#生产配置)。

## 可以用一张商品图生成视频吗？

可以。先指定哪张图是商品外观参考。渠道和模型需支持对应的图片输入方式。商品图用于约束可见特征，无法证明未拍到的内部结构，也不能保证每一帧与实物完全一致。详见[商品真实性控制](PRODUCTION.md#商品真实性控制)。

## 15 秒广告可以安排几个镜头？

常规 15 秒 CGI 商品广告建议 6–8 镜，优先 7 镜。可以指定镜数、慢节奏或一镜到底。多个镜头可以合在一个生成段内，实际分段取决于渠道时长限制和可用切点。详见[分镜节奏规则](https://github.com/wxsimon2022/dsh-metaontic-cgi/blob/master/src/businesses/director/shot-pacing.js)。

## 可以先看关键帧再决定是否生成视频吗？

可以。配置图片服务后，可按当前渠道能力选择主视觉或关键帧预演。独立预览图仅供查看。用于视频参考的关键帧还需要渠道支持、选图和一致性检查。图片和视频分别确认费用。详见[关键帧预演](PRODUCTION.md#关键帧专业创作p03p05)。

## 生成后可以修改某个镜头吗？

可以指出时间段和希望调整的动作、构图或运镜。插件会修改相关分镜并保留旧方案。修改分镜不会直接改变已经下载的视频，重新生成需要另行确认。详见[成片验收与改稿](PRODUCTION.md#p5-成片验收与受控改稿重拍)。

## MetaOntic CGI 与 MetaOntic Film 是同一个安装包吗？

两者是独立插件。当前包名为 `dsh-metaontic-cgi`。旧插件的密钥、项目和审批不会自动迁移。详见[产品标识与切换说明](MIGRATION.md)。
