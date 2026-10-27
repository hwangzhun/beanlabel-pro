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
  server: { port: 2000, host: '0.0.0.0', proxy },
  preview: { host: '0.0.0.0', proxy },
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
});
