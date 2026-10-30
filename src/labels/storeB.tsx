import React from 'react';
import type { CountrySlotProps, LabelConfig, LabelSlots, NameSlotProps } from './types';
import { BASE_STYLES, LABEL_AI_CONFIG, LABEL_CANVAS, LABEL_MAX_LENGTH, LABEL_PRINT_CONFIG } from './shared';
import { NameBlock } from './parts';
import { getCountryBigFlagPath, hasCountryBigFlag, isCountryAvailable } from '../config/countries';

// 店铺 B（另一家店）——一家店的排版全部在这里：配置 + 组件。
// 与 storeA.tsx 完全独立：改这里的坐标、字号甚至排版逻辑，都不会影响店铺 A。

export const LABEL_CONFIG_STORE_B: LabelConfig = {
  ...LABEL_CANVAS,

  elements: {
    // 1. 国家
    country: { x: 717, y: 170 },
    // 2. 中文名（bottom：离底部距离）
    nameCn: { x: 35, y: 664 },
    // 3. 英文名
    nameEn: { x: 35, y: 230 },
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
    method: { x: 689, y: 550

     },
    // 10. 最佳赏味期限
    bestBefore: { x: 35, y: 830 },
    // 11. 烘焙日期
    roastDate: { x: 35, y: 800 },
    // 12. 净含量
    weight: { x: 527, y: 487 },
  },

  styles: {
    ...BASE_STYLES,
    // 左上角：纯文字国名（中文主行 + 英文副行），不摆组合图
    country: { fontCn: 44, fontEn: 22, lineGap: 8, color: '#000000', enColor: '#000000', letterSpacingEn: 2 },
    // 中文名：前缀一行、后缀一行，不用「·」分隔
    // 英文名：仍排一行，但同样不用「·」，两段之间留一点间距（见下方 EN_GAP）
    nameLayout: { cn: 'stacked', en: 'inline' },
    nameDivider: { cn: '', en: '' },
    // 冲煮建议图用另一套底图 *_other.png（497×200，只有冲煮信息、没有「imprint coffee bean」圆章）
    // 不用裁图，所以 cropTop 保持 0
    method: { cropTop: 0, imageSuffix: '_other' },
  },

  maxLength: LABEL_MAX_LENGTH,
  print: LABEL_PRINT_CONFIG,
  ai: LABEL_AI_CONFIG,
};

/**
 * 店铺 B 的国家位：用大图 `public/flags/{code}_big.png`（上方国旗 + 下方中英文国名，434×305）。
 * 没有大图的国家（见 countries.ts 的 BIG_FLAG_CODES）或图片加载失败时，回落到文字国名。
 * 但下面两种情况整块留白、什么都不画：
 *   1) 产地为空 —— 不显示「产地」占位，也不走文字回落；
 *   2) 该产地不属于店铺 B（如「记忆拼配」，见 COUNTRY_EXCLUDED_BY_VARIANT）。
 */
const Country: React.FC<CountrySlotProps> = ({ bean, config, countryText }) => {
  const [imgError, setImgError] = React.useState(false);

  // 切国家时重置错误态（避免一个国家的失败把别的国家也降级掉）
  React.useEffect(() => {
    setImgError(false);
  }, [bean.country]);

  // 没选产地 / 该产地不属于店铺 B（老数据里可能还存着）：整块不渲染，避免任何文字兜底
  if (!bean.country || !isCountryAvailable(bean.country, 'storeB')) return null;

  const useBigImage = hasCountryBigFlag(bean.country) && !imgError;

  return (
    <div
      className="absolute flex flex-col items-start"
      style={{ left: config.elements.country.x, top: config.elements.country.y }}
    >
      {useBigImage ? (
        <img
          key={bean.country}
          src={getCountryBigFlagPath(bean.country)}
          alt={countryText.cn}
          className="object-contain"
          onError={() => setImgError(true)}
        />
      ) : (
        <>
          <span
            className="font-sans font-bold"
            style={{
              fontSize: config.styles.country.fontCn,
              color: config.styles.country.color,
              lineHeight: 1.1,
              whiteSpace: 'nowrap',
            }}
          >
            {countryText.cn}
          </span>
          {config.styles.country.fontEn > 0 && countryText.en && (
            <span
              className="font-sans"
              style={{
                fontSize: config.styles.country.fontEn,
                color: config.styles.country.enColor,
                letterSpacing: config.styles.country.letterSpacingEn,
                lineHeight: 1.1,
                marginTop: config.styles.country.lineGap,
                whiteSpace: 'nowrap',
              }}
            >
              {countryText.en}
            </span>
          )}
        </>
      )}
    </div>
  );
};

/** 两行名字之间的间距（像素），想调紧/调松改这里 */
const NAME_LINE_GAP = 4;

/** 英文名排一行且不带「·」时，前缀与后缀之间的间距（像素） */
const EN_GAP = 12;

/**
 * 店铺 B 的中文名：前缀一行、后缀一行，不带「·」。
 * 定位仍然用 bottom —— 两行一起贴住同一条底线，第一行往上长。
 */
const NameCn: React.FC<NameSlotProps> = ({ config, display, fontSize }) => (
  <div
    className="absolute"
    style={{ left: config.elements.nameCn.x, bottom: config.elements.nameCn.y }}
  >
    <NameBlock
      display={display}
      fontSize={fontSize}
      layout={config.styles.nameLayout.cn}
      lineGap={NAME_LINE_GAP}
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

/** 店铺 B 的英文名：排一行、不带「·」，两段之间用 EN_GAP 的间距分开 */
const NameEn: React.FC<NameSlotProps> = ({ config, display, fontSize }) => (
  <div
    className="absolute"
    style={{ left: config.elements.nameEn.x, top: config.elements.nameEn.y }}
  >
    <NameBlock
      display={display}
      fontSize={fontSize}
      layout={config.styles.nameLayout.en}
      lineGap={NAME_LINE_GAP}
      inlineGap={EN_GAP}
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

export const SLOTS_STORE_B: LabelSlots = { Country, NameCn, NameEn };
