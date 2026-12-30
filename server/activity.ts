import type pg from 'pg';

type Start = { day: string; mode: string; time: number };

/** Best-effort daily totals. Never delay gameplay or persist a room/player identifier. */
export class Activity {
  private active = new WeakMap<object, Start>();
  constructor(private pool: pg.Pool) {}

  start(room: { isPublic: boolean }, players: readonly { isBot?: boolean }[]) {
    const humans = players.filter(p => !p.isBot).length;
    const mode = room.isPublic ? 'public' : humans === 1 ? 'solo' : 'private';
    const event = { mode, day: new Date().toISOString().slice(0, 10), time: Date.now() };
    this.active.set(room, event);
    return this.record(event, 1, humans, players.length - humans, 0);
  }

  finish(room: object) {
    const event = this.active.get(room);
    if (!event) return;
    this.active.delete(room);
    return this.record(event, 0, 0, 0, Math.max(0, Math.round((Date.now() - event.time) / 1000)));
  }

  private async record(event: Start, start: number, humans: number, bots: number, seconds: number) {
    try {
      await this.pool.query(`
        INSERT INTO daily_game_activity AS a
          (day, mode, started, completed, human_seats, bot_seats, completed_seconds)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (day, mode) DO UPDATE SET
          started = a.started + excluded.started,
          completed = a.completed + excluded.completed,
          human_seats = a.human_seats + excluded.human_seats,
          bot_seats = a.bot_seats + excluded.bot_seats,
          completed_seconds = a.completed_seconds + excluded.completed_seconds
      `, [event.day, event.mode, start, 1 - start, humans, bots, seconds]);
    } catch {
      console.warn('Game activity could not be counted');
    }
  }
}
