import { Friend, type Place, readPlace } from './friend';

/** Talks to the app, which connects both players through Apple's Game Center. */
type News = { t: 'in' } | { t: 'asking' } | { t: 'out'; why: string } | { t: 'trouble'; why: string } | { t: 'here' } | { t: 'left' } | { t: 'said'; text: string };
type Ask = { do: 'join' | 'leave' } | { do: 'say'; text: string; sure: boolean };
interface Bridge { postMessage: (ask: Ask) => void }
declare global { interface Window { webkit?: { messageHandlers?: { online?: Bridge } }; emeraldOnline?: (news: News) => void } }

/** A place is sent again this often, in case one went missing on the way. */
const REPEAT_MS = 1000, QUIET_MS = 8000;

export class Online {
  friend: Friend | null = null;
  on = false;
  /** Called when Apple's own sign-in screen opens. */
  signingIn: (() => void) | null = null;
  private sent = '';
  private sentAt = -Infinity;
  private heardAt = 0;
  private together = false;
  private greeted = '';
  private waiting: ((problem: string | null) => void) | null = null;

  private readonly tell: (text: string) => void;

  constructor(tell: (text: string) => void) {
    this.tell = tell;
    window.emeraldOnline = (news) => this.hear(news);
  }

  private get bridge(): Bridge | undefined { return window.webkit?.messageHandlers?.online; }

  /** Signs in and starts looking for the other player. Resolves with what went wrong, or null. */
  join(): Promise<string | null> {
    if (!this.bridge) return Promise.resolve('Online works in the iPhone and Mac app.');
    this.waiting?.('');
    return new Promise((done) => { this.waiting = done; this.bridge?.postMessage({ do: 'join' }); });
  }

  leave(): void {
    this.waiting?.('');
    this.waiting = null;
    this.bridge?.postMessage({ do: 'leave' });
    this.on = this.together = false;
    this.friend = null;
    this.sent = this.greeted = '';
  }

  /** Called every frame while playing online. */
  share(place: Place | null, now: number): void {
    if (!this.on || !this.together) return;
    if (this.friend && now - this.heardAt > QUIET_MS) this.friend = null;
    // In a battle or a menu they are still standing where they were.
    const text = place ? JSON.stringify(place) : this.sent, changed = text !== this.sent;
    if (!text || (!changed && now - this.sentAt < REPEAT_MS)) return;
    this.bridge?.postMessage({ do: 'say', text, sure: false });
    this.sent = text;
    this.sentAt = now;
  }

  private hear(news: News): void {
    // An answer to a join the player has since cancelled.
    if (!this.waiting && !this.on) return;
    if (news.t === 'asking') this.signingIn?.();
    if (news.t === 'in') { this.on = true; this.waiting?.(null); this.waiting = null; }
    if (news.t === 'out') {
      const asked = this.waiting;
      this.waiting = null;
      if (asked) asked(news.why); else if (this.on) this.tell(news.why);
      this.on = this.together = false;
      this.friend = null;
    }
    if (news.t === 'trouble' && this.on) this.tell(`Game Center cannot look for the other player: ${news.why} Still trying.`);
    if (news.t === 'here') { this.together = true; this.sentAt = -Infinity; }
    if (news.t === 'left') {
      if (this.greeted) this.tell(`${this.greeted} went offline.`);
      this.greeted = '';
      this.together = false;
      this.friend = null;
    }
    if (news.t === 'said') {
      const place = this.on ? readPlace(news.text) : null, now = performance.now();
      if (!place) return;
      this.heardAt = now;
      if (this.friend) this.friend.move(place, now);
      else {
        this.friend = new Friend(place);
        if (this.greeted !== place.name) this.tell(`${place.name} is online!`);
        this.greeted = place.name;
      }
    }
  }
}
