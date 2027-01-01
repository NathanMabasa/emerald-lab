import { PAUSED_FPS } from './comfort.ts';

const SLOW = 1.26, PATIENCE = 70, USUAL_FPS = 60, FASTER = 0.85;

/** Chooses the quality step from the time between pictures and from what the phone's heat and battery allow. Step 0 is the best. */
export class Pace {
  /** The usual time between pictures lately, in thousandths of a second. */
  frame = 1000 / USUAL_FPS;
  adapts = true;
  private readonly last: number;
  private gap = 1000 / USUAL_FPS;
  /** The rate while playing. A pause says nothing about what the phone can manage. */
  private rate = USUAL_FPS;
  /** The step this phone keeps up with by itself, and the one it had before it grew warm. */
  private able = 0;
  private rested = 0;
  private limit = 0;
  /** The best step this visit may use. It is lower after a start that ran out of memory. */
  private start = 0;
  private slow = 0;
  private before = 0;

  constructor(steps: number) { this.last = steps - 1; }

  get step(): number { return Math.max(this.able, this.limit); }

  /** How many usual pictures' worth of time one picture has now. */
  get room(): number { return (this.gap * USUAL_FPS) / 1000; }

  begin(step: number): void { this.start = this.able = this.rested = Math.max(0, Math.min(this.last, step)); this.forget(); }

  /** Holds the drawing to what the phone's heat and battery allow. A calm moment is slower by choice, so like a pause it says nothing about the phone. */
  ease(fps: number, step: number, calm = false): void {
    const gap = 1000 / fps;
    if (gap !== this.gap) { this.gap = this.frame = gap; this.forget(); }
    if (!this.limit && step) this.rested = this.able;
    if (fps !== PAUSED_FPS && !calm) {
      // Fewer pictures leave more time for each one, so a better picture is worth another try.
      if (fps < this.rate) { this.able = this.start; this.adapts = true; }
      this.rate = fps;
    }
    if (step === this.limit) return;
    // What a hot phone could not manage says nothing about the same phone once it is cooler.
    if (step < this.limit) this.able = this.rested;
    this.adapts = true;
    this.limit = step;
    this.forget();
  }

  /** Watches the time between pictures. Short hiccups are ignored; a phone that stays slow gets a lighter picture. */
  saw(took: number): void {
    this.frame += (took - this.frame) * 0.05;
    this.slow = took > this.gap * SLOW ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < PATIENCE || !this.adapts) return;
    this.slow = 0;
    if (!this.before) this.before = this.frame;
    if (this.step < this.last) { this.able = this.step + 1; return; }
    this.adapts = false;
    // A lighter picture that is no faster means something other than the drawing is holding the phone back.
    if (this.frame > this.before * FASTER) this.able = Math.max(1, this.start);
  }

  private forget(): void { this.slow = this.before = 0; }
}
