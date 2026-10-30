import type { FC } from 'react';
import type { CoffeeBean } from '../types';

// 标签排版类型定义
// 每家店一套完整配置（config）+ 自己的排版组件（slots），互不继承。

export interface ElementPosition {
  x: number;
  y: number;
}

export interface LabelElements {
  /** 国家位：image 模式放「国名+国旗」组合图，text 模式放文字国名 */
  country: ElementPosition;
  /** 中文名：注意用的是 bottom（离底部距离），不是 top */
  nameCn: ElementPosition;
  nameEn: ElementPosition;
  params: ElementPosition;
  divider: ElementPosition;
  flavorCn: ElementPosition;
  flavorEn: ElementPosition;
  slider: ElementPosition;
  method: ElementPosition;
  bestBefore: ElementPosition;
  roastDate: ElementPosition;
  weight: ElementPosition;
}

/** 国家位的文字排版参数（由各店 Country slot 自己取用：用组合图的店可以忽略） */
export interface CountryStyle {
  /** 中文名（主行）字号 */
  fontCn: number;
  /** 英文名（副行）字号，设为 0 则不显示英文行 */
  fontEn: number;
  /** 中英文两行之间的间距 */
  lineGap: number;
  color: string;
  enColor: string;
  /** 英文行字距 */
  letterSpacingEn: number;
}

/** 冲煮建议图（public/brewing_suggestions/*.png）的呈现方式 */
export interface MethodStyle {
  /**
   * 用哪一版图：文件名后缀。'' = `pour-over.png` / `espresso.png`（497×609，顶部带店铺印章）；
   * '_other' = `pour-over_other.png` / `espresso_other.png`（497×200，只有冲煮信息，无印章）。
   */
  imageSuffix: string;
  /**
   * 从图片顶部裁掉多少像素（配合带印章的原图使用）。
   * 0 = 不裁；436 = 只保留下方冲煮信息（印章占 0–282 行，中间留白，冲煮信息从 436 行开始）。
   * 用 `imageSuffix: '_other'` 的店不需要这个。
   */
  cropTop: number;
}

/** 名字的拼接方式：inline 前缀·后缀排一行；stacked 前缀/后缀分两行（不显示分隔符） */
export type NameLayout = 'inline' | 'stacked';

export interface LabelColors {
  nameCnPrefix: string;
  nameCnDivider: string;
  nameCnSuffix: string;
  nameEnPrefix: string;
  nameEnDivider: string;
  nameEnSuffix: string;
  paramText: string;
  paramIcon: string;
  flavorCn: string;
  flavorEn: string;
  methodIcon: string;
  methodText: string;
  weight: string;
  roastDate: string;
  bestBefore: string;
}

export interface LabelStyles {
  country: CountryStyle;
  method: MethodStyle;
  nameCnFontSize: number;
  nameEnFontSize: number;
  /** 中/英文名各自的拼接方式（同时决定字号按「整行宽度」还是「最长一行」来收缩） */
  nameLayout: { cn: NameLayout; en: NameLayout };
  /** 中/英文名用的分隔符；置空字符串则不显示分隔符（分两行时本就不显示） */
  nameDivider: { cn: string; en: string };
  paramFontSize: number;
  /** 参数之间的间距（像素），对应 gap-12 (3rem = 48px) */
  paramGap: number;
  flavorCnFontSize: number;
  flavorEnFontSize: number;
  sliderWidth: number;
  /** 分割线样式 */
  dividerWidth: number;
  dividerHeight: number;
  dividerColor: string;
  /** 已废弃：中文风味文本框高度由文字内容决定（此前被当作最小高度，会把英文顶下去） */
  flavorCnBoxHeight: number;
  flavorCnBoxShowBorder: boolean;
  /** 中文风味文字样式 */
  flavorCnFontWeight: number;
  flavorCnLetterSpacing: number;
  flavorCnLineHeight: number;
  /** 已废弃：英文风味文本框高度由文字内容决定 */
  flavorEnBoxHeight: number;
  /** 英文风味文字顶部与中文风味文字底部之间的固定间距（像素）：中文换行时英文整体顺延 */
  flavorGap: number;
  flavorEnBoxShowBorder: boolean;
  /** 英文风味文字样式 */
  flavorEnFontWeight: number;
  flavorEnLetterSpacing: number;
  flavorEnLineHeight: number;
  bestBeforeFontSize: number;
  bestBeforeFontWeight: number;
  roastDateFontSize: number;
  roastDateFontWeight: number;
  weightFontSize: number;
  weightFontWeight: number;
  colors: LabelColors;
}

export interface LabelConfig {
  width: number;
  height: number;
  /** 坐标为 (x, y)，相对左上角的像素值；修改这些值即可调整元素位置 */
  elements: LabelElements;
  styles: LabelStyles;
  maxLength: {
    nameCnPrefix: number;
    nameCnSuffix: number;
    nameEnPrefix: number;
    nameEnSuffix: number;
    flavorCn: number;
    flavorEn: number;
  };
  print: { maxQuantityPerAdd: number };
  ai: { flavorPrompt: string; namePrompt: string };
}

/** 名字的展示数据：空时显示占位，分隔符按前后缀是否都存在决定 */
export interface NameDisplay {
  prefixText: string;
  suffixText: string;
  divider: string;
}

export interface CountryText {
  cn: string;
  en: string;
}

/** 国家位 slot 的入参 */
export interface CountrySlotProps {
  bean: CoffeeBean;
  config: LabelConfig;
  countryText: CountryText;
}

/** 名称 slot 的入参 */
export interface NameSlotProps {
  bean: CoffeeBean;
  config: LabelConfig;
  display: NameDisplay;
  /** 已按可用宽度收缩后的字号 */
  fontSize: number;
  /** 名字最大可用宽度（画布一半减去起始 x） */
  maxWidth: number;
}

/**
 * 每家店自己实现的排版组件。
 * 位置、字体、是否换行、要不要显示国旗……全在组件里决定，不做跨店复用，
 * 所以改一家店的逻辑不会影响另一家。
 */
export interface LabelSlots {
  Country: FC<CountrySlotProps>;
  NameCn: FC<NameSlotProps>;
  NameEn: FC<NameSlotProps>;
}
