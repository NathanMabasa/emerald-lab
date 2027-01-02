/** Brings the game's sound back after the phone was locked, a call came in or another app took the speaker. */
type Context = Pick<AudioContext, 'state' | 'currentTime' | 'suspend' | 'resume'>;

// iOS can hand the speaker back a few seconds after the screen is on again.
const TRIES = 12, WAIT_MS = 400;

export class Sound {
  private waking = false;
  private readonly context: () => Context | undefined;
  private readonly away: () => boolean;
  private readonly wait: (ms: number) => Promise<void>;
  constructor(context: () => Context | undefined, away: () => boolean, wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); })) {
    this.context = context;
    this.away = away;
    this.wait = wait;
  }

  get silent(): boolean { const c = this.context(); return c !== undefined && c.state !== 'running' && c.state !== 'closed'; }

  /** A promise from iOS may never settle here, so each try looks at what the sound really does and never waits for one. */
  async wake(): Promise<void> {
    if (this.waking) return;
    this.waking = true;
    try {
      for (let i = 0; i < TRIES && !this.away(); i++) {
        const c = this.context();
        if (!c || c.state === 'closed') return;
        const from = c.currentTime;
        if (c.state !== 'running') c.resume().catch(() => undefined);
        await this.wait(WAIT_MS);
        if (this.away()) return;
        if (c.state !== 'running') continue;
        if (c.currentTime > from) return;
        // It can claim to play while its clock stands still. Only stopping it first gets it going.
        c.suspend().then(() => c.resume()).catch(() => undefined);
        await this.wait(WAIT_MS);
      }
    } finally { this.waking = false; }
  }
}
