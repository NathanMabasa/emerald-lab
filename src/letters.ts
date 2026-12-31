import { Font } from './font';

/** Writes the words of a page in the game's own lettering. The real text stays underneath for screen readers and for the code that changes it. */
const font = new Font(), TALL = 16;

/** A whole number of the screen's own dots for each of the font's, so the letters stay sharp. */
const dot = (size = 1.6): number => { const dense = window.devicePixelRatio || 1; return Math.max(1, Math.round(size * dense)) / dense; };

export function letter(root: HTMLElement, rom: Uint8Array): void {
  const write = (from: Node) => {
    const walk = document.createTreeWalker(from, NodeFilter.SHOW_TEXT), found: Text[] = [];
    if (from instanceof Text) found.push(from);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) found.push(n as Text);
    for (const text of found) {
      const words = text.data.trim(), holder = text.parentElement;
      if (!words || !holder || holder.closest('select, .words, script')) continue;
      const box = document.createElement('span'), said = document.createElement('span');
      box.className = 'lettered';
      said.className = 'words';
      said.textContent = words;
      box.append(said, ...words.split(/\s+/).map((word) => draw(word, rom, holder.closest('[data-big]') ? 2.8 : holder.closest('#bout small') ? 1.1 : 1.6)));
      text.replaceWith(box);
    }
  };
  write(root);
  new MutationObserver((changes) => { for (const c of changes) for (const n of c.addedNodes) if (n.isConnected) write(n); }).observe(root, { childList: true, subtree: true });
}

function draw(word: string, rom: Uint8Array, size: number): HTMLCanvasElement {
  const wide = Math.max(1, font.width(rom, 0, word)), c = Object.assign(document.createElement('canvas'), { width: wide, height: TALL }), g = c.getContext('2d');
  c.setAttribute('aria-hidden', 'true');
  c.style.width = `${wide * dot(size)}px`;
  c.style.height = `${TALL * dot(size)}px`;
  if (g) font.write(g, rom, 0, word, 0, 0, 1, '#f2f6fa', '#3a4a63');
  return c;
}
