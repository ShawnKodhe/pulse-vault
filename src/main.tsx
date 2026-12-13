import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/globals.css';

// Apply saved theme before render to avoid flash
const theme = (() => {
  try {
    return JSON.parse(localStorage.getItem('pulsevault-ui') || '{}').state?.theme || 'dark';
  } catch {
    return 'dark';
  }
})();
document.documentElement.classList.toggle('dark', theme === 'dark');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
