/** On-screen controls. Thumbs slide, so a finger belongs to the zone it landed in and picks a button by where it is now. */
export type TouchButton = 'A' | 'B' | 'Start' | 'Select' | 'Up' | 'Down' | 'Left' | 'Right';
type Zone = 'steer' | 'act' | TouchButton;
interface Finger { zone: Zone; button: TouchButton | null }

const WAYS = new Set<TouchButton>(['Up', 'Down', 'Left', 'Right']);
// The game reads its buttons once a frame, so a tap shorter than this could fall between two looks and be lost.
const SHORTEST = 60;
// How much further a thumb must lean the other way before the hero turns, so walking does not flicker near a diagonal.
const LEAN = 1.3, STILL = 0.12, FAR = 0.36;

export class TouchPad {
  readonly held = new Set<TouchButton>();
  private readonly fingers = new Map<number, Finger>();
  private readonly since = new Map<TouchButton, number>();
  private readonly root: HTMLElement;
  private readonly changed: () => void;
  /** Whether the thumb is pushed out to the edge of the cross, which means run. */
  far = false;
  private timer = 0;

  constructor(root: HTMLElement, changed: () => void) {
    this.root = root;
    this.changed = changed;
    root.addEventListener('pointerdown', (e) => {
      const zone = (e.target as Element).closest<HTMLElement>('[data-zone]')?.dataset.zone as Zone | undefined;
      if (!zone || e.button > 0) return;
      e.preventDefault();
      if (e.pointerType === 'mouse') root.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { zone, button: null });
      this.move(e);
    });
    root.addEventListener('pointermove', (e) => { if (this.fingers.has(e.pointerId)) this.move(e); });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) root.addEventListener(end, (e) => { if (this.fingers.delete(e.pointerId)) this.sync(); });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  clear(): void {
    clearTimeout(this.timer);
    this.fingers.clear();
    this.far = false;
    this.held.clear();
    this.show();
    this.changed();
  }

  private move(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (!finger) return;
    finger.button = finger.zone === 'steer' ? this.way(e, finger.button) : finger.zone === 'act' ? this.nearest(e) : finger.zone;
    this.sync();
  }

  private way(e: PointerEvent, now: TouchButton | null): TouchButton | null {
    const box = this.part('cross').getBoundingClientRect(), x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2;
    this.far = Math.hypot(x, y) > box.width * FAR;
    if (Math.hypot(x, y) < box.width * STILL) return null;
    const flat = now === 'Left' || now === 'Right' ? LEAN : now ? 1 / LEAN : 1;
    return Math.abs(x) * flat > Math.abs(y) ? (x < 0 ? 'Left' : 'Right') : y < 0 ? 'Up' : 'Down';
  }

  private nearest(e: PointerEvent): TouchButton {
    const far = (b: TouchButton) => { const box = this.part(b).getBoundingClientRect(); return Math.hypot(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2); };
    return far('A') <= far('B') ? 'A' : 'B';
  }

  private part(name: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(`[data-part-of-pad="${name}"]`);
    if (!el) throw new Error(`Missing ${name} on the touch pad`);
    return el;
  }

  private sync(): void {
    clearTimeout(this.timer);
    if (![...this.fingers.values()].some((f) => f.zone === 'steer')) this.far = false;
    const now = performance.now(), wanted = new Set([...this.fingers.values()].flatMap(({ button }) => button ?? []));
    const steering = [...wanted].some((b) => WAYS.has(b));
    let wait = 0;
    for (const b of wanted) if (!this.held.has(b)) { this.held.add(b); this.since.set(b, now); }
    for (const b of this.held) {
      if (wanted.has(b)) continue;
      const left = SHORTEST - (now - (this.since.get(b) ?? 0));
      if (left > 0 && !(steering && WAYS.has(b))) wait = Math.max(wait, left);
      else this.held.delete(b);
    }
    if (wait) this.timer = window.setTimeout(() => this.sync(), wait);
    this.show();
    this.changed();
  }

  private show(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-lights]')) el.toggleAttribute('data-held', this.held.has(el.dataset.lights as TouchButton));
    this.part('cross').dataset.way = ([...this.held].find((b) => WAYS.has(b)) ?? '').toLowerCase();
  }
}
