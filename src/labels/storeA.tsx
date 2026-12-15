import React from 'react';
import type { CountrySlotProps, LabelConfig, LabelSlots, NameSlotProps } from './types';
import { BASE_STYLES, LABEL_AI_CONFIG, LABEL_CANVAS, LABEL_MAX_LENGTH, LABEL_PRINT_CONFIG } from './shared';
import { CountryFlagImage, NameBlock } from './parts';

// 店铺 A（原版）——一家店的排版全部在这里：配置 + 组件。
// 改这家店的东西只动这个文件，不会影响 storeB.tsx。

export const LABEL_CONFIG_STORE_A: LabelConfig = {
  ...LABEL_CANVAS,

  elements: {
    // 1. 国家
    country: { x: 35, y: 80 },
    // 2. 中文名（bottom：离底部距离）
    nameCn: { x: 35, y: 600 },
    // 3. 英文名
    nameEn: { x: 35, y: 280 },
    // 4. 参数组（处理法 / 烘焙度 / 海拔，自动排列）
    params: { x: 35, y: 440 },
    // 5. 分割线
    divider: { x: 35, y: 575 },
    // 6. 中文风味
    flavorCn: { x: 35, y: 600 },
    // 7. 英文风味
    flavorEn: { x: 35, y: 706 },
    // 8. 酸苦度
    slider: { x: 695, y: 780 },
    // 9. 冲煮建议图
    method: { x: 690, y: 140 },
    // 10. 最佳赏味期限
    bestBefore: { x: 35, y: 815 },
    // 11. 烘焙日期
    roastDate: { x: 35, y: 785 },
    // 12. 净含量
    weight: { x: 527, y: 487 },
  },

  styles: {
    ...BASE_STYLES,
    // 左上角：原版用「国名 + 国旗」组合图（这些字号只在改成文字版时才用到）
    country: { fontCn: 32, fontEn: 24, lineGap: 6, color: '#000000', enColor: '#000000', letterSpacingEn: 1.5 },
    // 冲煮建议图保留顶部店铺印章
    method: { cropTop: 0, imageSuffix: '' },
  },

  maxLength: LABEL_MAX_LENGTH,
  print: LABEL_PRINT_CONFIG,
  ai: LABEL_AI_CONFIG,
};

/** 店铺 A 的国家位：直接摆「国名 + 国旗」组合图 */
const Country: React.FC<CountrySlotProps> = ({ bean, config }) => (
  <div
    className="absolute flex items-start"
    style={{ left: config.elements.country.x, top: config.elements.country.y }}
  >
    <CountryFlagImage countryCode={bean.country} />
  </div>
);

/** 店铺 A 的中文名：细前缀 · 粗分隔符 · 粗后缀，基线对齐，底部对齐定位 */
const NameCn: React.FC<NameSlotProps> = ({ config, display, fontSize }) => (
  <div
    className="absolute flex items-baseline"
    style={{ left: config.elements.nameCn.x, bottom: config.elements.nameCn.y }}
  >
    <NameBlock
      display={display}
      fontSize={fontSize}
      layout={config.styles.nameLayout.cn}
      colors={{
        prefix: config.styles.colors.nameCnPrefix,
        divider: config.styles.colors.nameCnDivider,
        suffix: config.styles.colors.nameCnSuffix,
      }}
      prefixClassName="font-sans font-light"
      suffixClassName="font-sans font-bold"
    />
  </div>
);

/** 店铺 A 的英文名：衬线细前缀 · 粗分隔符 · 粗后缀，顶部对齐定位 */
const NameEn: React.FC<NameSlotProps> = ({ config, display, fontSize }) => (
  <div
    className="absolute flex items-baseline"
    style={{ left: config.elements.nameEn.x, top: config.elements.nameEn.y }}
  >
    <NameBlock
      display={display}
      fontSize={fontSize}
      layout={config.styles.nameLayout.en}
      colors={{
        prefix: config.styles.colors.nameEnPrefix,
        divider: config.styles.colors.nameEnDivider,
        suffix: config.styles.colors.nameEnSuffix,
      }}
      prefixClassName="font-serif font-light"
      suffixClassName="font-serif font-bold"
    />
  </div>
);

export const SLOTS_STORE_A: LabelSlots = { Country, NameCn, NameEn };
