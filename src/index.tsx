import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';
import './styles/app.css';
import 'dayjs/locale/zh-cn';
import { DatesProvider } from '@mantine/dates';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <DatesProvider settings={{ locale: 'zh-cn', firstDayOfWeek: 1 }}>
      <App />
    </DatesProvider>
  </React.StrictMode>
);