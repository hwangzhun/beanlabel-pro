import React from 'react';
import { CopyrightNotice } from './CopyrightNotice';

/**
 * 全站版权条：标签管理 / 登录页使用（打印台已并入 .workspace-footer，不再渲染本组件）。
 * 桌面与平板左右分栏（左版权、右署名），手机上下两行居中。
 * 不进 PDF：导出使用挂在 document.body 下的离屏节点，不是本组件的后代。
 */
export const GlobalFooter: React.FC = () => (
  <footer className="global-footer">
    <CopyrightNotice />
  </footer>
);
