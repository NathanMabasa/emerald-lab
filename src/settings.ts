/** The settings panel's own controls: one-tap choices that are remembered, and buttons that ask before replacing something. */
const ASK_MS = 3500;

/** Turns a drop-down into a row of choices. The drop-down stays as the value the rest of the game reads. */
export function choices(select: HTMLSelectElement, name: string, remember = true): void {
  const row = document.createElement('div'), key = `setting-${select.id}`;
  row.className = 'choices';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', name);
  const buttons = [...select.options].map((option) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = option.text;
    b.addEventListener('click', () => { select.value = option.value; select.dispatchEvent(new Event('change')); });
    row.append(b);
    return { b, value: option.value };
  });
  const show = () => { for (const { b, value } of buttons) b.setAttribute('aria-pressed', String(value === select.value)); };
  select.addEventListener('change', () => { show(); if (remember) localStorage.setItem(key, select.value); });
  select.hidden = true;
  select.after(row);
  const kept = remember ? localStorage.getItem(key) : null;
  if (kept && [...select.options].some((o) => o.value === kept) && kept !== select.value) { select.value = kept; select.dispatchEvent(new Event('change')); }
  show();
}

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
