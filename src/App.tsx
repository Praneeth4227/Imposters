import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { Nav, Toasts } from './components/ui';
import { sound } from './lib/audio';
import { useRoute } from './lib/router';
import { setStage } from './lib/stage';
import { Home } from './pages/Home';
import { HowTo, Leaderboard, NotFoundPage, PrivacyPage, ProfilePage, SettingsPage, TermsPage } from './pages/Info';
import { Offline } from './pages/Offline';
import { OnlineSetup, PlayMenu } from './pages/Play';
import { Room } from './pages/Room';
import type { Stage } from './three/Stage';

// the 3D engine and the character editor load in the background, so the menus appear straight away
const Characters = lazy(() => import('./pages/Characters').then((m) => ({ default: m.Characters })));

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState(true);
  const [stageReady, setStageReady] = useState(false);
  const [bootGone, setBootGone] = useState(false);
  const { path } = useRoute();
  useEffect(() => {
    if (!stageReady) return;
    const t = setTimeout(() => setBootGone(true), 420);
    return () => clearTimeout(t);
  }, [stageReady]);
  // a clear title for each screen (browser tabs, bookmarks, search results)
  useEffect(() => {
    const t: Record<string, string> = {
      '/how': 'How to play Imposter Guys – rules of the imposter word game',
      '/play': 'Play Imposter Guys – online or pass-the-phone',
      '/play/online': 'Play Online – Imposter Guys',
      '/play/offline': 'Play Offline – Imposter Guys',
      '/characters': 'Customise your Guy – Imposter Guys',
      '/leaderboard': 'Leaderboard – Imposter Guys',
      '/profile': 'Profile – Imposter Guys',
      '/settings': 'Settings – Imposter Guys',
      '/privacy': 'Privacy Policy – Imposter Guys',
      '/terms': 'Terms of Use – Imposter Guys',
    };
    document.title = t[path] ?? (path.startsWith('/room/') ? 'Game room – Imposter Guys' : path === '/' ? 'Imposter Guys – Free Online Imposter Word Game to Play with Friends' : 'Page not found – Imposter Guys');
  }, [path]);

  useEffect(() => {
    let stage: Stage | null = null;
    let gone = false;
    void import('./three/Stage').then(({ Stage }) => {
      if (gone || !canvas.current || !labels.current) return;
      try {
        stage = new Stage(canvas.current, labels.current);
        stage.onBoing = () => sound.play('pop');
        setStage(stage);
        canvas.current.classList.add('ready');
        setStageReady(true);
      } catch (e) {
        console.error('WebGL unavailable', e);
        setWebgl(false);
        setStageReady(true);
      }
    }).catch(() => { setWebgl(false); setStageReady(true); });
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { gone = true; setStage(null); stage?.dispose(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  const inGame = path.startsWith('/room/') || path === '/play/offline';
  let page;
  if (path === '/') page = <Home />;
  else if (path === '/play') page = <PlayMenu />;
  else if (path === '/play/online') page = <OnlineSetup />;
  else if (path === '/play/offline') page = <Offline />;
  else if (path.startsWith('/room/')) page = <Room code={path.split('/')[2].toUpperCase()} />;
  else if (path === '/characters') page = <Characters />;
  else if (path === '/how') page = <HowTo />;
  else if (path === '/leaderboard') page = <Leaderboard />;
  else if (path === '/profile') page = <ProfilePage />;
  else if (path === '/settings') page = <SettingsPage />;
  else if (path === '/privacy') page = <PrivacyPage />;
  else if (path === '/terms') page = <TermsPage />;
  else page = <NotFoundPage />;

  return (
    <>
      {webgl ? <canvas id="stage" ref={canvas} tabIndex={-1} aria-hidden /> : <div className="no-webgl" />}
      <div id="stage-labels" ref={labels} />
      <div className="app" style={{ opacity: stageReady ? 1 : 0, transition: 'opacity .35s ease' }}>
        {!inGame && <Nav />}
        <main className="page" key={path} style={{ display: 'flex' }}><Suspense fallback={<div className="split" style={{ justifyContent: 'center' }}><div className="spinner" /></div>}>{page}</Suspense></main>
      </div>
      {!bootGone && (
        <div className={`boot${stageReady ? ' landing' : ''}`} role="status" aria-label="Loading">
          <div className="boot-logo" aria-hidden="true">
            <span className="t1">IMP<svg className="boot-bean" viewBox="0 0 72 82"><path d="M36 4C16 4 6 20 6 42v14c0 14 11 22 30 22s30-8 30-22V42C66 20 56 4 36 4z" fill="#ff4f9a" stroke="#2b1b4e" strokeWidth="7" /><ellipse cx="36" cy="40" rx="19" ry="17" fill="#fff7e8" stroke="#2b1b4e" strokeWidth="5" /><circle cx="29" cy="38" r="4" fill="#2b1b4e" /><circle cx="43" cy="38" r="4" fill="#2b1b4e" /><path d="M29 47q7 6 14 0" fill="none" stroke="#2b1b4e" strokeWidth="4" strokeLinecap="round" /></svg>STER</span>
            <span className="t2">GUYS</span>
          </div>
          <div className="boot-dots" aria-hidden="true"><i /><i /><i /></div>
        </div>
      )}
      <Toasts />
      <Analytics />
    </>
  );
}
