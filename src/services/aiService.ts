import { API_CONFIG, getApiUrl } from '../config/api';
import { getAuthToken } from '../config/auth';
import { cooldownHint, parseRetryAfter } from '../utils/rateLimit';

export type AIErrorCode = 'unauthorized' | 'rate_limited' | 'busy' | 'timeout' | 'http';

/** AI 调用的结构化错误：携带限流重试时长，供 UI 做冷却倒计时。 */
export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status?: number;
  /** 建议冷却秒数，仅限流类错误才有。 */
  readonly retryAfter?: number;

  constructor(message: string, code: AIErrorCode, options: { status?: number; retryAfter?: number } = {}) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.status = options.status;
    this.retryAfter = options.retryAfter;
  }
}

export interface AIResponse {
  success: boolean;
  flavorCn?: string;
  flavorEn?: string;
  error?: string;
  /** 失败原因分类，便于 UI 区分限流与普通错误。 */
  code?: AIErrorCode;
  /** 限流时的建议冷却秒数。 */
  retryAfter?: number;
}

export interface AINameResponse {
  success: boolean;
  nameEnPrefix?: string;
  nameEnSuffix?: string;
  error?: string;
  code?: AIErrorCode;
  retryAfter?: number;
}

// AI 调用统一走后端代理，密钥仅存服务端，绝不下发到前端。

/** 读取 429 响应里的冷却时长：优先响应头，其次响应体。 */
function readRetryAfter(response: Response, body: { retryAfter?: number }): number | undefined {
  const fromHeader = parseRetryAfter(response.headers.get('Retry-After'));
  if (fromHeader !== undefined) return fromHeader;
  if (typeof body.retryAfter === 'number' && body.retryAfter > 0) return body.retryAfter;
  return undefined;
}

/** 把 429 的 code 翻译成用户看得懂的提示。 */
function rateLimitMessage(code: string | undefined, retryAfter?: number): string {
  let head = 'AI 调用过于频繁';
  if (code === 'ai_busy') head = 'AI 服务繁忙';
  else if (code === 'ai_daily_budget_exhausted') head = '今日 AI 额度已用完';
  return retryAfter ? `${head}，${cooldownHint(retryAfter)}` : `${head}，请稍后再试`;
}

async function postAI<T>(endpoint: string, body: unknown): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  const token = getAuthToken();
  try {
    const response = await fetch(getApiUrl(endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      retryAfter?: number;
    };
    if (!response.ok) {
      if (response.status === 401) {
        throw new AIError('登录已过期，请重新登录', 'unauthorized', { status: 401 });
      }
      if (response.status === 429) {
        const retryAfter = readRetryAfter(response, data);
        const busy = data.code === 'ai_busy';
        throw new AIError(rateLimitMessage(data.code, retryAfter), busy ? 'busy' : 'rate_limited', {
          status: 429,
          retryAfter,
        });
      }
      throw new AIError(data.error || `HTTP ${response.status}`, 'http', { status: response.status });
    }
    return data as T;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof AIError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AIError('请求超时，请稍后重试', 'timeout');
    }
    throw error;
  }
}

/** 把任意异常收敛成前端统一的失败结果，保留限流信息。 */
function toFailure(error: unknown, fallback: string): { success: false; error: string; code?: AIErrorCode; retryAfter?: number } {
  if (error instanceof AIError) {
    return { success: false, error: error.message, code: error.code, retryAfter: error.retryAfter };
  }
  return { success: false, error: error instanceof Error ? error.message : fallback };
}

/**
 * 使用后端代理处理风味描述（输入中文，返回整理好的中文和英文描述）
 */
export async function processFlavorWithAI(inputText: string): Promise<AIResponse> {
  try {
    if (!inputText || inputText.trim().length === 0) {
      return { success: false, error: '请输入要处理的风味描述文本' };
    }
    const data = await postAI<{ flavorCn: string; flavorEn: string }>(
      API_CONFIG.endpoints.aiFlavor,
      { text: inputText },
    );
    return { success: true, flavorCn: data.flavorCn, flavorEn: data.flavorEn };
  } catch (error) {
    return toFailure(error, '未知错误');
  }
}

/**
 * 使用后端代理翻译英文名（输入中文前缀/后缀，返回英文前缀/后缀）
 */
export async function processNameWithAI(
  nameCnPrefix: string,
  nameCnSuffix: string,
): Promise<AINameResponse> {
  try {
    if ((!nameCnPrefix || nameCnPrefix.trim().length === 0) && (!nameCnSuffix || nameCnSuffix.trim().length === 0)) {
      return { success: false, error: '请先输入中文名称，再尝试AI翻译英文名' };
    }
    const data = await postAI<{ nameEnPrefix: string; nameEnSuffix: string }>(
      API_CONFIG.endpoints.aiName,
      { nameCnPrefix, nameCnSuffix },
    );
    return { success: true, nameEnPrefix: data.nameEnPrefix, nameEnSuffix: data.nameEnSuffix };
  } catch (error) {
    return toFailure(error, '未知错误');
  }
}
