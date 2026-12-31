/** The settings panel's own controls: buttons that ask before replacing something. */
const ASK_MS = 3500;

/** The first tap asks and the second one does it, because these cannot be undone. */
export function careful(b: HTMLButtonElement, question: string | (() => string), needed: () => boolean, act: () => void): void {
  const plain = b.textContent ?? '';
  let timer = 0;
  const settle = () => { clearTimeout(timer); delete b.dataset.sure; b.textContent = plain; };
  b.addEventListener('click', () => {
    if (needed() && !b.dataset.sure) {
      b.dataset.sure = 'yes';
      b.textContent = typeof question === 'string' ? question : question();
      timer = window.setTimeout(settle, ASK_MS);
      return;
    }
    settle();
    act();
  });
}

const DAY = 86_400_000;
export function when(at: number, now = Date.now()): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0), time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (at >= midnight) return `Today ${time}`;
  if (at >= midnight - DAY) return `Yesterday ${time}`;
  return new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });
}
