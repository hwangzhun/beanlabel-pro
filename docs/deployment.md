# 部署说明

## 从源码部署

1. 安装 Node.js 22.18+（仅构建前端）并执行 `npm ci`。
2. 复制 `.env.example` 为 `.env.production.local`，保持 `VITE_API_URL` 为空（同源 `/api`）。
3. 执行 `npm run build` 生成前端 `dist/`。
4. 执行 `npm run backend:build` 构建 Go 后端到 `backend/bin/`；服务器为 Linux 时交叉编译：
   `node scripts/build-backend.mjs --target linux-amd64`。
5. 启动：`./backend/bin/beanlabel-server -root .`（必须在项目根目录，或显式 `-root`）。

后端默认监听 `2001`，同时提供 `dist/` 前端和 `/api/` 接口。可通过 `PORT` 环境变量修改端口。

`.env.local` 在生产构建时也会加载，避免在其中配置与生产冲突的变量。前端环境变量在构建时生效，修改后需重新构建。

## 生成独立部署包

```bash
npm run build:deploy
```

默认交叉编译 `linux-amd64`，可用 `--target` 覆盖：

```bash
node scripts/build-deploy.mjs --target linux-arm64
```

产物结构对齐服务器的 `/opt/beanlabel`：

```text
deploy/
  bin/beanlabel-server   Go 后端
  dist/                  前端构建产物
  public/                静态图片
  data/                  空目录，服务器首次保存时生成
  logs/                  空目录
  docs/  .env.example  README.md
```

上传整个目录到服务器后在该目录执行：

```bash
./bin/beanlabel-server -root .
```

部署包不包含 Node 依赖，运行时不依赖 Node.js；需要重新构建前端时请回到完整源码目录。

标签保存在 `data/templates.json`，日志在 `logs/`，目录由程序自动创建。更新部署时保留服务器已有的 `data/`，不要用空目录覆盖。

## 旧 PDF 接口

浏览器 PDF 下载不依赖服务器 Chromium。旧 `/api/export-pdf` 接口已下线，Go 版固定返回 `410`。前端不再需要后端 Chromium，服务器也不需要安装 Chromium 或中文字体。

## 服务器托管

`backend/` 是唯一后端实现，单二进制、无第三方依赖。服务器不需要安装 Node.js（构建前端仍需）。

用 PM2 托管：

```bash
pm2 start ./backend/bin/beanlabel-server --name beanlabel -- -root .
pm2 save
```

用 systemd 托管：

```ini
[Unit]
Description=BeanLabel Pro
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/beanlabel-pro
ExecStart=/opt/beanlabel-pro/backend/bin/beanlabel-server -root /opt/beanlabel-pro
Environment=PORT=2001
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

环境变量：`PORT`（默认 2001）、`LOG_LEVEL`（默认 info）、`APP_ROOT`。日志仍写入 `logs/combined.log` 与 `logs/error.log`，按 5MB/10MB 轮转。

与旧 Node 版的行为差异见 [backend/README.md](../backend/README.md)。旧版 `server.js` 已移除，无 Node 回滚路径。

## test-server 实际部署（2026-10-27）

临时测试环境，暂不绑域名，直接用 IP 访问。

| 项 | 值 |
| --- | --- |
| 实例 | 腾讯云轻量 `test-server`（lhins-i7xmi4xs，北京，Ubuntu 22.04，2C2G） |
| 公网 IP | `81.70.206.145` |
| 登录账号 | `ubuntu`（sudo 免密可用；root 直登被禁） |
| 访问地址 | `http://81.70.206.145/`（80 端口） |
| 程序目录 | `/opt/beanlabel`（`bin/` `dist/` `public/` `data/` `logs/`） |
| 运行用户 | 系统用户 `beanlabel`，`AmbientCapabilities=CAP_NET_BIND_SERVICE` 绑定 80 |
| 服务 | `systemctl {status,restart} beanlabel`，已 enable 开机自启 |
| 数据 | `/opt/beanlabel/data/templates.json` |
| 日志 | `/opt/beanlabel/logs/{combined,error}.log`，`journalctl -u beanlabel` |

更新流程（本机）：

```bash
npm run build                                    # 重建 dist/，注意 VITE_API_URL 必须为空（同源 /api）
node scripts/build-backend.mjs --target linux-amd64
# 打包 bin/ dist/ public/ data/templates.json -> /tmp/bldeploy.tar.gz 后上传
```

服务器侧：

```bash
sudo tar xzf /tmp/bldeploy.tar.gz -C /opt/beanlabel   # 覆盖前先备份 data/templates.json
sudo chown -R beanlabel:beanlabel /opt/beanlabel
sudo systemctl restart beanlabel
curl -fsS http://127.0.0.1/api/health
```

防火墙：轻量防火墙默认只放通 22 和 ICMP，80 端口需在控制台/API 单独添加 TCP 规则。机器上另有 1Panel 占用 8090，与本服务无关；若以后要接域名，建议由 1Panel 的 OpenResty 反代到 80 或改用 2001，避免端口冲突。

## 限流与反向代理

后端已内置三档限流（AI 单 IP + AI 每日预算 + 登录防爆破，另有全站兜底），参数见 `backend/README.md` 的「限流与防滥用」，默认值即可直接上线。

按 IP 限流依赖真实客户端地址。80 端口前面若有 1Panel 的 OpenResty 反代（响应头出现 `Server: openresty` 即是此形态），必须在站点配置里透传客户端地址，否则所有请求都会被算成 `127.0.0.1`，退化成全局限流：

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Real-IP $remote_addr;
```

`TRUSTED_PROXIES` 默认 `127.0.0.1/32,::1/128`，同机反代无需修改；只有来自这些地址的请求才采信转发头，客户端自带的伪造头会被忽略。若前面还要加 CDN，把 CDN 回源网段一并加入该变量。

自检方式：

```bash
# 连续调用应逐步逼近配额，超出后返回 429 + Retry-After
TOKEN=$(curl -s -X POST http://127.0.0.1/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"password\":\"$ADMIN_PASSWORD\"}" | sed 's/.*"token":"\([^"]*\)".*/\1/')
for i in $(seq 1 12); do
  curl -s -o /dev/null -D - -X POST http://127.0.0.1/api/ai/flavor \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"text":"柑橘"}' | grep -E 'HTTP/|Retry-After|X-RateLimit'
done
# 确认日志里的 ip 是真实客户端地址而不是 127.0.0.1
grep '请求被限流' /opt/beanlabel/logs/combined.log | tail
```

## 调整限流阈值

阈值写在服务根目录的 `.env` 里，由后端启动时读取（先 `.env` 后 `.env.local`，同名键以 `.env` 为准）。该文件被 `.gitignore` 忽略，也不随部署包下发，覆盖 `bin/`、`dist/`、`public/` 不会动它。

```bash
# 首次创建（线上此前没有这个文件）
sudo -u beanlabel tee /opt/beanlabel/.env >/dev/null <<'EOF'
AI_RATE_LIMIT_PER_MIN=10
AI_DAILY_BUDGET=300
GLOBAL_RATE_LIMIT_PER_MIN=240
EOF
sudo -u beanlabel chmod 600 /opt/beanlabel/.env
```

以后调整：改完数字必须重启进程才生效（会话存在内存里，重启后所有人需重新登录，挑低峰期做）。

```bash
sudo -u beanlabel vi /opt/beanlabel/.env     # 只改数字
sudo systemctl restart beanlabel
journalctl -u beanlabel -n 30 | grep 限流配置   # 核对生效值
```

注意：

- `.env` 里**不要**写 `ADMIN_PASSWORD` / `AI_API_KEY`。线上这两个在 systemd 单元里，一旦 `.env` 也写了就会以 `.env` 为准，容易写错把登录或 AI 弄挂。
- 值为 `0` 表示关闭该档限流，启动日志会告警具体哪几档被关；负数按 `0` 处理，非整数会回退默认值并记一条「配置告警」。
- `.env` 属主必须是运行用户 `beanlabel`。读不到时不会报错，只会静默退回代码默认值，表现为「改了没反应」——用 `ls -l /opt/beanlabel/.env` 确认。
- 每日预算按自然日重置，`AI_BUDGET_TZ` 留空则用服务器本地时区（线上是 UTC，需要按北京时间零点重置就填 `Asia/Shanghai`）。进程重启会让当日已用次数清零。


## GitHub 提交范围

源码、`public/`、测试、文档、配置示例及 `package-lock.json` 应提交。真实环境配置、用户数据、日志、依赖和构建产物已由 `.gitignore` 排除。

请使用 Git 提交和推送；不要将整个本地目录直接拖入网页上传，否则可能绕过 `.gitignore`。
