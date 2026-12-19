import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { CROSS_ORIGIN } from './api.js';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './styles.css';
import App from './App.jsx';
import { AppProviders } from './context.jsx';

// Khi đặt trên GitHub Pages (không có máy chủ trả về index.html cho mọi đường dẫn) dùng HashRouter: địa chỉ dạng /#/map
const Router = CROSS_ORIGIN ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <AppProviders>
        <App />
      </AppProviders>
    </Router>
  </React.StrictMode>,
);
