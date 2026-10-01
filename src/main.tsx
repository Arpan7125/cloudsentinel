import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// Apply persisted theme before first paint to prevent flash
const stored = localStorage.getItem('cloudsentinel-app-state');
if (stored) {
  try {
    const parsed = JSON.parse(stored);
    const theme = parsed?.state?.theme ?? 'dark';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  } catch {
    document.documentElement.classList.add('dark');
  }
} else {
  // Default: dark mode
  document.documentElement.classList.add('dark');
}

// Every request goes to the real API. There is no mock layer.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
