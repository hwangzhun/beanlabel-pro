import type { LabelVariant } from '../types';
import type { LabelConfig, LabelSlots } from './types';
import { LABEL_CONFIG_STORE_A, SLOTS_STORE_A } from './storeA';
import { LABEL_CONFIG_STORE_B, SLOTS_STORE_B } from './storeB';

// 标签排版的统一出口。
// 每家店的「配置 + 排版组件」都在各自的 store 文件里：
//   storeA.tsx —— 店铺 A（原版）
//   storeB.tsx —— 店铺 B（另一家店）
// 这里只负责按版本取用，不掺任何排版细节。

export interface LabelVariantEntry {
  name: string;
  config: LabelConfig;
  slots: LabelSlots;
}

export const LABEL_VARIANT_ORDER: LabelVariant[] = ['storeA', 'storeB'];

export const LABEL_VARIANTS: Record<LabelVariant, LabelVariantEntry> = {
  storeA: { name: '记忆点咖啡', config: LABEL_CONFIG_STORE_A, slots: SLOTS_STORE_A },
  storeB: { name: '三方店铺', config: LABEL_CONFIG_STORE_B, slots: SLOTS_STORE_B },
};

/** 取版本条目；缺省（含老数据没有该字段）一律回落到店铺 A */
export function getLabelVariant(variant?: LabelVariant | null): LabelVariantEntry {
  return LABEL_VARIANTS[variant as LabelVariant] || LABEL_VARIANTS.storeA;
}

/** 取某个版本的排版配置 */
export function getLabelConfig(variant?: LabelVariant | null): LabelConfig {
  return getLabelVariant(variant).config;
}

/** 取某个版本的排版组件（国家位 / 中文名） */
export function getLabelSlots(variant?: LabelVariant | null): LabelSlots {
  return getLabelVariant(variant).slots;
}

/** 版本显示名，用于表单下拉和列表标识 */
export function getLabelVariantName(variant?: LabelVariant | null): string {
  return getLabelVariant(variant).name;
}

export type * from './types';
export { LABEL_CANVAS, LABEL_MAX_LENGTH, LABEL_PRINT_CONFIG, buildNameDisplay, getCountryText } from './shared';
export { LABEL_CONFIG_STORE_A, SLOTS_STORE_A } from './storeA';
export { LABEL_CONFIG_STORE_B, SLOTS_STORE_B } from './storeB';
