// 限流相关的前端工具：解析 Retry-After、生成冷却文案。
// 纯函数，便于用 node --test 直接单测。

/**
 * 解析 Retry-After 响应头。支持秒数与 HTTP 日期两种格式。
 * @returns 剩余秒数（始终 >= 1）；无法解析时返回 undefined。
 */
export function parseRetryAfter(raw: string | null | undefined, now: number = Date.now()): number | undefined {
  if (!raw) return undefined;
  const text = raw.trim();
  if (text === '') return undefined;
  if (/^\d+$/.test(text)) {
    const secs = Number(text);
    return secs > 0 ? secs : 1;
  }
  const at = Date.parse(text);
  if (Number.isNaN(at)) return undefined;
  return Math.max(1, Math.ceil((at - now) / 1000));
}

/** 把冷却秒数转成中文提示：「请 12 秒后再试」/「请约 5 分钟后再试」。 */
export function cooldownHint(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '请稍后再试';
  if (seconds >= 3600) return `请约 ${Math.ceil(seconds / 3600)} 小时后再试`;
  if (seconds >= 60) return `请约 ${Math.ceil(seconds / 60)} 分钟后再试`;
  return `请 ${Math.ceil(seconds)} 秒后再试`;
}
