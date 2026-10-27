# BeanLabel Pro · 软件测试与代码审查报告

> 审查对象：`C:/Users/huang/Desktop/GitHub/beanlabel-pro`
> 审查团队：软件测试专家团（主理人：陆谨；八域专家）
> 执行档：**review（离线）**　·　审查日期：2026-10-27
> 门禁结论：**不通过**

---

## 一、历史审查记录

经 `memory_keeper recall --project beanlabel-pro` 召回：**本次为该对象首次审查，无历史会话记录**（会话摘要库 0 条）。命中的教训均为本专家团自身工具的自检经验，与被审项目无关，仅作工具口径参考。本次结论全部基于重新取证。

---

## 二、项目画像

| 维度 | 结论 |
|---|---|
| 业务定位 | 咖啡豆标签管理与 A4 打印工具，支持桌面 + 移动端编辑、打印队列、A4 预览、浏览器内 300DPI PDF 导出 |
| 技术栈 | React 19 + TypeScript + Vite 6 + Mantine 9 + Tailwind CDN（前端）；Go 1.22 单二进制（`net/http`，零第三方依赖，后端） |
| 模块结构 | `src/components`(界面/标签)、`src/config`、`src/services`(db/ai/pdf)、`src/utils`(分页/队列/文字测量)、`backend/internal`(httpapi/store/config/logging) |
| 关键路径 | 标签库 CRUD → 打印队列 → 分页 → 浏览器内 PDF 导出；AI 风味/英文名生成（前端直连硅基流动） |
| 测试现状 | 3 个测试文件：`tests/print.test.mjs`（前端纯函数 8 用例）、`backend/internal/httpapi/api_test.go`、`backend/internal/store/templates_test.go` |
| 质量目标 | 正确分页、队列序列化健壮性、后端并发安全、PDF 可导出 |
| 关键风险 | 前端密码保护可绕过、AI Key 暴露前端、PDF 导出依赖外部 CDN、60×85 竖版排版、移动端共用桌面布局、无 CI/覆盖率 |

---

## 三、测试覆盖矩阵（20 类 · 三态）

| 类别 | 类型 | 状态 | 证据 |
|---|---|---|---|
| 功能层次 | 单元测试 | ✅ 已发现 | `tests/print.test.mjs`、`backend/*_test.go` |
| 功能层次 | 集成测试 | ❌ 未发现 | 无 integration 资产 |
| 功能层次 | 契约测试 | ❌ 未发现 | 无 pact/OpenAPI/Schema |
| 功能层次 | 系统/端到端 | ❌ 未发现 | 无 playwright/cypress |
| 功能层次 | 验收 UAT | ❌ 未发现 | 无 UAT 文档 |
| 功能保障 | 冒烟测试 | ❌ 未发现 | 无 smoke 脚本 |
| 功能保障 | 回归测试 | ❌ 未发现 | 无回归套件/CI |
| 功能保障 | 接口 API 测试 | ✅ 已发现 | `api_test.go` |
| 功能保障 | 探索性测试 | ⚠️ 待核实 | 仓库内无章程记录 |
| 非功能 | 性能测试 | ❌ 未发现 | 无压测脚本 |
| 非功能 | 安全测试 | ❌ 未发现 | 无 SAST/DAST/SCA 配置 |
| 非功能 | 兼容性测试 | ❌ 未发现 | 无浏览器矩阵 |
| 非功能 | 可用性测试 | ⚠️ 待核实 | 无可用性记录 |
| 非功能 | 无障碍测试 | ❌ 未发现 | 无 a11y 套件 |
| 非功能 | 可靠性测试 | ❌ 未发现 | 无故障注入/备份演练 |
| 度量流程 | 测试覆盖率 | ❌ 未发现 | 无 coverage 配置 |
| 度量流程 | 变异测试 | ❌ 未发现 | 无 stryker/mutmut |
| 度量流程 | QA 流程 | ❌ 未发现 | 无 CONTRIBUTING/TESTING |
| 度量流程 | 质量指标 | ❌ 未发现 | 无 lint/sonar |
| 度量流程 | 代码审查与整洁度 | ❌ 未发现 | 无 CODEOWNERS/审查规范 |

> 「未发现」= 本次只读扫描未命中，不代表"项目没做"；涉及"是否真测过"已结合实测与人工确认。

---

## 四、测试方案与执行档

- **目标**：验证分页/队列/打印逻辑、后端 CRUD 与并发安全、识别 bug 与可改进项、评估移动端适配。
- **执行档**：`review`（离线），范围 = 全 20 类全覆盖。
- **编排**：八域专家分四阶段并行审查，主理人汇编。

## 五、实测执行结果

| 命令 | 结果 |
|---|---|
| `npm test`（前端单测） | ✅ **8/8 通过** |
| `go test ./...`（后端） | ✅ **通过**（httpapi、store 均 ok，go1.27.3） |
| `go test -race ./...` | ⚠️ 未能实测（需 cgo/gcc，Windows 环境无 gcc） |
| `tsc --noEmit`（类型检查） | ✅ 通过（但 tsconfig **未开启 strict**） |

---

## 六、域结论表

| 审查维度 | 负责专家 | 结论 | 关键证据 |
|---|---|---|---|
| 单元·组件级 | 苏雅 | 不通过 | AI 解析/文字测量/组件级零覆盖，覆盖率/变异缺失 |
| 集成·接口级 | 柯砚 | 不通过 | 分页 page/limit 极值整型溢出 panic；db.ts 无测试 |
| 系统·验收级 | 白樾 | 不通过 | 核心链路无 E2E/BDD；烘焙日期时区错位 |
| 测试保障级 | 闻朔 | 不通过 | 冒烟/回归/探索缺失；browser.mjs 被删；无 CI |
| 性能·可靠性 | 骆骋 | 不通过 | 生产构建依赖外部 CDN；PDF 内存无上限 |
| 安全 | 关屿 | 不通过 | 后端 API 零鉴权(P0)；AI Key 进前端 bundle(P0) |
| 兼容·体验 | 阮清 | 不通过 | 60×85 竖版标签排版错误(P0)；user-scalable=no |
| 流程·度量·代码 | 何序 | 不通过 | 后端源码未纳入 git；无 CI/lint/strict |

---

## 七、阻断级问题（6 项，一票否决）

1. **【安全 P0】后端 API 零鉴权 + CORS `*`** —— `backend/internal/httpapi/api.go:32-45,57-71`。任何人手设 cookie `beanlabel_design_auth=authenticated` 即可绕过前端锁，或直接 curl 增删改 `/api/templates`（`AuthGuard.tsx:14-17` 仅比对固定字符串，默认密码"司马"硬编码）。
2. **【安全 P0】AI API Key 编译进前端 bundle** —— `src/config/api.ts:20`、`src/services/aiService.ts:169,271`。任意访问者可从 bundle/抓包提取 `sk-` 密钥盗刷。
3. **【兼容 P0】60×85「竖版」标签排版错误** —— `printLayout.ts:34-40`、`Label.tsx:262-268`。1240×877 横版 artwork 被等宽缩放（scale≈0.183），上下合计留白 50.1%，最小文字物理高度约 1mm，印出基本不可读。**这是用户最关注的移动端/打印正确性缺陷。**
4. **【性能 P0】生产构建依赖外部 CDN** —— `index.html:6,9,52-66`。Tailwind Play CDN + MiSans(jsDelivr) + importmap(aistudiocdn/esm.sh) 全部保留在生产产物，内网/断网下应用无法启动、导出必失败，与"单二进制零依赖"部署承诺不符。
5. **【集成 P1】print-history 分页整型溢出 panic** —— `backend/internal/httpapi/legacy.go:30-40`。`page/limit` 经 `positiveInt` 无上限，`(page-1)*limit` 可溢出为负导致切片越界 panic。
6. **【流程 P1】后端源码未纳入版本控制** —— `git status` 显示 `?? backend/`、`?? scripts/build-backend.mjs` 等未提交，唯一提交仅 "Initial import"，存在"提交即丢"风险。

---

## 八、其余重要问题（按域）

### 功能正确性
- **【严重】烘焙日期时区错位**：`Label.tsx:615` `new Date('YYYY-MM-DD')` 按 UTC 零点解析，西时区打印日期会错一天。建议改字符串切分拼年月日。
- **【一般】formatTextWithStrictLineBreak 未实现注释效果**：`Label.tsx:43-90` 仅给标点包 `nowrap`，未实现"标点不单独在行首"。
- **【一般】removeOne 靠字符串反解 jobId**：`PrintView.tsx:79` + `A4PrintLayout.tsx:22`，`PrintLabel` 已携带 `jobId` 却弃用，ID 格式变更即静默失效。

### 安全（续）
- **【P1】Cookie 无 HttpOnly/Secure + 全站无 CSP/X-Frame-Options/nosniff/HSTS**（`cookie.ts:9`）。
- **【P1】第三方 CDN 无 SRI**，供应链可被劫持执行任意 JS。

### 可靠性
- **【严重】PDF 多页导出内存随页数线性增长、无上限**，移动端 Safari 多页 OOM 风险（`exportPdf.tsx:33-50`）。
- **【一般】writeFileAtomic rename 后未 fsync 父目录**（`templates.go:198`），掉电不保证持久化。
- **【一般】后端全局 mutex + 锁内全量读 + fsync 写**，写吞吐串行（`templates.go:23,116-167`）。

### 移动端适配（专项）
- **【阻断】60×85 竖版排版错误**（见七.3）。
- **【严重】`user-scalable=no` 禁缩放**，违反 WCAG 1.4.4(AA)，移动端预览小字（烘焙日期≈5.6px）不可读且无法放大。
- **【一般】移动端与桌面共用 PrintView/DesktopView**，无独立 MobileView（`MobileView.tsx` 仅 re-export），无 <360px 超窄屏专项。
- **【一般】参数 Modal 非全屏 + DateInput `withinPortal:false`**，移动端日历易被裁剪。
- **【一般】无浏览器/设备兼容矩阵**，importmap 无 polyfill，旧 iOS Safari(<16.4) 整站白屏。

### 测试覆盖（关键缺口）
- AI 解析 `parseAIResponse/parseAINameResponse`（`aiService.ts:23-113`）零覆盖且不可直接测。
- 文字测量 `textMeasurement.ts`、`templateDisplay/cookie/id/navigationGuard` 零覆盖。
- **零组件测试**（无 vitest/@testing-library），React 组件全部裸奔。
- 无 E2E/BDD/冒烟/回归/探索；`tests/browser.mjs`、`tests/manage-browser.mjs` 在本轮 Go 重构中被删，PDF 导出链零回归保护。
- 伪覆盖：`print.test.mjs:40` "duplicates 丢弃"但无重复 id；`api_test.go:248` 未来时间戳使 7 天过滤分支永不触发。

### 工程/代码质量
- **无 CI/lint/覆盖率/严格类型门禁**：`tsconfig.json` 无 `strict:true`；无 eslint/prettier。
- **死代码/死依赖**：`MobileView.tsx`、`FullscreenPreview.tsx` 无引用；`dexie`/`dexie-react-hooks` 未使用；`backgroundTheme`（kraft/dark/minimal 主题）未实现；`db.getById` 未调用；importmap `@google/genai` 遗留。
- **【性能】Label 内部定义组件**（`Label.tsx:175-256` CountryFlag/MethodIcon），每次渲染重挂载、图片反复重载。
- **【一般】navigationGuard 生命周期缺失**：`setNavigationGuard` 的 cleanup 未消费，卸载时未清除（`DesktopView.tsx:42`、`PrintView.tsx:48`）。
- **【优化】PrintView 三个面板同时挂载**，搜索框每键重渲染整个 A4 预览，建议 useMemo + React.memo。

---

## 九、五要素问题清单（门禁级汇总，重点项）

| # | 问题描述 | bug 点 | 最优修改方案 | 修改目的 | 能否闭环 |
|---|---|---|---|---|---|
| 1 | 后端 API 零鉴权 + CORS `*` | `api.go:32-45,57-71` | 加鉴权中间件 + CORS 白名单 + CSRF 防护 | 防越权增删改 | 能（未授权请求应 401/403） |
| 2 | AI Key 进前端 bundle | `api.ts:20`、`aiService.ts:169` | 改后端代理，key 存服务端 | 防密钥泄露盗刷 | 能（产物 grep `sk-` 0 命中） |
| 3 | 60×85 竖版排版错误 | `printLayout.ts:34-40`、`Label.tsx:262` | 新增竖版独立布局（旋转/重排元素坐标） | 打印可读、无浪费留白 | 能（导出 PDF 逐格校验占满、最小字≥1.5mm） |
| 4 | 生产构建依赖外部 CDN | `index.html:6,9,52-66` | 全部走 vite 本地打包 + 移除 importmap/Play CDN | 内网/离线可部署可导出 | 能（断网屏蔽 4 域名后应用可启动可导出） |
| 5 | 分页极值整型溢出 panic | `legacy.go:30-40,55-61` | positiveInt 加上限 clamp，补极值用例 | 防异常 query 触发 panic | 能（先复现 panic 再修后 -race 全绿） |
| 6 | 后端源码未纳入版本控制 | `git status` | `git add backend/` 并拆分提交，`.workbuddy/` 入 .gitignore | 源码可追踪可回滚 | 能（git status 干净、无未跟踪源码） |
| 7 | 烘焙日期时区错位 | `Label.tsx:615` | 改字符串切分拼年月日，去掉 `new Date()` | 防打印日期错一天 | 能（UTC-8 环境断言日期正确） |
| 8 | 核心链路无 E2E/BDD/冒烟 | 无 e2e/、无 .feature | 引入 Playwright 落地 J1–J4 + smoke 脚本 | 防止核心流程回归 | 能（E2E 全绿覆盖 UI→API→DB→下载） |
| 9 | 无 CI/lint/覆盖率/strict | `tsconfig.json`、`package.json` | 加 CI workflow + eslint + vitest coverage + `strict:true` | 可复算质量门禁 | 能（CI 全绿且覆盖率报告产出） |
| 10 | 移动端禁缩放 + 小字不可读 | `index.html:5` | 删 `user-scalable=no`/`maximum-scale=1` | 达标 WCAG 1.4.4 | 能（200% 缩放无截断） |

---

## 十、门禁结论

**结论：不通过**

- 8 个审查维度**全部判定不通过**；6 项阻断级问题（后端零鉴权、AI Key 泄露、60×85 竖版排版错误、外部 CDN 依赖、分页溢出 panic、后端未纳版本控制）触发一票否决。
- 复评条件：至少修复 6 项阻断级问题后重新审查；建议按优先级 P0 → P1 → 覆盖缺口依次闭环。
- 正面评价：前端纯函数单测质量高（断言强、隔离好）、后端并发安全 + 原子写 + 优雅停机实现扎实、Go 后端测试实测通过、ARIA 基础较好。

### 修复优先级建议

1. **立即（P0 阻断）**：后端 API 鉴权 + CORS 白名单；AI Key 移出前端；60×85 竖版独立布局；消除生产 CDN 依赖。
2. **短期（P1）**：分页溢出修复；后端源码纳入 git；补 CI/lint/strict。
3. **中期**：补 E2E/冒烟/组件测试、AI 解析与文字测量单测、时区修复、移动端缩放与 Modal 优化、死代码清理。

> 本报告为审查意见，最终是否放行由用户及其团队决定。审查全程只读，未修改任何被审代码。
