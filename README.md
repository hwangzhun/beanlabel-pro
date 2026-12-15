# BeanLabel Pro

咖啡豆标签管理和打印工具，支持桌面与移动端编辑、打印队列、A4 预览和浏览器 PDF 导出。

## 本地运行

前端构建需要 Node.js 22.18+，可使用 `nvm use` 切换到 Node.js 22。后端为 Go 单二进制，另需 Go 1.22+（仅构建需要，运行时不依赖 Node 和 Go）。

```bash
npm ci
cp .env.example .env
npm run dev:full
```

打开 `http://localhost:18080`，后端默认监听 `18081`（可用 `VITE_PORT` / `PORT` 覆盖）。AI 功能可选，需要在后端环境变量填写 `AI_API_KEY`。

局域网内的其他设备访问 `http://<本机局域网IP>:18080`。前端默认请求同源 `/api`，由 Vite 转发到后端，无需将 API 地址改为局域网 IP；请保持 `VITE_API_URL` 未设置或为空，并确保防火墙允许前端端口入站。修改 Vite 配置或环境变量后需重启开发服务。

端口默认取 15000 以上，是为了避开 Windows 在启用 Hyper-V / WSL2 / Docker Desktop 后成段预留的端口（这些预留段会让 `bind` 直接报 `EACCES` / 10013，例如 2000、2001 就可能整体落在预留段 1915~2014 内）。需要换端口时改 `.env` 里的 `VITE_PORT`（前端）和 `PORT`（后端）即可，Vite 代理会随 `PORT` 联动，无需再改代码；排查端口状态可用 `netsh int ipv4 show excludedportrange protocol=tcp`。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev:full` | 前端 + Go 后端同时启动 |
| `npm run dev` | 仅启动前端（后端需另行启动） |
| `npm run backend:build` | 构建 Go 后端到 `backend/bin/` |
| `npm run backend:dev` | 构建并启动 Go 后端 |
| `npm run typecheck` | TypeScript 检查 |
| `npm test` | 分页与打印队列单元测试 |
| `npm run build` | 生成前端 dist/ |
| `npm run build:deploy` | 生成 Go 部署包 deploy/（默认 linux-amd64） |
| `npm run preview` | 预览前端构建，后端需另行启动 |
| `npm run check:font` | 检查 MiSans 字体 CDN 可用性 |

## 目录结构

```text
src/
  components/        界面及标签组件
  config/            API、认证、国家/烘焙度等基础配置
  labels/            两家店各自的标签排版（storeA/storeB：配置 + 组件）
  services/          数据、AI 和 PDF 服务
  styles/            界面样式
  utils/             分页、队列、资源加载等工具
  App.tsx            应用路由
  index.tsx          前端入口
  theme.ts           Mantine 主题
  types.ts           数据类型
public/              图片资源
backend/             Go 后端（单二进制，同时托管前端与 /api）
scripts/             构建、部署打包和字体检查脚本
tests/               分页与打印队列单元测试
docs/                使用与部署说明
```

后端只有一套实现：`backend/` 下的 Go 服务，单二进制、零第三方依赖，运行时约 13MB 内存，不需要 Node 与 Chromium，同时提供 `dist/` 前端和 `/api` 接口。Node 仅用于构建前端和打包部署产物。Go 后端需要 Go 1.22+ 才能构建，运行时不依赖 Go 环境。详见 [backend/README.md](backend/README.md)。

`data/`、`logs/`、`node_modules/`、`dist/` 和 `deploy/` 是本地数据或生成目录，不提交到 Git。初始标签库为空；保存标签时后端创建 `data/templates.json`。

## 环境配置

只提交 `.env.example`。前端构建变量放在 `.env`/`.env.local`，服务端运行期变量通过环境变量注入（见下表）。管理页密码由后端校验，通过环境变量 `ADMIN_PASSWORD` 设置，修改后需重启后端服务。

| 变量 | 说明 |
| --- | --- |
| `VITE_API_URL` | 默认留空，使用同源 /api；仅前后端分开部署时填写后端地址 |
| `ADMIN_PASSWORD` | 管理页登录密码（服务端校验），必填，无默认值 |
| `AI_API_KEY` | AI 密钥，仅存服务端，绝不下发到前端；留空则 AI 功能不可用 |
| `AI_BASE_URL` | AI API 地址（OpenAI 兼容），默认 `https://api.siliconflow.cn/v1` |
| `AI_MODEL` | 模型名称，默认 `Qwen/Qwen3-8B`，可改为 `deepseek-chat` 等 |
| `CORS_ORIGINS` | 允许跨源访问的 Origin 白名单（逗号分隔）；留空表示仅同源 |
| `AI_RATE_LIMIT_PER_MIN` | 单 IP 每分钟 AI 调用上限，默认 `10`，`0` 关闭 |
| `AI_DAILY_BUDGET` | 全站每自然日 AI 调用总次数上限，默认 `300`，`0` 关闭 |
| `AI_MAX_CONCURRENCY` | 并发的 AI 外呼数上限，默认 `4`，`0` 关闭 |
| `AI_BUDGET_TZ` | 每日预算重置时区（如 `Asia/Shanghai`），留空用服务器本地时区 |
| `LOGIN_MAX_FAILURES` / `LOGIN_LOCK_SECONDS` | 同一 IP 连续失败多少次后锁定、锁多久，默认 `5` / `600` 秒 |
| `LOGIN_GLOBAL_MAX_FAILURES` | 10 分钟内全站失败总数超阈值则统一加延迟，默认 `60` |
| `GLOBAL_RATE_LIMIT_PER_MIN` | 其余 `/api` 的单 IP 兜底配额，默认 `240`，`0` 关闭 |
| `TRUSTED_PROXIES` | 可信反代地址/CIDR，默认回环；`none` 表示不采信转发头 |

限流全部在 Go 后端进程内完成：AI 与登录接口有独立配额，其余 `/api` 走全局兜底。超限返回 `429` 与 `Retry-After`，前端会提示「请 N 秒后再试」并让 AI 按钮进入倒计时冷却。所有阈值填 `0` 即关闭对应档位（启动日志会告警）。详细说明见 [backend/README.md](backend/README.md#限流与防滥用)。

Vite 只会把 `VITE_*` 配置编译到浏览器代码中。管理页密码与 AI 密钥均为服务端变量，不再进入前端 bundle；写操作（新增/编辑/删除标签）与 AI 调用需登录后携带会话 token 访问后端。

生产环境由 Go 后端同时提供前端和 API 时，也应保持 `VITE_API_URL` 为空。检查 `.env.production.local` 是否覆盖了该变量；修改后重新构建。`npm run preview` 同样代理 `/api`，但仍需另行启动后端。

## 使用和部署

- [使用说明](docs/usage.md)
- [部署说明](docs/deployment.md)

技术栈：React 19、TypeScript、Vite、Mantine、Go（后端）、html2canvas 和 jsPDF。标签样式使用 Tailwind CDN；MiSans 字体通过 jsDelivr 加载。
