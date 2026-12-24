import React from 'react';
import ReactDOM from 'react-dom/client';
import { KumoLocaleProvider, TooltipProvider } from '@cloudflare/kumo';
import { isFa } from './i18n';
import App from './App.tsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <KumoLocaleProvider translations={isFa ? { label: { optional: '(اختیاری)' } } : undefined}>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </KumoLocaleProvider>
  </React.StrictMode>
);
