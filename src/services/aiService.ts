import { API_CONFIG, getApiUrl } from '../config/api';
import { getAuthToken } from '../config/auth';

export interface AIResponse {
  success: boolean;
  flavorCn?: string;
  flavorEn?: string;
  error?: string;
}

export interface AINameResponse {
  success: boolean;
  nameEnPrefix?: string;
  nameEnSuffix?: string;
  error?: string;
}

// AI 调用统一走后端代理，密钥仅存服务端，绝不下发到前端。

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
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(data.error || `HTTP ${response.status}`);
    }
    return data as T;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试');
    }
    throw error;
  }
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
    return { success: false, error: error instanceof Error ? error.message : '未知错误' };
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
    return { success: false, error: error instanceof Error ? error.message : '未知错误' };
  }
}
