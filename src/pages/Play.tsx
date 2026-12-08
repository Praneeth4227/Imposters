import { useEffect, useMemo, useState } from 'react';
import { colorOf } from '../../shared/cosmetics';
import { Btn, ColorDot, ConnectWait, Icon, Toggle, click, toggleCamera } from '../components/ui';
import { faceCam, faceStore } from '../lib/face';
import { mic } from '../lib/voice';
import { apiUrl, net, netStore, savedRoomCode } from '../lib/net';
import { navigate, useRoute } from '../lib/router';
import { useScene } from '../lib/stage';
import { profileStore, settingsStore, useStore } from '../lib/store';
import type { SceneSpec } from '../three/Stage';
import type { PublicRoomInfo } from '../../shared/types';

const AMBIENT_CAST: SceneSpec['actors'] = [
  { id: 'amb0', look: { color: 'tangerine', pattern: 'belly', hat: 'sprout', acc: 'backpack', face: 'classic' }, anim: 'dance' },
  { id: 'amb1', look: { color: 'lagoon', pattern: 'stripes', hat: 'headphones', acc: 'none', face: 'cheeky' }, anim: 'wave' },
  { id: 'amb2', look: { color: 'cherry', pattern: 'dots', hat: 'flower', acc: 'scarf', face: 'sleepy' }, anim: 'think' },
  { id: 'amb3', look: { color: 'cream', pattern: 'overalls', hat: 'party', acc: 'balloon', face: 'classic' }, anim: 'celebrate' },
];
export const AMBIENT: SceneSpec = { mode: 'ambient', actors: AMBIENT_CAST };

export function PlayMenu() {
  useScene(AMBIENT);
  const resume = savedRoomCode();
  return (
    <div className="mode-cards">
      <button className="panel mode-card" id="mode-online" onClick={() => { click(); navigate('/play/online'); }}>
        <span className="ico" style={{ background: 'var(--pink)', color: '#fff' }}>{Icon.globe}</span>
        <span className="col" style={{ gap: 6 }}>
          <h2>Play Online</h2>
          <span className="muted">Create a room, share the code, and bluff your friends from anywhere — with your live face on your Guy.</span>
          <span className="row wrap more"><span className="chip">3–15 players</span><span className="chip">Room codes</span><span className="chip">Live faces</span></span>
        </span>
      </button>
      <button className="panel mode-card" id="mode-offline" onClick={() => { click(); navigate('/play/offline'); }}>
        <span className="ico" style={{ background: 'var(--yellow)' }}>{Icon.phone}</span>
        <span className="col" style={{ gap: 6 }}>
          <h2>Play Offline</h2>
          <span className="muted">One device, everyone in the same room. Pass it round, peek at your secret role, then talk it out.</span>
          <span className="row wrap more"><span className="chip">Pass the device</span><span className="chip">No internet</span><span className="chip">No camera needed</span></span>
        </span>
      </button>
      {resume && (
        <div style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
          <Btn color="mint" onClick={() => navigate(`/room/${resume}`)}>Rejoin room {resume}</Btn>
        </div>
      )}
    </div>
  );
}

type View = 'home' | 'join' | 'browse';

export function OnlineSetup() {
  const { query } = useRoute();
  const profile = useStore(profileStore);
  const face = useStore(faceStore);
  const netState = useStore(netStore);
  const [view, setView] = useState<View>(query.get('join') ? 'join' : 'home');
  const [code, setCode] = useState((query.get('join') ?? '').toUpperCase().slice(0, 5));
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [busy, setBusy] = useState(false);
  /** the server says public play (Play Now, public rooms) is open */
  const [publicOn, setPublicOn] = useState(false);
  const [rooms, setRooms] = useState<PublicRoomInfo[] | null>(null);
  const camOn = face.state === 'on';
  useEffect(() => {
    let live = true;
    fetch(apiUrl('/api/health'), { cache: 'no-store' }).then((r) => r.json()).then((b) => { if (live) setPublicOn(b?.matchmaking === true); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // the public room list refreshes every few seconds while it is open
  useEffect(() => {
    if (view !== 'browse') return;
    let live = true;
    const load = () => fetch(apiUrl('/api/rooms'), { cache: 'no-store' }).then((r) => r.json())
      .then((b: { rooms?: PublicRoomInfo[] }) => { if (live) setRooms(b.rooms ?? []); }).catch(() => { if (live) setRooms((r) => r ?? []); });
    void load();
    const t = setInterval(load, 3000);
    return () => { live = false; clearInterval(t); };
  }, [view]);
  const c = colorOf(profile.look.color);

  const scene = useMemo<SceneSpec>(() => ({
    mode: 'solo', frame: { wide: [0.68, 0.52], tall: [0.5, 0.27] },
    actors: [{ id: 'me', look: profile.look, face: camOn ? 'local' : null, anim: 'idle' }],
  }), [profile.look, camOn]);
  useScene(scene);

  // once the server lets us in, move to the room
  useEffect(() => {
    if (!busy) return;
    if (netState.status === 'online' && netState.state) {
      settingsStore.set({ ...settingsStore.get(), camAuto: camOn });
      navigate(`/room/${netState.state.code}`);
    }
    if (netState.status === 'error') setBusy(false);
  }, [netState, busy, camOn]);

  const nameOk = profile.name.trim().length >= 1;
  /** rooms with strangers start with camera and mic off, even if the preview here was on */
  const strangersSafe = () => { faceCam.stop(); mic.stop(); };
  const create = () => {
    if (!nameOk || busy) return;
    const listed = publicOn && visibility === 'public';
    if (listed) strangersSafe();
    setBusy(true);
    net.connect('create', undefined, { listed });
  };
  const join = (roomCode: string, fromList = false) => {
    if (!nameOk || busy || roomCode.length !== 5) return;
    click();
    if (fromList) strangersSafe();
    setBusy(true);
    net.connect('join', roomCode);
  };
  const queue = () => {
    if (!nameOk || busy) return; // a second click while waiting does nothing (the server also keeps one entry per tab)
    click();
    strangersSafe();
    setBusy(true);
    net.connect('queue');
  };
  const cancelQueue = () => { click(); net.leave(); setBusy(false); };
  // leaving the page (tab closed, back button, another page) while waiting cancels at once;
  // without this the server only notices at its next heartbeat (about 10-20 s behind a proxy)
  useEffect(() => {
    const bail = () => { if (netStore.get().status === 'queued') net.leave(); };
    window.addEventListener('pagehide', bail);
    return () => { window.removeEventListener('pagehide', bail); bail(); };
  }, []);
  const waiting = busy && netState.status === 'queued';
  const back = () => { click(); if (waiting) cancelQueue(); setView('home'); };

  return (
    <div className="split">
      <form className="panel glass side col play-panel" onSubmit={(e) => { e.preventDefault(); if (view === 'join') join(code); else if (view === 'home') create(); }}>
        <div className="row">
          {view !== 'home' && <button type="button" className="icon-btn small" aria-label="Back" onClick={back}>←</button>}
          <h2 className="grow">{view === 'browse' ? 'Public rooms' : view === 'join' ? 'Join a room' : 'Play Online'}</h2>
        </div>

        {view === 'home' && (
          <>
            <div className="name-row">
              <button type="button" className="me-dot" style={{ background: c.hex }} aria-label="Customise your Guy" onClick={() => navigate('/characters?back=online')} />
              <input className="text" id="name" maxLength={14} value={profile.name} placeholder="Your name" aria-label="Display name" autoComplete="nickname"
                onChange={(e) => profileStore.set({ ...profile, name: e.target.value.slice(0, 14) })} />
              <Btn size="small" onClick={() => navigate('/characters?back=online')}>Style</Btn>
            </div>

            {publicOn && (
              <Btn color="mint" size="big" block id="play-now" disabled={busy || !nameOk} onClick={() => { click(); setView('browse'); }}>
                Play Now<span className="sub">join a public room</span>
              </Btn>
            )}

            <div className="or">{publicOn ? 'or make your own' : 'with your friends'}</div>
            {publicOn && (
              <div className="tabs vis" role="radiogroup" aria-label="Room type">
                <button type="button" role="radio" aria-checked={visibility === 'private'} className={visibility === 'private' ? 'on' : ''} id="vis-private" onClick={() => { click(); setVisibility('private'); }}>🔒 Private</button>
                <button type="button" role="radio" aria-checked={visibility === 'public'} className={visibility === 'public' ? 'on' : ''} id="vis-public" onClick={() => { click(); setVisibility('public'); }}>🌍 Public</button>
              </div>
            )}
            <div className="two-btns">
              <Btn color="pink" type="submit" id="go" disabled={busy || !nameOk}>{busy ? 'Creating…' : 'Create room'}</Btn>
              <Btn id="tab-join" onClick={() => { click(); setView('join'); }}>Join with code</Btn>
            </div>
            {publicOn && <p className="muted fine center">{visibility === 'public' ? 'Public: anyone can join from Play Now. Camera and mic start off.' : 'Private: only people with your room code can join.'}</p>}

            <div className="mini-row">
              <span>📷 Live face {camOn ? 'on' : 'off'}</span>
              <Toggle on={face.state === 'on' || face.state === 'starting'} onChange={(v) => void toggleCamera(v)} label="Live face camera" />
            </div>
          </>
        )}

        {view === 'join' && (
          <>
            <div className="name-row">
              <span className="me-dot" style={{ background: c.hex }} aria-hidden />
              <input className="text" id="name" maxLength={14} value={profile.name} placeholder="Your name" aria-label="Display name" autoComplete="nickname"
                onChange={(e) => profileStore.set({ ...profile, name: e.target.value.slice(0, 14) })} />
            </div>
            <input className="text code" id="code" value={code} maxLength={5} placeholder="ABCDE" aria-label="Room code" autoCapitalize="characters" autoComplete="off" spellCheck={false} autoFocus={!code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5))} />
            <Btn color="pink" size="big" block type="submit" id="go" disabled={busy || !nameOk || code.length !== 5}>{busy ? 'Joining…' : 'Join room'}</Btn>
          </>
        )}

        {view === 'browse' && (
          <>
            {waiting ? (
              <div className="chip" role="status" data-testid="queue-status" style={{ whiteSpace: 'normal', borderRadius: 14 }}>
                Finding players… {netState.queue?.waiting ?? 1} of {netState.queue?.size ?? '?'} ready.
              </div>
            ) : null}
            <div className="room-list" data-testid="room-list">
              {rooms === null && <div className="muted center">Loading rooms…</div>}
              {rooms?.length === 0 && <div className="muted center empty-rooms">No public rooms right now.<br />Start one and others can join!</div>}
              {rooms?.map((r) => (
                <div className="room-row" key={r.code}>
                  <ColorDot hex={colorOf(r.color).hex} />
                  <div className="grow">
                    <b>{r.host}’s room</b>
                    <small>{r.players}/{r.max} players · {r.status === 'lobby' ? 'waiting to start' : 'game on, you’ll join the next one'}</small>
                  </div>
                  <Btn size="small" color={r.status === 'lobby' ? 'mint' : undefined} disabled={busy || r.players >= r.max} onClick={() => join(r.code, true)}>Join</Btn>
                </div>
              ))}
            </div>
            <div className="two-btns">
              {waiting
                ? <Btn id="cancel-queue" onClick={cancelQueue}>Cancel</Btn>
                : <Btn color="mint" id="quick-match" disabled={busy || !nameOk} onClick={queue}>Quick match</Btn>}
              <Btn color="pink" id="create-public" disabled={busy || !nameOk} onClick={() => { click(); setVisibility('public'); setView('home'); }}>Create public room</Btn>
            </div>
            <p className="muted fine center">Quick match puts you with the next players who press it.</p>
          </>
        )}

        {busy && netState.status !== 'error' && !waiting && <div className="muted center"><ConnectWait text="" /></div>}
        {netState.status === 'error' && <div className="chip pink" role="alert" style={{ whiteSpace: 'normal', borderRadius: 14 }}>{netState.error}</div>}
      </form>
    </div>
  );
}
