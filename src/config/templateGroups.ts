import type { LabelVariant } from '../types';
import { getLabelVariantName, LABEL_VARIANT_ORDER } from '../labels';

// 分组与「标签版本」一一对应：同一家店既决定标签排版，也决定标签库 / 打印台的归档分组。
// 分组名直接取排版版本的名字，避免两处文案各写一份后走样。
export type TemplateGroup = LabelVariant;

/** 分组筛选值：'all' 表示不筛，其余为具体分组 */
export type TemplateGroupFilter = 'all' | TemplateGroup;

export interface TemplateGroupOption {
  id: TemplateGroup;
  name: string;
}

export const TEMPLATE_GROUPS: TemplateGroupOption[] = LABEL_VARIANT_ORDER.map(variant => ({
  id: variant,
  name: getLabelVariantName(variant),
}));

/** 老数据没有 labelVariant 时按第一组（记忆点咖啡 / storeA）归档，与排版回落保持一致 */
export const DEFAULT_TEMPLATE_GROUP: TemplateGroup = 'storeA';

export function normalizeGroup(variant?: string | null): TemplateGroup {
  return TEMPLATE_GROUPS.some(group => group.id === variant)
    ? (variant as TemplateGroup)
    : DEFAULT_TEMPLATE_GROUP;
}

export function getGroupName(variant?: string | null): string {
  const id = normalizeGroup(variant);
  return TEMPLATE_GROUPS.find(group => group.id === id)?.name || '';
}
