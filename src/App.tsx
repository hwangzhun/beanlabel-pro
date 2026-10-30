import React, { useState, useEffect } from 'react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { DesktopView } from './components/DesktopView';
import { PrintView } from './components/PrintView';
import { AuthGuard } from './components/AuthGuard';
import { GlobalFooter } from './components/GlobalFooter';
import { canNavigate } from './utils/navigationGuard';
import { libraryTheme, printTheme } from './theme';

function App() {
  const [route, setRoute] = useState(window.location.hash || window.location.pathname);

  useEffect(() => {
    // 默认路由到打印工作台
    if (!window.location.hash && window.location.pathname === '/') {
        window.location.hash = '#/print';
    }

    const onHashChange = () => {
      if (!canNavigate()) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search + (route.startsWith('#') ? route : ''));
        return;
      }
      setRoute(window.location.hash);
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [route]);

  // 路由只有两类：标签管理（含登录页）与打印台；'/' 与未知 hash 都回退打印台。
  // 标签库/编辑模式用苔绿主题，打印台保持暖棕主题，两个模式一眼可分。
  const routeKind: 'print' | 'library' = route.startsWith('#/edit') || route === '/edit' ? 'library' : 'print';

  const renderRoute = () => {
    if (routeKind === 'library') {
        // 设计页面需要密码保护
        return (
          <AuthGuard>
            <DesktopView key={route} />
          </AuthGuard>
        );
    }
    return <PrintView />;
  };

  return (
    <MantineProvider theme={routeKind === 'library' ? libraryTheme : printTheme} forceColorScheme="light">
      <Notifications position="bottom-right" limit={3} />
      <div className="app-shell" data-route={routeKind}>
        <div className="app-body">{renderRoute()}</div>
        {/* 打印台的版权已在底部操作栏内，只有标签管理/登录页需要独立版权条 */}
        {routeKind === 'library' && <GlobalFooter />}
      </div>
    </MantineProvider>
  );
}

export default App;
