# wmavr

看显卡、头显和家里的 Wi-Fi，判断这套 PCVR 能不能流畅串，卡在哪、该用哪种编码和码率。

## 页面

- [串流诊断](https://wmavr.com/rig/)：选显卡、头显、Wi-Fi 和场景，结果写进网址，可以直接复制链接分享
- [显卡](https://wmavr.com/gpu/)：48 张写明了硬件编码器的桌面卡，每张一页 `/gpu/<id>/`
- [头显](https://wmavr.com/headsets/)：4 台有公开码率上限的头显，每台一页 `/headset/<id>/`
- [组合](https://wmavr.com/combo/)：48 张卡 × 4 台头显，共 192 组，每组一页 `/combo/<gpu>-<headset>/`
- [头显对比](https://wmavr.com/compare/)：6 组两两对比，`/compare/<a>-vs-<b>/`
- [编码格式](https://wmavr.com/codec/)：AV1、HEVC、H.264 的编码、解码和网络门槛
- [网络参考](https://wmavr.com/wifi/)：Wi-Fi 5、Wi-Fi 6、Wi-Fi 6E，每档一页 `/network/<id>/`
- [硬件](https://wmavr.com/hardware/)：四台能算码率的头显，以及按接法收录的头显和眼镜
- [能力表](https://wmavr.com/table/)：诊断用的数字和出处
- [资源目录](https://wmavr.com/directory/)：串流、WebXR、空间视频、建筑可视化和三维资产
- 首页「[硬件入库](https://wmavr.com/)」：记录新头显和眼镜进入数据库，不做资讯转发

## 数据与生成

`data/rig.json` 是唯一数据源：显卡编码器、头显解码与码率上限、网络参考值、场景和出处。`js/diagnose.js` 是唯一判定逻辑，串流诊断页和所有生成页共用同一套结论。

`/gpu/<id>/`、`/headset/<id>/`、`/combo/<gpu>-<headset>/`、`/compare/<a>-vs-<b>/`、`/codec/<id>/`、`/network/<id>/` 以及对应栏目页、`sitemap.xml`、`robots.txt` 都由 `scripts/build.js` 生成，不要手改生成出来的 HTML。改数据后重新运行：

```
node scripts/build.js
node scripts/verify.js
```

`scripts/verify.js` 会检查每个页面的标题、描述、canonical、JSON-LD、h1 数量、站内链接是否可解析、sitemap 是否与页面集合一致，以及 `data/*.json` 的内部引用（出处、编码、生成目录与数据 id 是否对应）。

### 页面日期（lastmod）

每个生成页的 `lastmod`、页脚“本页数据更新于”和 JSON-LD `dateModified` 取该页实际依赖的实体、规则和出处里最新的 `updated`。依赖范围按页面内容确定：显卡页含该卡、全部头显、场景、Wi-Fi 6E、`rules`，以及页面底部「资料来源」里列出的 `sources` 条目；头显页、组合页、对比页、编码页同理，均为页面实际引用到的实体与出处；网络页和栏目页不列出处，只取相关实体与 `rules`。

- 只改某一项数据时，在对应实体上加 `"updated": "YYYY-MM-DD"`（显卡、头显、场景、网络、`codecs.<id>`、`sources` 条目、`rules` 均可），只有用到它的页面会更新日期。改 `sources` 条目只影响页面底部列出该出处的页面（例如改 `vd-1-29` 影响引用它的显卡页、头显页、组合页和编码页）。
- 没写 `updated` 的实体回退到全局 `data.dataDate`；`dataDate` 只在全站假设、方法或规则变化时改。
- `verify.js` 会校验所有 `updated` 与 sitemap `lastmod` 的格式，并确认 `lastmod` 与页面 JSON-LD 的 `dateModified` 一致。

单元测试：

```
node js/catalog.test.js
node js/diagnose.test.js
node js/rigurl.test.js
```

估算按 90Hz 和头显默认分辨率。码率来自 Virtual Desktop 的公开上限，网络按经验值。不测当前网速，也不预测某一款游戏的帧率。

网站：https://wmavr.com/
