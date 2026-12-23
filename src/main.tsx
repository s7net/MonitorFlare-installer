import React from 'react';
import ReactDOM from 'react-dom/client';
import { TooltipProvider } from '@cloudflare/kumo';
import './i18n';
import App from './App.tsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </React.StrictMode>
);
