import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxy = {
  '/api': {
    target: `http://127.0.0.1:${process.env.PORT || 2001}`,
    changeOrigin: true,
  },
};

export default defineConfig({
  // strictPort 必须开启：2000 被占用时若让 Vite 自动顺延，会抢占 2001（后端端口），
  // 使 /api 代理指向 Vite 自己，形成请求死循环，表现为前端「请求超时」。
  server: { port: 2000, strictPort: true, host: '0.0.0.0', proxy },
  preview: { host: '0.0.0.0', proxy },
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
});
