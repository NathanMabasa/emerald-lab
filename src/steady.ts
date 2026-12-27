/** Believes a reading only once it has stayed the same for a while. The game moves its save about in memory at every door and battle, and for a moment what we read there is not the player's. */
export class Steady {
  private key = '';
  private since = 0;
  private reads = 0;

  holds(key: string, now: number, long: number): boolean {
    if (key !== this.key) { this.key = key; this.since = now; this.reads = 0; }
    return ++this.reads >= READS && now - this.since >= long;
  }
}
const READS = 4;
