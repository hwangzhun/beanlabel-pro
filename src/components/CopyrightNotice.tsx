import React from 'react';

/** 品牌起始年：版权年份不早于它，也不因系统时钟回拨而变小 */
const START_YEAR = 2026;
const YEAR = Math.max(START_YEAR, new Date().getFullYear());

/**
 * 版权文案：标签管理/登录页的版权条与打印台底部操作栏共用，只在这里维护。
 * 只输出两段 span、不带包裹元素——由父级 flex 容器决定单行、分栏还是折行。
 */
export const CopyrightNotice: React.FC = () => (
  <>
    <span className="copyright-legal">
      © {YEAR} 记忆点咖啡 <span lang="en">imprint coffee</span> · <span lang="en">All rights reserved</span>
    </span>
    <span className="copyright-credit" lang="en">Designed &amp; Developed by Hwangzhun</span>
  </>
);
