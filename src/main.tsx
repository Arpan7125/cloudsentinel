import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// Apply persisted theme before first paint to prevent flash
const stored = localStorage.getItem('cloudsentinel-app-state');
if (stored) {
  try {
    const parsed = JSON.parse(stored);
    const theme = parsed?.state?.theme ?? 'light';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  } catch {
    document.documentElement.classList.remove('dark');
  }
}
// No stored preference: light, which holds contrast better on projectors.

// Every request goes to the real API. There is no mock layer.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
