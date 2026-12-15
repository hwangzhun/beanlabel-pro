/**
 * 颜色设计令牌（Design Tokens —— Color）
 *
 * 命名规范（三段式）：`--bl-<语义>-<层级>`
 *   - `bl`      产品前缀（BeanLabel-Pro）
 *   - `<语义>`  表达用途而非具体色值：brand / surface / text / border / accent ...
 *   - `<层级>`  由浅到深的序号（0 最浅）或状态词（hover / pressed / muted）
 *
 * 使用原则：
 *   - 业务代码一律引用语义令牌，禁止直接写 hex（如 #f4f7f3）。
 *   - 具体色值只在本文档的「原始色板」（raw palette）中出现一次，便于统一替换品牌色。
 */

/* ============================================================
 * 原始色板（Raw Palette）—— 唯一允许出现 hex 的地方
 * 两套品牌色板沿 Mantine 10 档 shade 节奏对齐，shade 7 为主操作色。
 * ============================================================ */

/** 品牌 · 咖啡棕（打印台 #/print）：烘焙暖棕，配奶油纸感底色 */
export const coffee = [
  '#fcf9f4', // 0
  '#f6f1e6', // 1
  '#ebe0cd', // 2
  '#dcc6a8', // 3
  '#c8a47e', // 4
  '#b4865b', // 5
  '#966a46', // 6
  '#78523a', // 7  ← 主色
  '#624433', // 8
  '#50392f', // 9  ← 标题/强调
] as const;

/** 品牌 · 苔绿（标签库 #/edit）：生豆与庄园的苔绿 */
export const leaf = [
  '#f6faf5', // 0
  '#ecf3ea', // 1
  '#d9e6d7', // 2
  '#bcd2b8', // 3
  '#99b795', // 4
  '#7a9a76', // 5
  '#5c7d59', // 6
  '#476a46', // 7  ← 主色
  '#3a5639', // 8
  '#2f4630', // 9  ← 标题/强调
] as const;

/** 主品牌色（跨主题一致，默认指向咖啡棕品牌） */
export const brand = coffee;

/* ============================================================
 * 语义令牌（Semantic Tokens）—— 供 CSS 变量 / 主题映射使用
 * 结构：`semanticColors[themeKey][语义名] = 'coffee.7' | '#hex'`
 * ============================================================ */

export type ThemeKey = 'print' | 'library';

export interface SemanticPalette {
  /** 页面最底层背景 */
  page: string;
  /** 卡片 / 面板表面 */
  surface: string;
  /** 抬升的表面（表头、浮层） */
  surfaceRaised: string;
  /** 预览 / 画布中性底 */
  canvas: string;
  /** 分隔线 / 边框 */
  border: string;
  /** 边框（悬浮态） */
  borderStrong: string;
  /** 主文本 */
  text: string;
  /** 次要文本 */
  textMuted: string;
  /** 弱化文本 / 占位 */
  textSubtle: string;
  /** 主操作 / 品牌强调 */
  primary: string;
  /** 品牌标题强调 */
  primaryStrong: string;
  /** 品牌浅底（badge / 选中态底） */
  primarySoft: string;
}

/** 语义色映射表：themeKey → 语义令牌。值引用 Mantine 主题色，形如 'coffee.7'。 */
export const semanticColors: Record<ThemeKey, SemanticPalette> = {
  print: {
    page: '#f6f4f0',
    surface: '#fcfbf9',
    surfaceRaised: '#ffffff',
    canvas: '#eae7e1',
    border: 'gray.3',
    borderStrong: 'gray.4',
    text: 'coffee.9',
    textMuted: 'gray.7',
    textSubtle: 'gray.6',
    primary: 'coffee.7',
    primaryStrong: 'coffee.9',
    primarySoft: 'coffee.1',
  },
  library: {
    page: '#f4f7f3',
    surface: '#fdfefc',
    surfaceRaised: '#ffffff',
    canvas: '#e9eee7',
    border: '#e3e9e0',
    borderStrong: '#bcd2b8',
    text: 'leaf.9',
    textMuted: 'gray.7',
    textSubtle: 'gray.6',
    primary: 'leaf.7',
    primaryStrong: 'leaf.9',
    primarySoft: 'leaf.1',
  },
};
