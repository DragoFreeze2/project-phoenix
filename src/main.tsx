import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'glisse/styles.css';
import './index.css';
import App from './App.tsx';
import { installGlobalErrorLogger } from './services/errorLogger.ts';

installGlobalErrorLogger();

const CHUNK_RELOAD_KEY = 'phoenix_chunk_reload_ts';
function triggerStaleChunkReload(): void {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // Ignore storage restrictions
  }
  window.location.reload();
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  triggerStaleChunkReload();
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String(
    event.reason instanceof Error ? event.reason.message : event.reason ?? ''
  );
  if (
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      msg
    )
  ) {
    event.preventDefault();
    triggerStaleChunkReload();
  }
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
