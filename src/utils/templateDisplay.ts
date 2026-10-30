import type { CoffeeBean } from '../types';
import { getCountryByCode } from '../config/countries';
import { getLabelVariantName } from '../labels';
export function templateName(bean: CoffeeBean) {
  return [bean.nameCnPrefix, bean.nameCnSuffix].filter(Boolean).join('·')
    || [bean.nameEnPrefix, bean.nameEnSuffix].filter(Boolean).join('·') || bean.name || '未命名标签';
}
export function templateOrigin(bean: CoffeeBean) {
  return getCountryByCode(bean.country)?.nameCn || bean.origin || bean.country || '未填写产地';
}
/** 排版版本显示名，同时也是标签分组名（记忆点咖啡 / 三方店铺） */
export function templateVariantLabel(bean: CoffeeBean) {
  return getLabelVariantName(bean.labelVariant);
}
// 检索（中文 / 拼音首字母 / 全拼）统一放在 utils/templateSearch，避免此处再维护第二套匹配规则。
