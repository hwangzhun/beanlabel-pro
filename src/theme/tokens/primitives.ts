/**
 * 基础设计令牌（Design Tokens —— Typography / Spacing / Radius / Shadow / Motion）
 *
 * 命名规范（统一三段式 `--bl-<类别>-<层级>`，全部为语义化命名）：
 *   - 字体：`--bl-font-<用途>`
 *   - 字号：`--bl-text-<层级>`（xs ~ 4xl）
 *   - 间距：`--bl-space-<n>`（4px 基准的 4/8 倍率）
 *   - 圆角：`--bl-radius-<层级>`
 *   - 阴影：`--bl-shadow-<层级>`
 *   - 动效：`--bl-motion-<快慢>`
 */

/* ============================================================
 * 字体（Typography）
 * ============================================================ */

/** 无衬线字体栈：优先 MiSans，回退系统无衬线 */
export const fontFamily = "'MiSans VF', system-ui, -apple-system, 'Segoe UI', sans-serif";
/** 等宽字体栈（数字 / 代码 / 规格值） */
export const fontFamilyMono = "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace";

/**
 * 字号层级（rem 基准，1rem = 16px）
 * 命名沿用 Tailwind 惯用的 xs~4xl，团队无需重新学习。
 */
export const fontSizes = {
  xs: '0.75rem', // 12px · 辅助说明、次要标注
  sm: '0.875rem', // 14px · 正文、按钮内文字
  md: '1rem', // 16px · 默认正文
  lg: '1.125rem', // 18px · 次级标题
  xl: '1.25rem', // 20px · 小标题
  '2xl': '1.5rem', // 24px · 区块标题（h5）
  '3xl': '1.875rem', // 30px · 页面标题（h3）
  '4xl': '2.25rem', // 36px · 顶级标题（h2）
} as const;

/** 字重 */
export const fontWeights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/** 行高（正文 / 紧凑 / 标题） */
export const lineHeights = {
  body: 1.5,
  tight: 1.25,
  heading: 1.2,
} as const;

/* ============================================================
 * 间距（Spacing）—— 4px 基准
 * ============================================================ */

export const spacing = {
  0: '0rem', // 0px
  1: '0.25rem', // 4px  · 图标与文字最小间隙
  2: '0.5rem', // 8px  · 相邻元素（xs gap）
  3: '0.75rem', // 12px · 组件内间距
  4: '1rem', // 16px · 默认间距（md gap）
  5: '1.25rem', // 20px · 表单分组内 gap
  6: '1.5rem', // 24px · 区块间距
  8: '2rem', // 32px · 大区块 / 页面 padding
  10: '2.5rem', // 40px
  12: '3rem', // 48px · 库页面 padding
  16: '4rem', // 64px
} as const;

/* ============================================================
 * 圆角（Radius）
 * ============================================================ */

export const radius = {
  none: '0',
  xs: '0.25rem', // 4px  · 紧凑元素
  sm: '0.5rem', // 8px  · 输入框、小徽标
  md: '0.75rem', // 12px · 默认圆角（按钮、卡片内元素）
  lg: '1rem', // 16px · 卡片、Modal
  xl: '1.5rem', // 24px · 大面板、浮层
  full: '9999px', // 药丸 / 圆形
} as const;

/* ============================================================
 * 阴影（Shadow）—— 与圆角/层级语义对应
 * ============================================================ */

export const shadows = {
  none: 'none',
  /** 1 级：卡片默认投影（极淡） */
  sm: '0 1px 2px rgb(0 0 0 / 0.05)',
  /** 2 级：卡片 / 纸面投影 */
  md: '0 3px 12px rgb(47 70 48 / 0.04)',
  /** 3 级：悬浮态投影 */
  lg: '0 6px 22px rgb(47 70 48 / 0.08)',
  /** 4 级：预览纸面 / 浮层 */
  xl: '0 12px 32px rgb(47 70 48 / 0.12), 0 2px 6px rgb(47 70 48 / 0.06)',
} as const;

/* ============================================================
 * 动效（Motion）
 * ============================================================ */

export const motion = {
  fast: '150ms ease',
  normal: '300ms ease',
  slow: '500ms ease',
} as const;

/* ============================================================
 * 导出聚合对象（供主题直接展开）
 * ============================================================ */

export const tokens = {
  fontFamily,
  fontFamilyMono,
  fontSizes,
  fontWeights,
  lineHeights,
  spacing,
  radius,
  shadows,
  motion,
} as const;
