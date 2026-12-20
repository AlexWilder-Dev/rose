import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles/global.css';
import './styles/components.css';
import './styles/screens.css';

// offline support and updates; quietly skipped where service workers aren't allowed
registerSW({ immediate: true, onRegisterError: () => undefined });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
