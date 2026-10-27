// API 配置
export const API_CONFIG = {
  // 默认使用同源 /api：开发/预览由 Vite 代理，生产由 Go 后端提供。
  // 仅前后端分开部署时需要指定地址，避免局域网客户端请求自己的 localhost。
  baseURL: (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, ''),
  endpoints: {
    templates: '/api/templates',
    health: '/api/health',
    login: '/api/auth/login',
    aiFlavor: '/api/ai/flavor',
    aiName: '/api/ai/name',
  },
  // 请求超时时间（毫秒）
  timeout: 10000,
};

// 构建完整的 API URL
export function getApiUrl(endpoint: string): string {
  return `${API_CONFIG.baseURL}${endpoint}`;
}

