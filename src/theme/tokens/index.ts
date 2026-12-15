/**
 * 令牌统一出口（Design Tokens Barrel）
 *
 * 团队使用约定：
 *   1. 业务代码引用令牌时统一从这里导入，禁止深挖到 tokens/ 子文件。
 *   2. 颜色语义令牌（semanticColors）通过主题映射到 Mantine，业务代码优先用
 *      Mantine 的 `var(--mantine-color-...)` 或组件 prop（c="leaf.9"）。
 *   3. 间距 / 圆角 / 阴影用 Mantine 内置的 theme.spacing / radius / shadow，
 *      其值已由 primitives 统一驱动。
 */

export { coffee, leaf, brand, semanticColors } from './colors';
export type { ThemeKey, SemanticPalette } from './colors';

export {
  fontFamily,
  fontFamilyMono,
  fontSizes,
  fontWeights,
  lineHeights,
  spacing,
  radius,
  shadows,
  motion,
  tokens,
} from './primitives';
