import '@fontsource/titan-one';
import '@fontsource-variable/nunito';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { wakeServer } from './lib/net';
import './styles.css';

wakeServer(); // start waking a sleeping free server right away, in parallel with everything else
createRoot(document.getElementById('root')!).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').then((r) => r.update()).catch(() => {}); });
  // when a newer version of the game replaces an older one, switch to it straight away (once).
  // On a first visit there is no older version, so never reload then (it would undo what the player just tapped).
  const hadOlderVersion = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadOlderVersion || !navigator.serviceWorker.controller) return;
    reloaded = true;
    if (!location.pathname.startsWith('/room/')) location.reload();
  });
}
