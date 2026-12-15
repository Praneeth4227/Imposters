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
  const round = state?.phase === 'results' && !state.matchOver && state.result?.imposterIds.length === 1 ? state.round : 0;
  const [finished, finish] = useState(0);
  const [beat, setBeat] = useState(0);
  const [start, setStart] = useState(0);
  const enabled = !!round && finished !== round && !settingsStore.get().reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const votes = Object.entries(state?.result?.votes ?? {});
  const n = votes.length;
  const caught = !!state?.result?.caught;
  useEffect(() => {
    if (!enabled) { setStart(0); setBeat(0); return; }
    const now = Date.now();
    setStart(now);
    sound.suspense(true);
    const events = [cue.point, ...votes.map((_,i) => cue.count + i * (cue.pause - cue.count) / n),
      cue.pause, cue.reveal, ...(caught ? [cue.wind, cue.jump, cue.land, cue.end] : [cue.wind+.35])];
    let next = 0;
    const timer = setInterval(() => {
      const age = (Date.now()-now)/1000;
      while (next < events.length && age >= events[next]) {
        const t = events[next++];
        setBeat(next);
        if (next === events.length) { finish(round); break; }
        if (t === cue.point) sound.play('snap');
        else if (t < cue.pause) sound.play('ballot');
        else if (t === cue.reveal) { sound.play('sting'); if (!caught) getStage()?.confetti(state?.result?.imposterId); }
        else if (caught && t === cue.wind) sound.play('crank');
        else if (caught && t === cue.jump) sound.play('boing');
        else if (caught && t === cue.land) sound.play('bonk');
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
  const imp = name(result.imposterId);
  const count = v.count > 0 && !v.pause && !v.revealed;
  const title = v.landed ? 'Ouch!' : v.flying ? 'BOING!' : v.wind ? 'Uh-oh…' : v.revealed ? imp+'!' : v.pause ? 'The imposter is…' : count ? 'Counting votes' : v.pointed ? 'Point!' : 'Votes locked';
  const sub = v.landed ? 'Back on Earth' : v.flying ? '' : v.wind ? 'Ready for takeoff?' : v.revealed ? result.caught ? 'Imposter caught' : 'Imposter escaped' : v.pause ? 'Moment of truth' : count ? 'Vote '+v.count+' of '+v.votes.length : 'Game '+s.game;
  return <div data-phase="results" className={'verdict'+(v.revealed?' day':'')+(v.flying?' flying':'')}>
    <div className="verdict-heading" key={title}>
      {sub && <span className="verdict-kicker">{sub}</span>}
      <h1 className={v.revealed?'hot':''}>{title}</h1>
    </div>
    {!v.revealed && !v.pause && <div className="ballot-strip">
      {v.votes.map(([from,to],i) => <div className={'ballot'+(i < v.count ? ' open':'')+(i===v.count-1?' latest':'')} key={from}>
       {i<v.count ? <span className="slip">
        <span><i style={{background:hue(from)}}/>{name(from)}</span>
        <svg viewBox="0 0 32 22"><path d="M3 11h25m-9-8 9 8-9 8" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5"/></svg>
        <span><i style={{background:hue(to)}}/>{name(to)}</span>
       </span> : <svg className="sealed" viewBox="0 0 48 34" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"><rect x="2" y="2" width="44" height="30" rx="6"/><path d="M3 5l21 15 21-15"/><circle cx="24" cy="19" r="6" fill="#ffba36" stroke="#2c1c50"/></svg>}
      </div>)}
    </div>}
    {v.pause && <div className="pulse-line"><svg viewBox="0 0 260 52"><path d="M2 27h72l10-10 11 20 18-34 18 46 14-31 13 9h99"/></svg></div>}
  </div>;
}
