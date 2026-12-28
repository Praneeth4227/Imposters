import { useEffect, useMemo, useRef, useState } from 'react';
import type { Look } from '../../shared/types';
import { Btn, Icon, Logo, click, toggleCamera } from '../components/ui';
import { faceStore } from '../lib/face';
import { navigate } from '../lib/router';
import { getStage, useScene } from '../lib/stage';
import { profileStore, useStore } from '../lib/store';
import type { SceneSpec } from '../three/Stage';

const CREW: { look: Look; anim: 'wave' | 'dance' | 'think' | 'sus' }[] = [
  { look: { color: 'sky', pattern: 'stripes', hat: 'propeller', acc: 'none', face: 'classic' }, anim: 'wave' },
  { look: { color: 'lemon', pattern: 'overalls', hat: 'headphones', acc: 'none', face: 'classic' }, anim: 'dance' },
  { look: { color: 'mint', pattern: 'dots', hat: 'chef', acc: 'scarf', face: 'sleepy' }, anim: 'think' },
  { look: { color: 'grape', pattern: 'zigzag', hat: 'tophat', acc: 'bowtie', face: 'classic' }, anim: 'sus' },
];

export function Home() {
  const profile = useStore(profileStore);
  const face = useStore(faceStore);
  const camOn = face.state === 'on';
  const faceLabel = face.state === 'starting' ? 'Starting camera…'
    : !camOn ? 'Put MY face on a Guy'
    : face.loading ? 'Loading face tracking…'
    : face.mode === 'basic' ? 'Basic camera · Centre your face'
    : face.tracking ? 'Your face is live!' : 'Centre your face in view';

  // Phones: fit the 3D crew into the free space between the title and the buttons,
  // whatever the screen (or in-app browser) height is.
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ top: number; bottom: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const a = top.current?.getBoundingClientRect();
      const b = bottom.current?.getBoundingClientRect();
      if (innerWidth > 760 || !a || !b || !b.top) { setFit(null); return; }
      const r = (v: number) => Math.round((v / innerHeight) * 1000) / 1000;
      const next = { top: r(a.bottom + 6), bottom: r(b.top - 16) };
      setFit((f) => (f && f.top === next.top && f.bottom === next.bottom ? f : next));
    };
    // re-measure whenever anything moves: first layout, web fonts arriving, rotation, browser bars
    measure();
    const ro = new ResizeObserver(measure);
    if (top.current) ro.observe(top.current);
    if (bottom.current) ro.observe(bottom.current);
    ro.observe(document.documentElement);
    void document.fonts?.ready.then(measure);
    const t = [setTimeout(measure, 400), setTimeout(measure, 1500)];
    addEventListener('resize', measure);
    return () => { t.forEach(clearTimeout); ro.disconnect(); removeEventListener('resize', measure); };
  }, []);

  const scene = useMemo<SceneSpec>(() => ({
    mode: 'home',
    // phones: the crew fills exactly the strip between the title and the buttons
    frame: { wide: [0.735, 0.57], tall: [0.5, fit ? fit.top + (fit.bottom - fit.top) * 0.54 : 0.47] },
    box: fit ?? undefined,
    actors: [
      { id: 'me', look: profile.look, face: camOn ? 'local' : null, anim: camOn ? 'wave' : 'idle' },
      ...CREW.filter(c => c.look.color !== profile.look.color).slice(0, 2).map((c, i) => ({ id: `home${i}`, look: c.look, anim: c.anim })),
    ],
  }), [profile.look, camOn, fit]);
  useScene(scene);

  return (
    <div className="home">
      <div className="hero">
        <div className="logo-wrap" ref={top}>
          <h1 style={{ lineHeight: 0 }}><Logo /></h1>
          <p className="tagline">LOOK CUTE. BLUFF SMART. DON'T GET CAUGHT.</p>
        </div>
        <div className="bottom col" style={{ gap: 14 }} ref={bottom}>
          <button className="trick pe" onClick={() => { click(); getStage()?.react('me', 'spin', .83); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 1Q11 10 20 11Q11 12 10 21Q9 12 0 11Q9 10 10 1M20 14L21 18L25 19L21 20L20 24L19 20L15 19L19 18Z"/></svg>
            Try a spin
          </button>
          <div className="cta">
            <Btn color="pink" size="big" id="play-online" onClick={() => navigate('/play/online')}>{Icon.globe} Play Online</Btn>
            <Btn color="yellow" size="big" id="play-offline" onClick={() => navigate('/play/offline')}>{Icon.phone} Play Offline</Btn>
          </div>
          <div style={{ textAlign: 'center' }}>
            <Btn size="small" onClick={() => navigate('/play/online?solo=1')}>🤖 Play solo with AI Bots</Btn>
          </div>
        </div>
      </div>
      <div />
      <div className="face-demo pe">
        <Btn color={camOn ? 'mint' : 'purple'} id="try-face" onClick={() => void toggleCamera(!camOn && face.state !== 'starting')} aria-pressed={camOn || face.state === 'starting'}>
          {camOn ? Icon.cam : Icon.camOff}
          <span aria-live="polite">{faceLabel}</span>
        </Btn>
      </div>
      <footer className="home-legal pe" aria-label="Legal">
        <a href="/privacy" onClick={(e) => { e.preventDefault(); click(); navigate('/privacy'); }}>Privacy</a>
        <span aria-hidden="true">·</span>
        <a href="/terms" onClick={(e) => { e.preventDefault(); click(); navigate('/terms'); }}>Terms</a>
        <span aria-hidden="true">·</span>
        <a href="/how" onClick={(e) => { e.preventDefault(); click(); navigate('/how'); }}>Rules</a>
      </footer>
    </div>
  );
}
