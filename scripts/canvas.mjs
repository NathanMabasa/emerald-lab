/** Just enough of a browser's canvas for the map code to draw on in Node. It copies whole pictures and grows them by whole dots, and nothing else, so anything it cannot do stops with an error. */
class Picture {
  constructor(from, wide, tall) {
    this.data = typeof from === 'number' ? new Uint8ClampedArray(from * wide * 4) : from;
    this.width = typeof from === 'number' ? from : wide;
    this.height = typeof from === 'number' ? wide : tall ?? from.length / 4 / wide;
  }
}

class Canvas {
  #wide = 300;
  #tall = 150;
  #px = null;
  #pen = null;
  get width() { return this.#wide; }
  set width(v) { this.#wide = v; this.#px = null; }
  get height() { return this.#tall; }
  set height(v) { this.#tall = v; this.#px = null; }
  get px() { return this.#px ??= new Uint32Array(this.#wide * this.#tall); }
  getContext(kind) { if (kind !== '2d') throw new Error(`No ${kind} canvas here`); return this.#pen ??= new Pen(this); }
}

class Pen {
  imageSmoothingEnabled = false;
  #ink = 0;
  #mix = 'source-over';
  constructor(canvas) { this.canvas = canvas; }

  get globalCompositeOperation() { return this.#mix; }
  set globalCompositeOperation(mix) {
    if (!['source-over', 'source-in', 'copy'].includes(mix)) throw new Error(`No ${mix} here`);
    this.#mix = mix;
  }

  set fillStyle(colour) {
    const tens = /^rgb\((\d+) (\d+) (\d+)\)$/.exec(colour), hex = /^#(..)(..)(..)$/.exec(colour), [red, green, blue] = tens ? tens.slice(1).map(Number) : hex ? hex.slice(1).map((v) => parseInt(v, 16)) : [];
    if (blue === undefined) throw new Error(`No colour ${colour} here`);
    this.#ink = (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
  }

  fillRect(x, y, wide, tall) { this.#each(x, y, wide, tall, (c, r, i) => (this.#mix !== 'source-in' || this.canvas.px[i] >>> 24 ? this.#ink : 0)); }
  clearRect(x, y, wide, tall) { this.#each(x, y, wide, tall, () => 0); }

  getImageData(x, y, wide, tall) {
    const { px, width, height } = this.canvas, image = new Picture(wide, tall), out = new Uint32Array(image.data.buffer);
    for (let r = Math.max(0, -y); r < Math.min(tall, height - y); r++) {
      const from = Math.max(0, x), to = Math.min(width, x + wide);
      if (to > from) out.set(px.subarray((y + r) * width + from, (y + r) * width + to), r * wide + from - x);
    }
    return image;
  }

  putImageData(image, x, y, left = 0, top = 0, wide = image.width, tall = image.height) {
    const from = new Uint32Array(image.data.buffer);
    this.#each(x + left, y + top, wide, tall, (c, r) => from[(r + top) * image.width + c + left]);
  }

  drawImage(from, ...at) {
    const [sx, sy, sw, sh, x, y, wide, tall] = at.length === 8 ? at : [0, 0, from.width, from.height, at[0], at[1], at[2] ?? from.width, at[3] ?? from.height], across = wide / sw, down = tall / sh;
    if (!Number.isInteger(across) || !Number.isInteger(down)) throw new Error('Pictures only grow by whole dots here');
    const source = from.px, { px, width } = this.canvas;
    this.#each(x, y, wide, tall, (c, r, i) => { const v = source[(sy + Math.floor(r / down)) * from.width + sx + Math.floor(c / across)] ?? 0; return v >>> 24 || this.#mix === 'copy' ? v : px[i]; });
  }

  #each(x, y, wide, tall, colour) {
    const { px, width, height } = this.canvas;
    if (![x, y, wide, tall].every(Number.isInteger)) throw new Error('Only whole dots here');
    for (let r = Math.max(0, -y); r < Math.min(tall, height - y); r++) for (let c = Math.max(0, -x); c < Math.min(wide, width - x); c++) { const i = (y + r) * width + x + c; px[i] = colour(c, r, i); }
  }
}

export function standIn() {
  Object.assign(globalThis, { ImageData: Picture, document: { createElement: (name) => { if (name !== 'canvas') throw new Error(`No ${name} here`); return new Canvas(); } } });
}
