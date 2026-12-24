import { useEffect, useState } from 'react';
import type { PublicState } from '../../shared/types';
import { colorOf } from '../../shared/cosmetics';
import { sound } from '../lib/audio';
import { getStage } from '../lib/stage';
import { settingsStore } from '../lib/store';

// The server has already scored the game. Only the presentation is delayed.
export const cue = { point: 1.7, count: 2.65, pause: 6.45, reveal: 8.05, wind: 10, jump: 10.72, land: 13.04, end: 14.5 };
export type Shot = { start: number; subject: string; caught: boolean; lit?: string };
export function useVerdict(state: PublicState | null) {
  const round = state?.phase === 'results' && !state.matchOver && (state.result?.imposterIds.length ?? 0) >= 1 ? state.round : 0;
  const [finished, finish] = useState(0);
  const [beat, setBeat] = useState(0);
  const [start, setStart] = useState(0);
  const enabled = !!round && finished !== round && !settingsStore.get().reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const votes = Object.entries(state?.result?.votes ?? {});
  const n = votes.length;
  const caught = !!state?.result?.caught;
  // Normal realistic pace (~0.95s per vote) so players can clearly watch each red/blue light and hear the ballot sound
  const countSpan = Math.max(4.5, n * 0.95);
  const pauseAt = cue.count + countSpan;
  const shift = pauseAt - cue.pause;
  useEffect(() => {
    if (!enabled) { setStart(0); setBeat(0); return; }
    const now = Date.now();
    setStart(now);
    sound.suspense(true);
    const events = [cue.point, ...votes.map((_,i) => cue.count + i * countSpan / Math.max(1, n)),
      pauseAt, cue.reveal + shift, ...(caught ? [cue.wind + shift, cue.jump + shift, cue.land + shift, cue.end + shift] : [cue.wind + shift + .35])];
    let next = 0;
    const timer = setInterval(() => {
      const age = (Date.now()-now)/1000;
      while (next < events.length && age >= events[next]) {
        const t = events[next++];
        setBeat(next);
        if (next === events.length) { finish(round); break; }
        if (t === cue.point) sound.play('snap');
        else if (t < pauseAt) sound.play('ballot');
        else if (t === cue.reveal + shift) { sound.play('sting'); if (!caught) getStage()?.confetti(state?.result?.imposterId); }
        else if (caught && t === cue.wind + shift) sound.play('crank');
        else if (caught && t === cue.jump + shift) sound.play('boing');
        else if (caught && t === cue.land + shift) sound.play('bonk');
      }
    }, 40);
    return () => { clearInterval(timer); sound.suspense(false); };
  }, [enabled, round]);
  const count = Math.min(n,Math.max(0,beat-1));
  return { enabled, start, votes, count, pointed:beat===1, pause:beat===n+2, revealed:beat>=n+3, wind:beat===n+4, flying:beat===n+5, landed:beat>=n+6 };
}
export type VerdictState = ReturnType<typeof useVerdict>;

export function Verdict({s, v}: {s:PublicState;v:VerdictState}) {
  const player = (id:string) => s.players.find(p => p.id===id);
  const name = (id:string) => player(id)?.name ?? 'Player';
  const hue = (id:string) => colorOf(player(id)?.look.color ?? 'sky').hex;
  const result = s.result!;
  const imp = result.imposterIds.map(name).join(' & ');
  const count = v.count > 0 && !v.pause && !v.revealed;
  const title = v.landed ? 'Ouch!' : v.flying ? 'BOING!' : v.wind ? 'Uh-oh…' : v.revealed ? imp+'!' : v.pause ? 'The imposter is…' : count ? 'Counting votes' : v.pointed ? 'Point!' : 'Votes locked';
  const sub = v.landed ? 'Back on Earth' : v.flying ? '' : v.wind ? 'Ready for takeoff?' : v.revealed ? result.caught ? 'Imposter caught' : 'Imposter escaped' : v.pause ? 'Moment of truth' : count ? 'Vote '+v.count+' of '+v.votes.length : 'Game '+s.game;
  return <div data-phase="results" className={'verdict'+(v.revealed?' day':'')+(v.flying?' flying':'')}>
    <div className="verdict-heading" key={title}>
      {sub && <span className="verdict-kicker">{sub}</span>}
      <h1 className={v.revealed?'hot':''}>{title}</h1>
    </div>
    {!v.revealed && !v.pause && v.count > 0 && v.votes[v.count - 1] && (
      <div className="ballot-strip">
        <div className="ballot open latest">
          <span className="slip">
            <span><i style={{ background: '#38b6ff' }} />{name(v.votes[v.count - 1][0])}</span>
            <svg viewBox="0 0 32 22"><path d="M3 11h25m-9-8 9 8-9 8" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5"/></svg>
            <span><i style={{ background: '#ff2e55' }} />{name(v.votes[v.count - 1][1])}</span>
          </span>
        </div>
        <div className="vote-legend"><span><i style={{ background: '#38b6ff' }} />Voted</span><span><i style={{ background: '#ff2e55' }} />Got voted</span></div>
      </div>
    )}
    {v.pause && <div className="pulse-line"><svg viewBox="0 0 260 52"><path d="M2 27h72l10-10 11 20 18-34 18 46 14-31 13 9h99"/></svg></div>}
  </div>;
}
