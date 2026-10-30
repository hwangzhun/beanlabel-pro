// 设计页面认证：登录后由后端签发会话 token，存 sessionStorage。
import { API_CONFIG, getApiUrl } from './api';
import { cooldownHint, parseRetryAfter } from '../utils/rateLimit';

export const AUTH_CONFIG = {
  // 会话 token 的 sessionStorage key
  tokenKey: 'beanlabel_design_token',
};

// 获取已保存的会话 token
export function getAuthToken(): string | null {
  try {
    return sessionStorage.getItem(AUTH_CONFIG.tokenKey);
  } catch {
    return null;
  }
}

// 保存会话 token
export function setAuthToken(token: string): void {
  try {
    sessionStorage.setItem(AUTH_CONFIG.tokenKey, token);
  } catch {
    // 存储不可用则本次会话内仍可继续，刷新后需重新登录
  }
}

// 清除会话 token
export function clearAuthToken(): void {
  try {
    sessionStorage.removeItem(AUTH_CONFIG.tokenKey);
  } catch {
    // ignore
  }
}

// login 用密码换取后端会话 token，密码仅在服务端校验。
export async function login(password: string): Promise<string> {
  const response = await fetch(getApiUrl(API_CONFIG.endpoints.login), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (response.status === 401) {
    throw new Error('密码错误，请重试');
  }
  if (response.status === 429) {
    // 连续输错触发服务端锁定，提示剩余等待时长而不是「密码错误」。
    const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
    throw new Error(`登录尝试过于频繁，${cooldownHint(retryAfter ?? 0)}`);
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || '登录失败，请确认后端服务已启动');
  }
  const data = (await response.json()) as { token?: string };
  if (!data?.token) {
    throw new Error('登录响应异常');
  }
  return data.token;
}
