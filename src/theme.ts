import { createTheme, Button, TextInput, Select, NumberInput, PasswordInput, Textarea, Modal } from '@mantine/core';
import type { MantineThemeOverride } from '@mantine/core';

const fontFamily = "'MiSans VF', system-ui, sans-serif";

// 打印台：烘焙后的暖棕，配奶油纸感底色。
const coffee = ['#fcf9f4', '#f6f1e6', '#ebe0cd', '#dcc6a8', '#c8a47e', '#b4865b', '#966a46', '#78523a', '#624433', '#50392f'] as const;

// 标签库：生豆与庄园的苔绿，明暗节奏与 coffee 对齐（shade 7 为主色）。
const leaf = ['#f6faf5', '#ecf3ea', '#d9e6d7', '#bcd2b8', '#99b795', '#7a9a76', '#5c7d59', '#476a46', '#3a5639', '#2f4630'] as const;

// 两套主题共享字体、圆角与组件默认值，只在主色上分叉。
const shared: MantineThemeOverride = {
  colors: { coffee, leaf },
  fontFamily,
  headings: { fontFamily, fontWeight: '700' },
  defaultRadius: 'md',
  focusRing: 'auto',
  components: {
    Button: Button.extend({ defaultProps: { size: 'sm' } }),
    TextInput: TextInput.extend({ defaultProps: { size: 'md' } }),
    Select: Select.extend({ defaultProps: { size: 'md', nothingFoundMessage: '没有匹配的选项' } }),
    NumberInput: NumberInput.extend({ defaultProps: { size: 'md' } }),
    PasswordInput: PasswordInput.extend({ defaultProps: { size: 'md' } }),
    Textarea: Textarea.extend({ defaultProps: { size: 'md' } }),
    Modal: Modal.extend({ defaultProps: { centered: true, overlayProps: { backgroundOpacity: 0.4, blur: 3 }, radius: 'lg' } }),
  },
};

/** 打印台（#/print）：暖棕主色，保持原有视觉。 */
export const printTheme = createTheme({ ...shared, primaryColor: 'coffee', primaryShade: 7 });

/** 标签库与编辑模式（#/edit，含登录页）：苔绿主色，便于与打印台一眼区分。 */
export const libraryTheme = createTheme({ ...shared, primaryColor: 'leaf', primaryShade: 7 });
