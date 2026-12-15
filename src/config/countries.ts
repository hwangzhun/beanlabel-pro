// 咖啡产国配置
// PNG文件应放在 public/flags/ 目录下，文件名为 {code}.png

import type { LabelVariant } from '../types';

export interface Country {
  code: string; // 国家代码，用于匹配PNG文件名
  nameCn: string; // 中文名称
  nameEn: string; // 英文名称
}

export const COUNTRIES: Country[] = [
  { code: 'ethiopia', nameCn: '埃塞俄比亚', nameEn: 'Ethiopia' },
  { code: 'colombia', nameCn: '哥伦比亚', nameEn: 'Colombia' },
  { code: 'brazil', nameCn: '巴西', nameEn: 'Brazil' },
  { code: 'guatemala', nameCn: '危地马拉', nameEn: 'Guatemala' },
  { code: 'costa_rica', nameCn: '哥斯达黎加', nameEn: 'Costa Rica' },
  { code: 'kenya', nameCn: '肯尼亚', nameEn: 'Kenya' },
  { code: 'tanzania', nameCn: '坦桑尼亚', nameEn: 'Tanzania' },
  { code: 'rwanda', nameCn: '卢旺达', nameEn: 'Rwanda' },
  { code: 'indonesia', nameCn: '印度尼西亚', nameEn: 'Indonesia' },
  { code: 'papua_new_guinea', nameCn: '巴布亚新几内亚', nameEn: 'Papua New Guinea' },
  { code: 'vietnam', nameCn: '越南', nameEn: 'Vietnam' },
  { code: 'panama', nameCn: '巴拿马', nameEn: 'Panama' },
  { code: 'honduras', nameCn: '洪都拉斯', nameEn: 'Honduras' }, 
  { code: 'peru', nameCn: '秘鲁', nameEn: 'Peru' },
  { code: 'ecuador', nameCn: '厄瓜多尔', nameEn: 'Ecuador' },
  { code: 'bolivia', nameCn: '玻利维亚', nameEn: 'Bolivia' },
  { code: 'jamaica', nameCn: '牙买加', nameEn: 'Jamaica' },
  { code: 'mexico', nameCn: '墨西哥', nameEn: 'Mexico' },
  { code: 'china', nameCn: '中国', nameEn: 'China' },
  { code: 'china_taiwan', nameCn: '中国台湾', nameEn: 'Taiwan, China' },
  { code: 'el_salvador', nameCn: '萨尔瓦多', nameEn: 'El Salvador' },
  { code: 'imprint', nameCn: '记忆拼配', nameEn: 'Imprint' },
];

// 根据国家代码获取国家信息
export const getCountryByCode = (code: string): Country | undefined => {
  return COUNTRIES.find(c => c.code === code);
};

/**
 * 每家店不提供的「国家/产地」。
 * 两家店共用同一份 COUNTRIES，只有明确列在这里的条目才会从该店的下拉里拿掉：
 *   storeB —— 「记忆拼配」是店铺 A 的自有拼配，店铺 B 不卖，所以不出现。
 * 新增例外时往这里加即可，不要复制整份国家列表。
 */
const COUNTRY_EXCLUDED_BY_VARIANT: Partial<Record<LabelVariant, ReadonlySet<string>>> = {
  storeB: new Set(['imprint']),
};

/** 该店的下拉里可选的国家/产地（缺省按 storeA 处理，与标签排版回落规则一致） */
export const getCountriesForVariant = (variant?: LabelVariant | null): Country[] => {
  const excluded = COUNTRY_EXCLUDED_BY_VARIANT[variant || 'storeA'];
  if (!excluded) return COUNTRIES;
  return COUNTRIES.filter(c => !excluded.has(c.code));
};

/** 某个国家/产地在该店是否可选（用于切换版本时校验已选值、以及排版时的兜底判断） */
export const isCountryAvailable = (code: string, variant?: LabelVariant | null): boolean => {
  if (!code) return true; // 空值＝还没选，任何版本都合法
  const excluded = COUNTRY_EXCLUDED_BY_VARIANT[variant || 'storeA'];
  return !excluded || !excluded.has(code);
};

// 根据国家名称（中文或英文）获取国家信息
export const getCountryByName = (name: string): Country | undefined => {
  return COUNTRIES.find(c => c.nameCn === name || c.nameEn === name);
};

// 获取国家PNG路径
// 生产环境下，PNG 文件放在 public/flags/ 目录下，构建后可通过 /flags/{code}.png 访问
export const getCountryFlagPath = (code: string): string => {
  return `/flags/${code}.png`;
};

// 「大图」版国家图（434×305：上方国旗 + 下方中英文国名），店铺 B 专用
// 文件放在 public/flags/{code}_big.png
export const getCountryBigFlagPath = (code: string): string => {
  return `/flags/${code}_big.png`;
};

/**
 * 已经有大图的国家。渲染前先查这张表，缺图的国家回落到文字国名，
 * 避免请求 404 图片（标签导出会因加载失败的图片直接中止）。
 * 新增 public/flags/xxx_big.png 时，把 'xxx' 加进来。
 */
export const BIG_FLAG_CODES: ReadonlySet<string> = new Set([
  'bolivia',
  'brazil',
  'china',
  'china_taiwan',
  'colombia',
  'costa_rica',
  'ethiopia',
  'honduras',
  'indonesia',
  'jamaica',
  'kenya',
  'mexico',
  'panama',
  'papua_new_guinea',
  'peru',
  'rwanda',
  'tanzania',
  'vietnam',
  'el_salvador'
]);

export const hasCountryBigFlag = (code: string): boolean => BIG_FLAG_CODES.has(code);

