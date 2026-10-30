# 使用说明

## 标签与打印

1. `#/edit` 为标签管理入口。输入管理密码后，可以新建、搜索、编辑和删除标签。密码通过后端环境变量 `ADMIN_PASSWORD` 设置（无默认值，未配置则无法登录）。
2. `#/print` 为默认打印台。选择标签，设置烘焙日期、重量和数量后加入队列。打印参数只影响队列副本。
3. 点击预览检查 A4 排版，再下载 PDF。105×74 mm 横版每页 8 张，60×85 mm 每页 9 张；不同尺寸自动换页。
4. PDF 为 300 DPI 图片型文件。打印请选择“实际大小 / 100%”，避免缩放。
5. 标签按店铺分成两组：`记忆点咖啡`（店铺 A 排版）/ `三方店铺`（店铺 B 排版）。在编辑页「标签规格与冲煮」的「所属分组」里切换，分组同时决定排版；两版内容字段完全一致，只是元素位置和左上角国名位的呈现方式不同。老标签没有版本字段时归入 `记忆点咖啡` 并按原版渲染。
6. 标签库和打印台都带分组筛选与字母检索：点分组胶囊只看某一组，检索支持中文（`清露`）、拼音首字母（`QLGX` / `qlgx`）和全拼（`qinglu`）。检索只过滤组内成员，分组标题始终保留。

打印队列保存在当前标签页的 sessionStorage，刷新或往返管理页可以恢复，关闭标签页后结束。Safari 如未自动下载，可点击生成后的下载链接保存或分享文件。

## 调整某一家店的排版

每家店的东西都在一个文件里，互不影响：

| 文件 | 内容 |
| --- | --- |
| `src/labels/storeA.tsx` | 店铺 A（原版）：`LABEL_CONFIG_STORE_A` + 该店的国家位 / 中英文名组件 |
| `src/labels/storeB.tsx` | 店铺 B（另一家店）：`LABEL_CONFIG_STORE_B` + 该店的组件 |
| `src/labels/shared.ts` | 两家店共用：画布尺寸、配色、字号间距、字符限制、打印与 AI 配置 |
| `src/labels/parts.tsx` | 共用零件：`CountryFlagImage`（国名+国旗组合图）、`NameBlock`（名字，支持一行 / 两行） |
| `src/labels/index.ts` | 按版本取配置 / 组件（`getLabelConfig`、`getLabelSlots`） |

- 挪位置：改对应店文件里 `elements` 的 `x` / `y`（像素，画布 1240×877）。
- 注意中文名用的是 `bottom`（离底部距离），不是 `top`。
- 国家位、中英文名是**各店自己的组件**，不只是坐标不同：字号、字体、对齐、要不要放国旗、要不要中英双语，都在那家店的 `<Country>` / `<NameCn>` / `<NameEn>` 里改，不会串到另一家。
- 店铺 B 的国家位用大图 `public/flags/{code}_big.png`（434×305：上方国旗 + 下方中英文国名），店铺 A 仍用 `{code}.png` 的窄条组合图。**新增大图时要同时把国家代码加进 `src/config/countries.ts` 的 `BIG_FLAG_CODES`**，否则该国家会回落到文字国名（这样处理是为了不发出 404 图片请求——标签导出遇到加载失败的图片会直接中止）。
- 名字的拼接方式由 `styles.nameLayout` 决定：`inline` = 前缀 · 后缀排一行（店铺 A 的中英文名、店铺 B 的英文名）；`stacked` = 前缀一行、后缀一行（店铺 B 的中文名，两行间距改 `storeB.tsx` 里的 `NAME_LINE_GAP`）。字号会自动按排布方式收缩——分两行时只看更宽的那一行，不会因为两行相加而把字缩得过小。
- 分隔符由 `styles.nameDivider` 决定：店铺 A 是 `{ cn: '·', en: '·' }`；店铺 B 传空字符串，所以中英文名都不带「·」，英文名两段之间改用 `storeB.tsx` 里的 `EN_GAP` 留白。
- 冲煮建议图有两套底图，靠 `styles.method.imageSuffix` 选：`''` = `pour-over.png` / `espresso.png`（497×609，顶部带「imprint coffee bean · 记忆点咖啡」圆章，店铺 A 用）；`'_other'` = `pour-over_other.png` / `espresso_other.png`（497×200，只有 5 个图标和冲煮信息，无印章，店铺 B 用）。圆章不是独立元素，它印在原图里；想从带章原图上裁掉，才需要 `cropTop`（设 `436` 裁掉顶部 0–282 行的印章，设 `0` 不裁）。

## 字体与图片

界面与标签使用 MiSans VF，字体遵循[小米字体许可](https://hyperos.mi.com/font/zh/)。图片统一放在 `public/`，通过 `/flags/...` 等路径访问。

导出 PDF 前会等待字体和图片加载；加载失败会停止导出，保留队列。可执行 `node scripts/check-font.js` 检查字体 CDN。

当前前端在浏览器内生成 PDF。旧 `/api/export-pdf` 接口已下线，后端固定返回 `410`；打印历史与统计改由 `/api/print-history`、`/api/print-stats` 提供。

## 单元测试

```bash
npm test
```

覆盖分页布局（`paginateQueue`、`fitLabel`、`getPrintGrid`）与打印队列的序列化/恢复，不依赖后端和浏览器。
