import type { LabelConfig, LabelColors, LabelStyles, NameDisplay, CountryText } from './types';
import { getCountryByCode } from '../config/countries';

// 两家店共用的底座：画布尺寸、配色、字号/间距、字符限制、打印与 AI 配置。
// 只有「每家店会不一样的」东西（元素坐标、国家位、冲煮图）才写在各自的 store 文件里。

/** 画布：1240×877 ≈ 105×74 mm @ 300 DPI（2 列 × 4 行正好铺满 A4） */
export const LABEL_CANVAS = { width: 1240, height: 877 } as const;

export const LABEL_COLORS: LabelColors = {
  // 中文名
  nameCnPrefix: '#000000', // coffee-900
  nameCnDivider: '#000000', // coffee-600
  nameCnSuffix: '#000000', // coffee-900
  // 英文名
  nameEnPrefix: '#000000', // coffee-700
  nameEnDivider: '#000000', // coffee-400
  nameEnSuffix: '#000000', // coffee-800
  // 参数文字
  paramText: '#000000', // coffee-800
  paramIcon: '#000000', // coffee-600
  // 中文风味描述
  flavorCn: '#000000', // coffee-900
  // 英文风味描述
  flavorEn: '#000000', // coffee-600
  // 冲煮方法
  methodIcon: '#000000', // coffee-800
  methodText: '#000000', // coffee-800
  // 重量
  weight: '#000000', // coffee-900
  // 烘焙日期
  roastDate: '#7e463a', // coffee-600
  // 最佳赏味期限
  bestBefore: '#000000',
};

/**
 * 共用的字号 / 间距 / 边框配色。
 * 不含 `country` 与 `method`：那两块每家店各自定义（见 storeA.tsx / storeB.tsx）。
 */
export const BASE_STYLES: Omit<LabelStyles, 'country' | 'method'> = {
  nameCnFontSize: 69,
  nameEnFontSize: 29,
  // 默认都排一行（前缀 · 后缀）；要分两行由各店在 styles.nameLayout 里改
  nameLayout: { cn: 'inline', en: 'inline' },
  // 默认用「·」连接前缀和后缀；置空则不显示分隔符
  nameDivider: { cn: '·', en: '·' },
  paramFontSize: 28,
  paramGap: 48, // 参数之间的间距（像素），对应 gap-12 (3rem = 48px)
  flavorCnFontSize: 42,
  flavorEnFontSize: 26,
  sliderWidth: 300,
  // 分割线样式
  dividerWidth: 600,
  dividerHeight: 2,
  dividerColor: '#cccccc',
  // 中文风味文本框（宽度在组件里按 width/2 - x 动态计算）
  // 高度完全由文字内容决定，英文风味由 flex 的 rowGap 紧跟其下，不再用这两个高度留白
  flavorCnBoxHeight: 100, // 已废弃（保留字段兼容）
  flavorCnBoxShowBorder: false,
  flavorCnFontWeight: 500, // normal(400) / medium(500) / semibold(600) / bold(700)
  flavorCnLetterSpacing: 0,
  flavorCnLineHeight: 1.07,
  // 英文风味文本框
  flavorEnBoxHeight: 100, // 已废弃（保留字段兼容）
  flavorGap: 10, // 英文风味文字顶部与中文风味文字底部之间的固定间距（像素）
  flavorEnBoxShowBorder: false,
  flavorEnFontWeight: 200,
  flavorEnLetterSpacing: 0,
  flavorEnLineHeight: 1.07,
  // 底部小字
  bestBeforeFontSize: 20,
  bestBeforeFontWeight: 400,
  roastDateFontSize: 20,
  roastDateFontWeight: 400,
  weightFontSize: 29,
  weightFontWeight: 500,
  colors: LABEL_COLORS,
};

export const LABEL_MAX_LENGTH: LabelConfig['maxLength'] = {
  nameCnPrefix: 6, // 中文前缀最大字符数
  nameCnSuffix: 6, // 中文后缀最大字符数
  nameEnPrefix: 20, // 英文前缀最大字符数
  nameEnSuffix: 20, // 英文后缀最大字符数
  flavorCn: 25, // 中文风味描述最大字符数
  flavorEn: 100, // 英文风味描述最大字符数
};

export const LABEL_PRINT_CONFIG: LabelConfig['print'] = {
  maxQuantityPerAdd: 15, // 单次添加到队列的最大张数
};

export const LABEL_AI_CONFIG: LabelConfig['ai'] = {
  // AI处理风味描述的提示词：用户输入中文，返回整理好的中英文描述
  flavorPrompt: '你是一个专业的咖啡风味描述翻译专家。用户会输入中文风味描述，你需要：1. 整理和规范化中文描述，每个词语之间用中文顿号(、)分隔；2. 将中文描述翻译成英文描述，保持原意不变，单词或词组的首字母要大写，每个词语之间用英文逗号(,+1个空格)分隔。你需要给我整理好的，格式为：中文描述：..... 和 英文描述：..... 两个部分，不要有其他内容。',
  // AI翻译英文名的提示词（与后端 backend/internal/httpapi/ai.go 的 namePrompt 保持一致）
  // 用户可能只填前缀或只填后缀，此时必须照常翻译已填写的一项，未填写的一项留空
  namePrompt: '你是咖啡豆标签英文名生成器。用户会提供中文前缀和「或」中文后缀，可能只提供其中一项。请只输出两行，不要其他内容：\n英文前缀：<英文前缀>\n英文后缀：<英文后缀>\n规则：1. 用户填写了的中文内容必须翻译为英文并保留，不得丢弃；2. 用户填写为「（未填写）」或没有提供的那一项，对应英文行只需保留标签，冒号后留空，不要写“无”“空”“N/A”之类的占位文字；3. 无论缺哪一项，两行都必须输出。确保只有这两行，无额外文字或标点。',
};

/** 生成名称的展示数据：空时显示占位，输入后只展示实际内容，并按规则显示分隔符 */
export function buildNameDisplay(
  prefix: string,
  suffix: string,
  placeholderPrefix: string,
  placeholderSuffix: string,
  /** 分隔符，默认「·」；店铺 B 传空字符串即不显示分隔符 */
  divider: string = '·'
): NameDisplay {
  const safePrefix = prefix || '';
  const safeSuffix = suffix || '';
  const hasPrefix = safePrefix.trim().length > 0;
  const hasSuffix = safeSuffix.trim().length > 0;
  const hasAny = hasPrefix || hasSuffix;

  return {
    prefixText: hasPrefix ? safePrefix : (hasAny ? '' : placeholderPrefix),
    suffixText: hasSuffix ? safeSuffix : (hasAny ? '' : placeholderSuffix),
    divider: ((hasPrefix && hasSuffix) || !hasAny) ? divider : '',
  };
}

/** 国家位的文字内容（中文名 + 英文名） */
export function getCountryText(countryCode: string): CountryText {
  if (!countryCode) return { cn: '产地', en: '' };
  const country = getCountryByCode(countryCode);
  return { cn: country?.nameCn || countryCode, en: country?.nameEn || '' };
}
