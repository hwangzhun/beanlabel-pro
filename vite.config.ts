import path from 'path';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// 从 package.json 读取版本号，构建期注入到前端，保证与 package.json 保持同步
const { version } = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));

// 开发端口刻意选在 15000 以上，避开 Windows 的「动态端口池」与「排除端口段」。
// 开启 Hyper-V / WSL2 / Docker Desktop / VMware 后，Windows 会把动态端口范围下移到 1024 起，
// 并成段预留（例如预留 1915~2014 后，原来的 2000/2001 调 bind 直接报 EACCES / 10013；
// 而 1024~15000 内的端口随时可能被出站连接临时占走）。可用以下命令核对：
//   netsh int ipv4 show excludedportrange protocol=tcp
//   netsh int ipv4 show dynamicport tcp
const DEFAULT_DEV_PORT = 18080;
const DEFAULT_BACKEND_PORT = 18081;

// 给代理一条 keep-alive 的上游连接池。
// 不显式给 agent 时，Vite 内联的 http-proxy 会给上游请求强制加 `Connection: close`，
// 后端回完响应就立刻断开，与代理读取响应存在竞态：实测约 20% 的 /api 请求以
// `read ECONNRESET` 失败，而后端日志始终是 200（请求其实成功、响应在传输末段被 RST）。
// 启用 keep-alive 后上游连接被复用，不再走「响应即断开」这条路径。
// timeout 必须小于后端 IdleTimeout（120s），否则会复用到后端早已关闭的空闲连接。
const proxyAgent = new http.Agent({ keepAlive: true, timeout: 30_000, maxSockets: 64 });

export default defineConfig(({ mode }) => {
  // process.env 只含真实 shell 环境变量；.env 文件里的值必须经 loadEnv 读取。
  // 合并优先级与后端 config.go 一致：系统环境变量 > .env 文件 > 代码默认值。
  const env = { ...loadEnv(mode, __dirname, ''), ...process.env };

  const devPort = Number(env.VITE_PORT || DEFAULT_DEV_PORT);
  const backendPort = env.PORT || DEFAULT_BACKEND_PORT;

  const proxy = {
    '/api': {
      target: `http://127.0.0.1:${backendPort}`,
      changeOrigin: true,
      agent: proxyAgent,
    },
  };

  return {
    // strictPort 必须开启：端口被占用时若让 Vite 自动顺延，会抢占后端端口，
    // 使 /api 代理指向 Vite 自己，形成请求死循环，表现为前端「请求超时」。
    // 后端端口由 PORT 决定，因此两者始终联动，不会互撞。
    server: { port: devPort, strictPort: true, host: '0.0.0.0', proxy },
    preview: { host: '0.0.0.0', port: devPort, strictPort: true, proxy },
    plugins: [react()],
    define: { __APP_VERSION__: JSON.stringify(version) },
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  };
});
