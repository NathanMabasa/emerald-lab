/** The game's own lettering, read from the player's cartridge. Each letter is 16 by 16 with two bits a pixel. */
const LETTERS = 0x64c2e4, WIDTHS = LETTERS + 0x8000, LETTER_SIZE = 64, INK = 1, SHADOW = 2;
const OTHERS: Record<string, number> = { ' ': 0, é: 0x1b, '%': 0x5b, $: 0xb7, '!': 0xab, '?': 0xac, '.': 0xad, '-': 0xae, "'": 0xb4, '♂': 0xb5, '♀': 0xb6, ',': 0xb8, '/': 0xba, ':': 0xf0 };
const code = (c: string): number => (c >= 'A' && c <= 'Z' ? 0xbb + c.charCodeAt(0) - 65 : c >= 'a' && c <= 'z' ? 0xd5 + c.charCodeAt(0) - 97 : c >= '0' && c <= '9' ? 0xa1 + Number(c) : OTHERS[c] ?? 0);

export class Font {
  private readonly made = new Map<string, HTMLCanvasElement>();

  width(u8: Uint8Array, rom: number, text: string): number { return [...text].reduce((w, c) => w + (u8[rom + WIDTHS + code(c)] ?? 0), 0); }

  /** Draws text with its top left corner at x, y. Returns where the next letter would go. */
  write(g: CanvasRenderingContext2D, u8: Uint8Array, rom: number, text: string, x: number, y: number, size: number, colour: string, shadow = 'rgba(0, 0, 0, 0.35)'): number {
    g.imageSmoothingEnabled = false;
    for (const c of text) {
      const n = code(c), wide = u8[rom + WIDTHS + n] ?? 0;
      if (n) g.drawImage(this.letter(u8, rom, n, colour, shadow), x, y, 16 * size, 16 * size);
      x += wide * size;
    }
    return x;
  }

  private letter(u8: Uint8Array, rom: number, n: number, colour: string, shadow: string): HTMLCanvasElement {
    const key = `${n}:${colour}:${shadow}`, known = this.made.get(key);
    if (known) return known;
    const out = Object.assign(document.createElement('canvas'), { width: 16, height: 16 }), g = out.getContext('2d');
    if (g) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const at = rom + LETTERS + n * LETTER_SIZE + (y >> 3) * 32 + (x >> 3) * 16 + (y & 7) * 2, row = (u8[at] ?? 0) | ((u8[at + 1] ?? 0) << 8), v = (row >> (14 - (x & 7) * 2)) & 3;
      if (v !== INK && v !== SHADOW) continue;
      g.fillStyle = v === INK ? colour : shadow;
      g.fillRect(x, y, 1, 1);
    }
    this.made.set(key, out);
    return out;
  }
}
