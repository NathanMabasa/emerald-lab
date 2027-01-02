/** Short taps of the phone's own vibration. iOS plays them, and leaves them out when the player has turned system haptics off. */
export type Buzz = 'light' | 'medium' | 'heavy' | 'success';
interface Bridge { webkit?: { messageHandlers?: { buzz?: { postMessage(kind: Buzz): void } } } }

const APART = 70;
let last = -Infinity;

export function buzz(kind: Buzz): void {
  const now = performance.now();
  if (now - last < APART) return;
  last = now;
  (globalThis as Bridge).webkit?.messageHandlers?.buzz?.postMessage(kind);
}
