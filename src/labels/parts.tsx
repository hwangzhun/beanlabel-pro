import React from 'react';
import type { NameDisplay, NameLayout } from './types';
import { getCountryByCode, getCountryFlagPath } from '../config/countries';

// 共用零件：只负责「长什么样」，不管位置（位置由各店自己的 slot 组件决定）。

/** 「国名 + 国旗」组合图（public/flags/{code}.png），失败时退化成 FLAG 占位块 */
export const CountryFlagImage: React.FC<{ countryCode: string }> = ({ countryCode }) => {
  const [flagError, setFlagError] = React.useState(false);

  // 切换国家时重置错误态（避免错误态粘住）
  React.useEffect(() => {
    setFlagError(false);
  }, [countryCode]);

  const country = countryCode ? getCountryByCode(countryCode) : undefined;
  if (!country || flagError) {
    return (
      <div className="w-32 h-20 bg-gray-200 border border-gray-400 flex items-center justify-center text-[10px] text-gray-500 rounded-sm">
        FLAG
      </div>
    );
  }

  const flagPath = getCountryFlagPath(country.code);
  return (
    <img
      key={flagPath}
      src={flagPath}
      alt={country.nameCn}
      className="object-contain"
      onError={() => setFlagError(true)}
    />
  );
};

interface NameBlockProps {
  display: NameDisplay;
  fontSize: number;
  /** inline：前缀 · 后缀一行；stacked：前缀/后缀上下两行（不显示分隔符） */
  layout: NameLayout;
  colors: { prefix: string; divider: string; suffix: string };
  /** 前缀字体类，如 "font-sans font-light" */
  prefixClassName: string;
  /** 后缀字体类，如 "font-sans font-bold" */
  suffixClassName: string;
  /** stacked 时两行之间的间距（像素） */
  lineGap?: number;
  /** inline 且没有分隔符时，前缀与后缀之间的间距（像素） */
  inlineGap?: number;
}

/** 名字：inline 用「细前缀 · 粗后缀」排一行；stacked 前缀/后缀各占一行、不带分隔符 */
export const NameBlock: React.FC<NameBlockProps> = ({
  display,
  fontSize,
  layout,
  colors,
  prefixClassName,
  suffixClassName,
  lineGap = 4,
  inlineGap = 0,
}) => {
  if (layout === 'stacked') {
    return (
      <div className="flex flex-col items-start" style={{ rowGap: lineGap }}>
        {display.prefixText && (
          <span
            className={prefixClassName}
            style={{ fontSize, color: colors.prefix, lineHeight: 1.1, whiteSpace: 'nowrap' }}
          >
            {display.prefixText}
          </span>
        )}
        {display.suffixText && (
          <span
            className={suffixClassName}
            style={{ fontSize, color: colors.suffix, lineHeight: 1.1, whiteSpace: 'nowrap' }}
          >
            {display.suffixText}
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      {display.prefixText && (
        <span className={prefixClassName} style={{ fontSize, color: colors.prefix }}>
          {display.prefixText}
        </span>
      )}
      {display.divider && (
        <span className="mx-2 font-bold" style={{ fontSize, color: colors.divider }}>
          {display.divider}
        </span>
      )}
      {display.suffixText && (
        <span
          className={suffixClassName}
          style={{
            fontSize,
            color: colors.suffix,
            // 没有分隔符时，用间距把前缀和后缀分开（不换行）
            marginLeft: !display.divider && display.prefixText ? inlineGap : undefined,
          }}
        >
          {display.suffixText}
        </span>
      )}
    </>
  );
};
