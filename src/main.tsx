import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import AppErrorBoundary from './components/AppErrorBoundary'
import './index.css'
import './components/social-glass.css'
import { initializeOfflineMode } from './lib/offlineConfig'
import { setWaitingSW } from './lib/swUpdateState'
import { initAppFont } from './components/FontSelector'

initAppFont();

// Apply persisted accessibility settings (font size + language) on boot
try {
  const deviceDefault = window.innerWidth < 768 ? 13 : 16;
  const raw = localStorage.getItem('app_settings');
  const s = raw ? JSON.parse(raw) : {};
  // One-time reset so everyone starts on the device default (13px mobile, 16px tablet/desktop).
  if (localStorage.getItem('font_scale_v2') !== '1' || typeof s.fontSize !== 'number') {
    s.fontSize = deviceDefault;
    localStorage.setItem('app_settings', JSON.stringify(s));
    localStorage.setItem('font_scale_v2', '1');
  }
  {
    if (s?.fontSize && typeof s.fontSize === 'number') {
      document.documentElement.style.fontSize = `${s.fontSize}px`;
    }
    if (s?.language && typeof s.language === 'string') {
      document.documentElement.lang = s.language;
      const rtl = ['ar', 'he', 'fa', 'ur'];
      document.documentElement.dir = rtl.includes(s.language) ? 'rtl' : 'ltr';
    }
    if (s?.highContrast) document.documentElement.classList.add('high-contrast');
  }
} catch {}

// Initialize offline-first mode
initializeOfflineMode().catch(console.error);

// Block native context menus, pinch-zoom, and double-tap zoom for native feel
window.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  e.preventDefault();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.addEventListener('gestureend', (e) => e.preventDefault());
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  const target = e.target as HTMLElement | null;
  if (target?.closest('a, button, [role="button"]')) {
    lastTouchEnd = now;
    return;
  }
  if (now - lastTouchEnd <= 300) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', (e) => {
  if ((e as TouchEvent).touches.length > 1) e.preventDefault();
}, { passive: false });

// --- Service Worker registration with auto-update ---
const isInIframe = (() => { try { return window.self !== window.top; } catch { return true; } })();
const isPreviewHost = window.location.hostname.includes('id-preview--') || window.location.hostname.includes('lovableproject.com');

if ('serviceWorker' in navigator && !isInIframe && !isPreviewHost) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/service-worker.js');

      // Check for updates every 60 seconds
      setInterval(() => reg.update(), 60_000);

      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        if (!newSW) return;
        newSW.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingSW(newSW);
          }
        });
      });

      // If a waiting SW already exists on load
      if (reg.waiting && navigator.serviceWorker.controller) {
        setWaitingSW(reg.waiting);
      }

      // Reload when the new SW takes over
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    } catch { /* SW registration failed silently */ }
  });
} else if (isPreviewHost || isInIframe) {
  navigator.serviceWorker?.getRegistrations().then(regs => regs.forEach(r => r.unregister()));
}

createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
