import { Suspense, lazy, useEffect, useRef, useState } from 'react';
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
          <div className="boot-stage">
            <div className="boot-hi" aria-hidden="true">Hi!</div>
            <div className="boot-shadow" />
            <svg className="boot-guy" viewBox="0 0 72 86" aria-hidden="true">
              <path className="arm-l" d="M12 45c-6 1-8 7-5 11" fill="none" stroke="#2b1b4e" strokeWidth="6.5" strokeLinecap="round" />
              <path className="arm-r" d="M60 44c6-2 10-7 8-12" fill="none" stroke="#2b1b4e" strokeWidth="6.5" strokeLinecap="round" />
              <path className="leg-l" d="M28 69v10" fill="none" stroke="#2b1b4e" strokeWidth="7" strokeLinecap="round" />
              <path className="leg-r" d="M44 69v10" fill="none" stroke="#2b1b4e" strokeWidth="7" strokeLinecap="round" />
              <path d="M36 4c-2-3-6-3-8 0M36 4c3-4 8-3 9 1" fill="none" stroke="#2b1b4e" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M36 6C16 6 8 22 8 42v12c0 13 10 20 28 20s28-7 28-20V42C64 22 56 6 36 6z" fill="#3ddc97" stroke="#2b1b4e" strokeWidth="5.5" />
              <ellipse cx="36" cy="39" rx="18" ry="15" fill="#fff7e8" stroke="#2b1b4e" strokeWidth="4" />
              <circle cx="29.5" cy="37.5" r="3.6" fill="#2b1b4e" /><circle cx="42.5" cy="37.5" r="3.6" fill="#2b1b4e" />
              <path d="M29.5 45.5q6.5 5.5 13 0" fill="none" stroke="#2b1b4e" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
          </div>
          <div className="boot-logo"><span className="t1">IMPOSTER</span><span className="t2">GUYS</span></div>
          <div className="boot-dots" aria-hidden="true"><i /><i /><i /></div>
        </div>
      )}
      <Toasts />
    </>
  );
}
