
import React from 'react';
import { CoffeeBean } from '../types';
import { buildNameDisplay, getCountryText, getLabelConfig, getLabelSlots } from '../labels';
import { Mountain, Flame, Droplets, Bean, Coffee } from 'lucide-react';
import { getRoastLevelByName, getRoastLevelSvgPath } from '../config/roastLevels';
import { getProcessMethodByName, getProcessMethodPath } from '../config/processMethods';
import { getAcidityLevelByValue, getAcidityLevelPngPath } from '../config/acidityLevels';
import { calculateAdjustedFontSize } from '../utils/textMeasurement';
import { LABEL_FONT_FAMILY } from '../utils/printAssets';

interface LabelProps {
  bean: CoffeeBean;
  scale?: number; // Optional external scale, though we handle auto-scaling via container mostly
  showBorder?: boolean;
}

// 冲煮建议图（public/brewing_suggestions/*.png）的原始高度，用于裁剪顶部印章
const METHOD_IMAGE_HEIGHT = 609;

export const Label: React.FC<LabelProps> = ({ bean, showBorder = true }) => {
  // 排版版本：老数据没有 labelVariant 字段时回落到店铺 A
  const config = getLabelConfig(bean.labelVariant);
  const { width, height, elements, styles } = config;
  const slots = getLabelSlots(bean.labelVariant);
  const [fontRevision, setFontRevision] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    const refresh = () => { if (active) setFontRevision(value => value + 1); };
    document.fonts.ready.then(refresh);
    document.fonts.addEventListener('loadingdone', refresh);
    return () => { active = false; document.fonts.removeEventListener('loadingdone', refresh); };
  }, []);
  const [roastLevelSvgError, setRoastLevelSvgError] = React.useState(false);
  const [processMethodError, setProcessMethodError] = React.useState(false);
  const [altitudeImgError, setAltitudeImgError] = React.useState(false);
  const [acidityImgError, setAcidityImgError] = React.useState(false);
  
  // 计算风味描述框的宽度（画布的一半，考虑起始位置）
  const flavorBoxWidth = width / 2 - elements.flavorCn.x;

  // 严格避首尾的文本格式化
  // 规则：标点符号不能单独在行首或行尾
  const formatTextWithStrictLineBreak = (text: string, isChinese: boolean = true) => {
    if (!text) return null;
    
    // 中文标点符号：，。、；：？！""''（）【】《》
    // 英文标点符号：, . ; : ? ! " ' ( ) [ ] { }
    const chinesePunctuation = /[，。、；：？！""''（）【】《》]/g;
    const englishPunctuation = /[,.;:?!\"'()[\]{}]/g;
    const punctuation = isChinese ? chinesePunctuation : englishPunctuation;
    
    // 将文本按标点符号分割，但保留标点符号
    const parts: Array<{ text: string; isPunctuation: boolean }> = [];
    let lastIndex = 0;
    let match;
    
    // 重置正则表达式
    const regex = new RegExp(punctuation.source, punctuation.flags);
    
    while ((match = regex.exec(text)) !== null) {
      // 添加标点符号前的文本
      if (match.index > lastIndex) {
        parts.push({ text: text.substring(lastIndex, match.index), isPunctuation: false });
      }
      // 添加标点符号
      parts.push({ text: match[0], isPunctuation: true });
      lastIndex = match.index + match[0].length;
    }
    
    // 添加剩余文本
    if (lastIndex < text.length) {
      parts.push({ text: text.substring(lastIndex), isPunctuation: false });
    }
    
    // 如果文本中没有标点符号，直接返回
    if (parts.length === 0) {
      return <span>{text}</span>;
    }
    
    // 将文本和标点符号组合，确保标点符号不会单独在行首
    return parts.map((part, index) => {
      if (part.isPunctuation) {
        // 标点符号：使用零宽非断字符（\u2060）连接，确保不会单独在行首
        return <span key={index} style={{ whiteSpace: 'nowrap' }}>{part.text}</span>;
      } else {
        // 普通文本：可以换行
        return <span key={index}>{part.text}</span>;
      }
    });
  };
  
  // 切换烘焙度时重置错误态（避免选到不存在的SVG后切回仍不显示）
  React.useEffect(() => {
    setRoastLevelSvgError(false);
  }, [bean.roastLevel]);

  // 切换处理法时重置错误态
  React.useEffect(() => {
    setProcessMethodError(false);
  }, [bean.process]);

  // 切换海拔时重置错误态
  React.useEffect(() => {
    setAltitudeImgError(false);
  }, [bean.altitude]);

  // 切换酸苦度时重置错误态
  React.useEffect(() => {
    setAcidityImgError(false);
  }, [bean.acidityValue]);

  // 名称展示数据：空时显示占位，输入后只展示实际内容；分隔符由各店配置决定
  const cnNameDisplay = buildNameDisplay(bean.nameCnPrefix, bean.nameCnSuffix, '前缀', '后缀', styles.nameDivider.cn);
  const enNameDisplay = buildNameDisplay(bean.nameEnPrefix, bean.nameEnSuffix, 'Prefix', 'Suffix', styles.nameDivider.en);

  // 计算最大可用宽度（画面宽度的一半减去起始位置）
  const maxNameWidth = width / 2 - elements.nameCn.x;

  // 计算中文名调整后的字体大小（分两行时只看更宽的那一行，不会因为两行相加而白缩字号）
  const cnAdjustedFontSize = React.useMemo(() => {
    const stacked = styles.nameLayout.cn === 'stacked';
    return calculateAdjustedFontSize(
      cnNameDisplay.prefixText || '',
      cnNameDisplay.suffixText || '',
      stacked ? '' : (cnNameDisplay.divider || ''),
      styles.nameCnFontSize,
      LABEL_FONT_FAMILY,
      300, // font-light
      700, // font-bold (分隔符)
      700, // font-bold (后缀)
      maxNameWidth - (!stacked && cnNameDisplay.divider ? 16 : 0),
      styles.nameLayout.cn
    );
  }, [cnNameDisplay.prefixText, cnNameDisplay.suffixText, cnNameDisplay.divider, styles.nameCnFontSize, styles.nameLayout.cn, maxNameWidth, fontRevision]);

  // 计算英文名调整后的字体大小
  const enAdjustedFontSize = React.useMemo(() => {
    const stacked = styles.nameLayout.en === 'stacked';
    return calculateAdjustedFontSize(
      enNameDisplay.prefixText || '',
      enNameDisplay.suffixText || '',
      stacked ? '' : (enNameDisplay.divider || ''),
      styles.nameEnFontSize,
      LABEL_FONT_FAMILY,
      300, // font-light
      700, // font-bold (分隔符)
      700, // font-bold (后缀)
      maxNameWidth - (!stacked && enNameDisplay.divider ? 16 : 0),
      styles.nameLayout.en
    );
  }, [enNameDisplay.prefixText, enNameDisplay.suffixText, enNameDisplay.divider, styles.nameEnFontSize, styles.nameLayout.en, maxNameWidth, fontRevision]);

  // 左上角国家位的文字内容（供各店的 Country slot 使用）
  const countryText = React.useMemo(() => getCountryText(bean.country), [bean.country]);

  const ParamIconPlaceholder = ({ type }: { type: string }) => {
     // Using Lucide icons as placeholders for now
     if (type === 'process') return <Droplets size={24} style={{ color: styles.colors.paramIcon }} />;
     if (type === 'roast') return <Flame size={24} style={{ color: styles.colors.paramIcon }} />;
     if (type === 'altitude') return <Mountain size={24} style={{ color: styles.colors.paramIcon }} />;
     return <div className="w-6 h-6 bg-gray-300 rounded-full" />;
  };

  const MethodIcon = ({ method }: { method: 'espresso' | 'pour_over' }) => {
      const [imgError, setImgError] = React.useState(false);
      
      // 切换冲煮方法时重置错误态
      React.useEffect(() => {
        setImgError(false);
      }, [method]);
      
      // 版本不同用的底图不同：店铺 A 是带印章的原图，店铺 B 是只有冲煮信息的 *_other
      const imgPath = `/brewing_suggestions/${method === 'espresso' ? 'espresso' : 'pour-over'}${styles.method.imageSuffix}.png`;
      
      if (imgError) {
        return (
          <div className="flex flex-col items-center gap-1">
              <div className="w-24 h-24 border-2 border-coffee-800 rounded-full flex items-center justify-center bg-coffee-50">
                  {method === 'espresso' ? <Coffee size={48} style={{ color: styles.colors.methodIcon }}/> : <Bean size={48} style={{ color: styles.colors.methodIcon }}/>}
              </div>
              <span className="text-2xl font-bold uppercase tracking-widest" style={{ color: styles.colors.methodText }}>
                  {method === 'espresso' ? 'ESPRESSO' : 'POUR OVER'}
              </span>
          </div>
        );
      }
      
      return (
          <img 
              key={imgPath}
              src={imgPath} 
              alt={method === 'espresso' ? 'Espresso' : 'Pour Over'}
              // 保持原尺寸，不设置width/height
              onError={() => {
                  setImgError(true);
              }}
          />
      )
  };

  return (
    <div onErrorCapture={event => {
          if (event.target instanceof HTMLImageElement) event.currentTarget.setAttribute('data-asset-error', 'true');
        }} 
        className={`label-artwork relative bg-white overflow-hidden origin-top-left ${showBorder ? 'shadow-lg' : ''}`}
        style={{
            width: `${width}px`,
            height: `${height}px`,
            // If used in a context that expects the CSS mm size, we might need to handle scaling externally
            // But for the 'Preview' and 'Editor', we usually wrap this component in a scale-down container.
        }}
    >
        {/* Debug Grid/Border */}
        {showBorder && <div className="absolute inset-0 border border-gray-200 pointer-events-none z-50"></div>}

        {/* 1. Country —— 由当前版本的 Country slot 决定（组合图 / 纯文字 / 以后的新做法） */}
        <slots.Country bean={bean} config={config} countryText={countryText} />

        {/* 2. CN Name —— 由当前版本的 NameCn slot 决定 */}
        <slots.NameCn bean={bean} config={config} display={cnNameDisplay} fontSize={cnAdjustedFontSize} maxWidth={maxNameWidth} />

        {/* 3. EN Name —— 由当前版本的 NameEn slot 决定 */}
        <slots.NameEn bean={bean} config={config} display={enNameDisplay} fontSize={enAdjustedFontSize} maxWidth={maxNameWidth} />

        {/* 4. Parameters */}
        <div 
            className="absolute flex items-center"
            style={{ 
                left: elements.params.x, 
                top: elements.params.y,
                gap: `${styles.paramGap}px`
            }}
        >
            {/* 处理法 - 条件渲染，为空时不显示 */}
            {bean.process && bean.process.trim() !== '' && (
                <div className="flex items-center gap-3">
                    {processMethodError ? (
                        <>
                            <ParamIconPlaceholder type="process" />
                            <span className="font-sans font-medium" style={{ fontSize: styles.paramFontSize, color: styles.colors.paramText }}>
                                {bean.process}
                            </span>
                        </>
                    ) : (() => {
                        const processMethod = getProcessMethodByName(bean.process);
                        if (!processMethod) {
                            return (
                                <>
                                    <ParamIconPlaceholder type="process" />
                                    <span className="font-sans font-medium" style={{ fontSize: styles.paramFontSize, color: styles.colors.paramText }}>
                                        {bean.process}
                                    </span>
                                </>
                            );
                        }
                        const processPath = getProcessMethodPath(processMethod.code);
                        return (
                            <img 
                                key={processPath}
                                src={processPath} 
                                alt={processMethod.name}
                                className="object-contain"
                                onError={() => {
                                    setProcessMethodError(true);
                                }}
                            />
                        );
                    })()}
                </div>
            )}
            
            {/* 烘焙度 - 条件渲染，为空时不显示 */}
            {bean.roastLevel && (
                <div className="flex items-center gap-3">
                    {roastLevelSvgError ? (
                        <>
                            <ParamIconPlaceholder type="roast" />
                            <span className="font-sans font-medium" style={{ fontSize: styles.paramFontSize, color: styles.colors.paramText }}>
                                {bean.roastLevel || "烘焙度"}
                            </span>
                        </>
                    ) : (() => {
                        const roastLevel = getRoastLevelByName(bean.roastLevel);
                        if (!roastLevel) {
                            return (
                                <>
                                    <ParamIconPlaceholder type="roast" />
                                    <span className="font-sans font-medium" style={{ fontSize: styles.paramFontSize, color: styles.colors.paramText }}>
                                        {bean.roastLevel}
                                    </span>
                                </>
                            );
                        }
                        const svgPath = getRoastLevelSvgPath(roastLevel.code);
                        return (
                            <img 
                                key={svgPath}
                                src={svgPath} 
                                alt={roastLevel.name}
                                className="object-contain"
                                onError={() => {
                                    setRoastLevelSvgError(true);
                                }}
                            />
                        );
                    })()}
                </div>
            )}
            
            {/* 海拔 - 条件渲染，为空时不显示 */}
            {bean.altitude && bean.altitude.trim() !== '' && (
                <div className="flex items-center gap-3">
                    {altitudeImgError ? (
                        <>
                            <ParamIconPlaceholder type="altitude" />
                            <span className="font-sans font-medium" style={{ fontSize: styles.paramFontSize, color: styles.colors.paramText }}>
                                {bean.altitude ? `${bean.altitude}m` : "海拔"}
                            </span>
                        </>
                    ) : (
                        <div className="relative inline-block">
                            <img 
                                key="/other/altitude.png"
                                src="/other/altitude.png" 
                                alt="海拔"
                                className="object-contain"
                                onError={() => {
                                    setAltitudeImgError(true);
                                }}
                            />
                            {bean.altitude && (
                                <div 
                                    className="absolute left-1/2 transform -translate-x-1/2 font-sans font-medium"
                                    style={{ 
                                        top: '6px',
                                        fontSize: styles.paramFontSize,
                                        color: styles.colors.paramText,
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    {bean.altitude}m
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>

        {/* 4.5. Divider */}
        <div 
            className="absolute"
            style={{ 
                left: elements.divider.x, 
                top: elements.divider.y,
                width: styles.dividerWidth,
                height: styles.dividerHeight,
                backgroundColor: styles.dividerColor
            }}
        />

        {/* 5-6. Flavor（中文在上、英文紧随其下）
            间距用 flex 的 row-gap 表达，由浏览器排版保证「英文永远距中文文字底部 flavorGap」，
            中文换行时英文自动顺延；预览、浏览器打印、html2canvas 导出 PDF 三处完全一致（不再靠 JS 量高度） */}
        <div 
            className="absolute flex flex-col"
            style={{ 
                left: elements.flavorCn.x, 
                top: elements.flavorCn.y,
                width: flavorBoxWidth,
                rowGap: styles.flavorGap,
                alignItems: 'flex-start'
            }}
        >
            <div 
                className={`w-full rounded-lg overflow-hidden ${styles.flavorCnBoxShowBorder ? 'border-2 border-coffee-800' : ''}`}
                style={{ 
                    backgroundColor: 'rgba(255, 255, 255, 0.9)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    padding: 0
                }}
            >
                <p 
                    className="font-serif" 
                    style={{ 
                        fontSize: styles.flavorCnFontSize,
                        fontWeight: styles.flavorCnFontWeight,
                        color: styles.colors.flavorCn,
                        letterSpacing: `${styles.flavorCnLetterSpacing}px`,
                        lineHeight: styles.flavorCnLineHeight,
                        margin: 0,
                        padding: 0,
                        wordBreak: 'keep-all',
                        overflowWrap: 'break-word',
                        whiteSpace: 'normal',
                        width: '100%'
                    }}
                >
                    {formatTextWithStrictLineBreak(bean.flavorCn || "风味描述中文...", true) || bean.flavorCn || "风味描述中文..."}
                </p>
            </div>

            <div 
                className={`w-full rounded-lg overflow-hidden ${styles.flavorEnBoxShowBorder ? 'border-2 border-coffee-800' : ''}`}
                style={{ 
                    backgroundColor: 'rgba(255, 255, 255, 0.9)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    padding: 0,
                    // 保留英文风味自己的 x 与中文风味的差值，两版排版各自生效
                    marginLeft: elements.flavorEn.x - elements.flavorCn.x
                }}
            >
                <p 
                    className="font-serif" 
                    style={{ 
                        fontSize: styles.flavorEnFontSize,
                        fontWeight: styles.flavorEnFontWeight,
                        color: styles.colors.flavorEn,
                        letterSpacing: `${styles.flavorEnLetterSpacing}px`,
                        lineHeight: styles.flavorEnLineHeight,
                        margin: 0,
                        padding: 0,
                        wordBreak: 'keep-all',
                        overflowWrap: 'break-word',
                        whiteSpace: 'normal',
                        width: '100%'
                    }}
                >
                    {formatTextWithStrictLineBreak(bean.flavorEn || "Flavor notes in English...", false) || bean.flavorEn || "Flavor notes in English..."}
                </p>
            </div>
        </div>

        {/* 7. 酸苦度PNG图片 */}
        <div 
            className="absolute"
            style={{ left: elements.slider.x, top: elements.slider.y }}
        >
            {(() => {
              const acidityLevel = getAcidityLevelByValue(bean.acidityValue);
              if (!acidityLevel || acidityImgError) {
                return null;
              }
              const imgPath = getAcidityLevelPngPath(acidityLevel.code);
              return (
                <img 
                  key={imgPath}
                  src={imgPath} 
                  alt={acidityLevel.nameCn}
                  // 保持原尺寸，不设置width/height
                  onError={() => {
                    setAcidityImgError(true);
                  }}
                />
              );
            })()}
        </div>

        {/* 8. Method —— 冲煮建议图；cropTop > 0 时裁掉图片顶部的店铺印章 */}
        <div 
            className="absolute"
            style={{ left: elements.method.x, top: elements.method.y + styles.method.cropTop }}
        >
            {styles.method.cropTop > 0 ? (
                <div style={{ height: METHOD_IMAGE_HEIGHT - styles.method.cropTop, overflow: 'hidden' }}>
                    <div style={{ marginTop: -styles.method.cropTop }}>
                        <MethodIcon method={bean.brewingMethod} />
                    </div>
                </div>
            ) : <MethodIcon method={bean.brewingMethod} />}
        </div>

        {/* 9. 最佳赏味期限 */}
        <div 
            className="absolute"
            style={{ 
                left: elements.bestBefore.x, 
                top: elements.bestBefore.y
            }}
        >
            <span 
                className="font-sans"
                style={{ 
                    fontSize: styles.bestBeforeFontSize,
                    fontWeight: styles.bestBeforeFontWeight,
                    color: styles.colors.bestBefore
                }}
            >
                最佳赏味期限:请于2个月内享用
            </span>
        </div>

        {/* 10. 烘焙日期 */}
        {bean.roastDate && (
            <div 
                className="absolute"
                style={{ 
                    left: elements.roastDate.x, 
                    top: elements.roastDate.y
                }}
            >
                <span 
                    className="font-sans"
                    style={{ 
                        fontSize: styles.roastDateFontSize,
                        fontWeight: styles.roastDateFontWeight,
                        color: styles.colors.roastDate
                    }}
                >
                    烘焙日期：{(() => {
                        // 格式化日期为年月日格式
                        const date = new Date(bean.roastDate);
                        if (isNaN(date.getTime())) {
                            // 如果不是有效日期，直接显示原文本
                            return bean.roastDate;
                        }
                        const year = date.getFullYear();
                        const month = String(date.getMonth() + 1).padStart(2, '0');
                        const day = String(date.getDate()).padStart(2, '0');
                        return `${year}年${month}月${day}日`;
                    })()}
                </span>
            </div>
        )}

        {/* Extra: Weight (Print Instance specific) */}
        {bean.weight && (
             <div 
                 className="absolute text-right"
                 style={{ 
                     left: elements.weight.x, 
                     top: elements.weight.y 
                 }}
             >
                 <div 
                     style={{ 
                         fontSize: styles.weightFontSize,
                         fontWeight: styles.weightFontWeight,
                         color: styles.colors.weight 
                     }}
                 >
                     {bean.weight}
                 </div>
             </div>
        )}
    </div>
  );
};
