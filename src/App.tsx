import React, { useState, useEffect } from 'react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { DesktopView } from './components/DesktopView';
import { PrintView } from './components/PrintView';
import { AboutView } from './components/AboutView';
import { AuthGuard } from './components/AuthGuard';
import { canNavigate } from './utils/navigationGuard';
import { libraryTheme, printTheme } from './theme';
import { syncSemanticVars } from './theme/semanticVars';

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

  // 路由分三类：关于页、标签管理（含登录页）、打印台；'/' 与未知 hash 都回退打印台。
  // 标签库/编辑模式用苔绿主题，打印台保持暖棕主题，关于页复用苔绿主题。
  const routeKind: 'print' | 'library' | 'about' =
    route.startsWith('#/about') || route === '/about' ? 'about'
    : route.startsWith('#/edit') || route === '/edit' ? 'library'
    : 'print';

  const renderRoute = () => {
    if (routeKind === 'about') {
        return <AboutView />;
    }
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

  const theme = routeKind === 'library' || routeKind === 'about' ? libraryTheme : printTheme;
  const themeKey = routeKind === 'library' || routeKind === 'about' ? 'library' : 'print';

  // 随路由同步语义化 CSS 变量（--bl-page / --bl-surface ...），供 app.css 引用
  useEffect(() => {
    syncSemanticVars(themeKey);
  }, [themeKey]);

  return (
    <MantineProvider theme={theme} forceColorScheme="light">
      <Notifications position="bottom-right" limit={3} />
      <div className="app-shell" data-route={routeKind}>
        <div className="app-body">{renderRoute()}</div>
      </div>
    </MantineProvider>
  );
}

export default App;
