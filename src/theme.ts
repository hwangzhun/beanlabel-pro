import {
  Button,
  TextInput,
  Select,
  NumberInput,
  PasswordInput,
  Textarea,
  Modal,
  Card,
  Badge,
  ActionIcon,
  createTheme,
} from '@mantine/core';
import type { MantineThemeOverride } from '@mantine/core';
import {
  coffee,
  leaf,
  fontFamily,
  spacing,
  radius,
  shadows,
} from './theme/tokens';

/**
 * 主题系统（Theme System）
 *
 * 设计原则：
 *   - 双主题共享字体、间距、圆角、阴影、组件默认值；只在「品牌主色」上分叉。
 *   - 所有基础令牌来自 `./theme/tokens`，业务代码禁止在此处之外硬编码色值。
 *   - 间距/圆角/阴影用 Mantine 内置 scale 统一驱动，组件用 `p="md"`/`radius="lg"` 等
 *     语义化 prop，避免手写 px。
 */

// 两套主题共享字体、圆角、间距、阴影与组件默认值，只在主色上分叉。
const shared: MantineThemeOverride = {
  colors: { coffee, leaf },

  fontFamily,
  headings: { fontFamily, fontWeight: '700', sizes: { h2: { lineHeight: '1.2' }, h3: { lineHeight: '1.2' }, h5: { lineHeight: '1.25' } } },

  /** 统一圆角 scale（来自 tokens.radius） */
  radius,
  /** 统一间距 scale（来自 tokens.spacing，4px 基准） */
  spacing,
  /** 统一阴影 scale（来自 tokens.shadows） */
  shadows,

  defaultRadius: 'md',
  focusRing: 'auto',

  components: {
    // —— 按钮：全局默认 size=sm，保持紧凑 ——
    Button: Button.extend({ defaultProps: { size: 'sm' } }),
    // —— 表单控件：统一 size=md ——
    TextInput: TextInput.extend({ defaultProps: { size: 'md' } }),
    Select: Select.extend({ defaultProps: { size: 'md', nothingFoundMessage: '没有匹配的选项' } }),
    NumberInput: NumberInput.extend({ defaultProps: { size: 'md' } }),
    PasswordInput: PasswordInput.extend({ defaultProps: { size: 'md' } }),
    Textarea: Textarea.extend({ defaultProps: { size: 'md' } }),
    // —— 浮层 ——
    Modal: Modal.extend({ defaultProps: { centered: true, overlayProps: { backgroundOpacity: 0.4, blur: 3 }, radius: 'lg' } }),
    // —— 数据展示 ——
    Card: Card.extend({ defaultProps: { withBorder: true, radius: 'lg', padding: 'md' } }),
    Badge: Badge.extend({ defaultProps: { variant: 'light' } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle' } }),
  },
};

/** 打印台（#/print）：暖棕主色，保持原有视觉。 */
export const printTheme = createTheme({ ...shared, primaryColor: 'coffee', primaryShade: 7 });

/** 标签库与编辑模式（#/edit，含登录页）：苔绿主色，便于与打印台一眼区分。 */
export const libraryTheme = createTheme({ ...shared, primaryColor: 'leaf', primaryShade: 7 });

/** 路由 → 主题 key 的映射（与 colors.semanticColors 的 key 对齐） */
export type RouteThemeKey = 'print' | 'library';
