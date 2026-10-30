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
  internal/httpapi/api.go       路由、CORS、访问日志、限流中间件装配
  internal/httpapi/ratelimit.go 限流内核：令牌桶、可信代理解析、登录防爆破、每日预算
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

启动时按 `.env` → `.env.local` 的顺序读服务根目录下的 dotenv 文件，**只注入进程环境里尚不存在的键**，所以同名键以 `.env` 为准、已有的系统环境变量优先级最高。文件缺失静默跳过。改完必须重启进程才生效。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `2001` | 监听端口 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `APP_ROOT` | 当前工作目录 | 项目根目录，也可用 `-root <path>` 覆盖 |
| `GO_BIN` | 自动探测 | 构建脚本使用的 go 可执行文件路径 |
| `ADMIN_PASSWORD` | 无（为空则无法登录） | 管理页登录密码 |
| `CORS_ORIGINS` | 空（仅同源） | 允许跨源的 Origin 白名单，逗号分隔 |
| `AI_API_KEY` | 空 | 大模型密钥，仅存服务端 |
| `AI_BASE_URL` | `https://api.siliconflow.cn/v1` | OpenAI 兼容地址 |
| `AI_MODEL` | `Qwen/Qwen3-8B` | 模型名 |

限流相关（详见上文「限流与防滥用」）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `AI_RATE_LIMIT_PER_MIN` | `10` | 单 IP 每分钟 AI 调用次数 |
| `AI_DAILY_BUDGET` | `300` | 全站每自然日 AI 调用总次数 |
| `AI_MAX_CONCURRENCY` | `4` | 同时在飞的大模型外呼数 |
| `AI_BUDGET_TZ` | 空（服务器本地时区） | 每日预算重置时区，如 `Asia/Shanghai` |
| `LOGIN_MAX_FAILURES` | `5` | 同一 IP 连续登录失败多少次后锁定 |
| `LOGIN_LOCK_SECONDS` | `600` | 登录锁定时长（秒） |
| `LOGIN_GLOBAL_MAX_FAILURES` | `60` | 10 分钟内全站失败数超过则统一加 500ms 延迟 |
| `GLOBAL_RATE_LIMIT_PER_MIN` | `240` | 其余 `/api` 的单 IP 兜底配额 |
| `TRUSTED_PROXIES` | `127.0.0.1/32,::1/128` | 可信反代地址或 CIDR，`none` 表示不采信转发头 |

## 接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 公开 | 健康检查 |
| POST | `/api/auth/login` | 公开 | 密码换会话 token（有失败次数限制） |
| GET | `/api/templates` | 公开 | 模板列表（打印台 `#/print` 免登录依赖） |
| GET | `/api/templates/{id}` | 公开 | 单个模板 |
| POST | `/api/templates` | 需登录 | 新增或更新（按 id） |
| DELETE | `/api/templates/{id}` | 需登录 | 删除 |
| POST | `/api/ai/flavor` | 需登录 | 中文风味 → 中英双语（限流最严） |
| POST | `/api/ai/name` | 需登录 | 中文名 → 英文前后缀（限流最严） |
| GET | `/api/print-history?page=&limit=` | 需登录 | 打印历史分页 |
| GET | `/api/print-stats` | 需登录 | 打印统计 |
| POST | `/api/export-pdf` | — | 已下线，返回 `410` |

## 限流与防滥用

三档独立限流，全部为进程内计数（单机单进程部署足够，重启即清零）：

| 档位 | 作用范围 | 默认 | 关闭方式 |
| --- | --- | --- | --- |
| AI 单 IP | `POST /api/ai/*`，每分钟每 IP | 10 次 | `AI_RATE_LIMIT_PER_MIN=0` |
| AI 每日预算 | `POST /api/ai/*`，全站每自然日 | 300 次 | `AI_DAILY_BUDGET=0` |
| AI 并发闸门 | 同时在飞的外呼 | 4 个 | `AI_MAX_CONCURRENCY=0` |
| 登录防爆破 | `POST /api/auth/login`，同一 IP 连续失败 | 5 次锁 10 分钟 | `LOGIN_MAX_FAILURES=0` |
| 全局兜底 | 其余 `/api`，每分钟每 IP | 240 次 | `GLOBAL_RATE_LIMIT_PER_MIN=0` |

**所有阈值 `0` 或负数表示关闭该档**，启动日志会对关闭的档位输出 `Warn`，避免「关了忘开」。

超限时返回 `429`，响应头带 `Retry-After` / `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset`，响应体形如：

```json
{"error":"AI 调用过于频繁，请稍后再试","code":"ai_rate_limited","retryAfter":6}
```

`code` 取值：`ai_rate_limited`、`ai_daily_budget_exhausted`、`ai_busy`、`login_locked`、`rate_limited`。
AI 成功响应也会回显 `X-RateLimit-Remaining` 与 `X-AI-Daily-Remaining`，便于观察是否逼近阈值。

限流按客户端 IP 计数。线上 80 端口由同机 OpenResty 反代，因此默认信任回环地址的转发头
（`TRUSTED_PROXIES=127.0.0.1/32,::1/128`）；只有直连对端命中该列表时才采信
`X-Forwarded-For` / `X-Real-IP`，否则一律使用 TCP 对端地址，防止客户端伪造头绕过限流。

> 若 `logs/combined.log` 里 429 的 `ip` 全是 `127.0.0.1`，说明反代没有透传客户端地址，
> 需在反代加 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` 与
> `proxy_set_header X-Real-IP $remote_addr;`，否则按 IP 的限流会退化成全局限流。


## 与已移除的 Node 版的差异

旧版 `server.js`（Express）与 `logger.js` 已删除，Node 现仅用于构建前端与打包部署产物。相对旧版的改进：

- `/api/export-pdf` 不再实现：PDF 由浏览器端生成，接口固定返回 `410` 并说明原因。因此后端不再需要 Puppeteer 与 Chromium。
- 数据写入改为「临时文件 + rename」原子替换，并加互斥锁；Node 版并发保存存在互相覆盖的风险。
- 模板以原始 JSON 整体保存，后端不解析字段，新增字段不会被丢弃。
- 未知 `/api/*` 路径返回 JSON 404，不再回落成前端 HTML。
- 缺少扩展名的静态资源缺失时返回 404，不再把 `index.html` 当作 JS/CSS 返回。
