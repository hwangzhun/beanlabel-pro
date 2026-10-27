# Go 后端

BeanLabel Pro 的唯一后端实现。单二进制、零第三方依赖、无需 Node 运行时，同时提供 `dist/` 前端与 `/api` 接口。

## 结构

```text
backend/
  cmd/server/main.go            入口：配置、监听、优雅退出
  internal/config/config.go     端口与目录解析
  internal/logging/logger.go    控制台彩色日志 + 按大小轮转的文件日志
  internal/store/templates.go   模板存储：互斥锁 + 原子写（临时文件 + rename）
  internal/store/history.go     打印历史与统计（只读）
  internal/httpapi/api.go       路由、CORS、访问日志
  internal/httpapi/static.go    dist/public 静态托管与 SPA 回落
  internal/httpapi/templates.go 模板 CRUD
  internal/httpapi/legacy.go    打印历史/统计、已下线的 export-pdf
```

## 构建与运行

```bash
# 构建到 backend/bin/
npm run backend:build

# 构建并直接启动（开发用）
npm run backend:dev

# 交叉编译给 Linux 服务器
node scripts/build-backend.mjs --target linux-amd64

# 直接跑二进制（必须在项目根目录，或显式指定 -root）
./backend/bin/beanlabel-server -root .
```

默认监听 `2001`，同时提供 `dist/` 前端与 `/api` 接口。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `2001` | 监听端口 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `APP_ROOT` | 当前工作目录 | 项目根目录，也可用 `-root <path>` 覆盖 |
| `GO_BIN` | 自动探测 | 构建脚本使用的 go 可执行文件路径 |

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/templates` | 模板列表 |
| GET | `/api/templates/{id}` | 单个模板 |
| POST | `/api/templates` | 新增或更新（按 id） |
| DELETE | `/api/templates/{id}` | 删除 |
| GET | `/api/print-history?page=&limit=` | 打印历史分页 |
| GET | `/api/print-stats` | 打印统计 |
| POST | `/api/export-pdf` | 已下线，返回 `410` |

## 与已移除的 Node 版的差异

旧版 `server.js`（Express）与 `logger.js` 已删除，Node 现仅用于构建前端与打包部署产物。相对旧版的改进：

- `/api/export-pdf` 不再实现：PDF 由浏览器端生成，接口固定返回 `410` 并说明原因。因此后端不再需要 Puppeteer 与 Chromium。
- 数据写入改为「临时文件 + rename」原子替换，并加互斥锁；Node 版并发保存存在互相覆盖的风险。
- 模板以原始 JSON 整体保存，后端不解析字段，新增字段不会被丢弃。
- 未知 `/api/*` 路径返回 JSON 404，不再回落成前端 HTML。
- 缺少扩展名的静态资源缺失时返回 404，不再把 `index.html` 当作 JS/CSS 返回。
