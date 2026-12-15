/**
 * 语义化 CSS 变量层（Semantic CSS Variables）
 *
 * 用法：在 app.css 中，用 `var(--bl-surface)` 等变量替代硬编码 hex。
 * 变量由 `syncSemanticVars(themeKey)` 在运行时写入 `:root`，
 * 随路由主题（print / library）切换自动更新。
 *
 * 命名规范：`--bl-<语义>`（对应 colors.ts 中的 SemanticPalette 字段）。
 */

import { semanticColors } from './tokens';
import type { SemanticPalette, ThemeKey } from './tokens';

/**
 * 将语义令牌展开为 CSS 变量字符串（一次写入 :root）。
 * 值里含 Mantine 主题引用（如 'coffee.7'）时转成 `var(--mantine-color-coffee-7)`；
 * 含 '#' 的 hex 则原样输出。
 */
export function toCssVars(palette: SemanticPalette): Record<string, string> {
  const out: Record<string, string> = {};
  (Object.keys(palette) as (keyof SemanticPalette)[]).forEach((key) => {
    const value = palette[key];
    out[`--bl-${key}`] = resolve(value);
  });
  return out;
}

/** 把语义令牌值解析为可用的 CSS 值 */
function resolve(value: string): string {
  if (value.startsWith('#')) return value;
  // 形如 'coffee.7' / 'gray.3'
  const dot = value.indexOf('.');
  if (dot > 0) {
    const color = value.slice(0, dot);
    const shade = value.slice(dot + 1);
    return `var(--mantine-color-${color}-${shade})`;
  }
  return value;
}

/** 把当前主题的语义变量写入 :root（并清理旧值），返回变量表供调试。 */
export function syncSemanticVars(themeKey: ThemeKey): Record<string, string> {
  const vars = toCssVars(semanticColors[themeKey]);
  const root = document.documentElement;
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  return vars;
}

/** 语义令牌字段名（供文档/调试枚举） */
export const SEMANTIC_KEYS: (keyof SemanticPalette)[] = [
  'page',
  'surface',
  'surfaceRaised',
  'canvas',
  'border',
  'borderStrong',
  'text',
  'textMuted',
  'textSubtle',
  'primary',
  'primaryStrong',
  'primarySoft',
];
