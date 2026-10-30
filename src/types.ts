
export type LabelSize = '105x74' | '60x85';
export type BackgroundTheme = 'default' | 'kraft' | 'dark' | 'minimal';
// 标签排版版本：同一套内容，两套不同的元素位置（两家店各一版）
export type LabelVariant = 'storeA' | 'storeB';

export interface CoffeeBean {
  id: string;
  
  // 1. Country & Origin
  country: string;
  
  // 2. Chinese Name (Split)
  nameCnPrefix: string; // Light font
  nameCnSuffix: string; // Bold font
  
  // 3. English Name (Split)
  nameEnPrefix: string; // Light font
  nameEnSuffix: string; // Bold font
  
  // 4. Parameters
  process: string;
  roastLevel: string;
  altitude: string;
  
  // 5 & 6. Flavor Notes
  flavorCn: string;
  flavorEn: string;
  
  // 7. Acidity/Bitterness Slider (0-6: 酸3, 酸2, 酸1, 中性, 苦1, 苦2, 苦3)
  acidityValue: number; // 0-6，对应7个刻度 
  
  // 8. Brewing Method
  brewingMethod: 'espresso' | 'pour_over';

  // System/Print specific
  labelSize: LabelSize;
  // 排版版本：缺省（老数据没有这个字段）按 storeA 渲染
  labelVariant?: LabelVariant;
  backgroundTheme: BackgroundTheme;
  weight?: string;
  roastDate?: string;
  
  // Legacy/Computed fields for list view compatibility
  name?: string; 
  origin?: string;
}

export const INITIAL_BEAN: CoffeeBean = {
  id: 'new',
  country: '',
  nameCnPrefix: '',
  nameCnSuffix: '',
  nameEnPrefix: '',
  nameEnSuffix: '',
  process: '',
  roastLevel: '极浅烘', // 默认使用烘焙度列表的第一项
  altitude: '',
  flavorCn: '',
  flavorEn: '',
  acidityValue: 3, // 默认中性
  brewingMethod: 'pour_over',
  labelSize: '105x74',
  labelVariant: 'storeA',
  backgroundTheme: 'default',
  name: '', // Fallback
  origin: '' // Fallback
};

export interface PrintJobItem {
  id: string;
  bean: CoffeeBean;
  quantity: number;
}
