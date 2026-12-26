/** Fence pieces, by where their artwork sits in the cartridge. The rail is always the piece's upper picture layer. */
export type Style = 'panel' | 'posts';
const ids = (text: string) => text.split(' ').map((n) => parseInt(n, 16));
const FENCES: readonly (readonly [number, Style, number[]])[] = [
  [0x3df704, 'panel', ids('132 133 134 138 139 13a 140 141 142 148 149 14a')],
  [0x3df71c, 'panel', ids('3d2')],
  [0x3df734, 'panel', ids('2a7 2af 2b7 2be 2bf 2c6 2c7 2cd 2ce 2cf 2d5 2d6 2d7 2dc 2dd 2de 2df 2e3 2e4 2e5 2e6 2e7 2e9 2eb 2ec 2ed 2ee 2ef 2f3 2f4 2f7 2fb 2fc 2fd 2fe 2ff 303 304 305 30b 30c 30d 310 311 312 313 314 315 318 319 31a 31b 31c 31d 320 321 322 323 324 328 329 32a 32b 32c 32d 337 33e 33f 352')],
  [0x3df734, 'panel', ids('330')],
  [0x3df74c, 'panel', ids('2a5 2a6')],
  [0x3df764, 'panel', ids('22c')],
  [0x3df77c, 'panel', ids('22e 230 231 232 233 234 238 239 23a 240 241 242 323 34d 34e 380 381 3b0')],
  [0x3df77c, 'posts', ids('273 27a 27b 280 282 288 28a 290 291 292 2b1 2b2 2b9 2ba')],
  [0x3df794, 'panel', ids('285 286 287 28d 28e 28f 293 294 295 296 297')],
  [0x3df7dc, 'panel', ids('249 250 251 252 258 25a 340 341')],
  [0x3df83c, 'panel', ids('2dd')],
  [0x3df854, 'panel', ids('22f 2e8 2f4')],
  [0x3df86c, 'panel', ids('309 320 324 335 3d7 3e5 3e7')],
];
const BY_SET = new Map<number, Map<number, Style>>();
for (const [set, style, pieces] of FENCES) {
  const known = BY_SET.get(set) ?? new Map<number, Style>();
  for (const id of pieces) known.set(id, style);
  BY_SET.set(set, known);
}
export const fence = (set: number, id: number): Style | undefined => BY_SET.get(set)?.get(id);

/** Clipped garden hedges. The last few grow in front of trees, whose artwork fills the square's lower layer. */
const HEDGE_SET = 0x3df71c, HEDGES = new Set(ids('23c 23d 23e 23f 244 245 246 24c 254 25b 25c 25d 25e 24d 24e 255 256')), BEFORE_TREES = new Set(ids('24d 24e 255 256'));
export const isHedge = (set: number, id: number): boolean => set === HEDGE_SET && HEDGES.has(id);
export const beforeTree = (id: number): boolean => BEFORE_TREES.has(id);

export interface Piece { style: Style; /** Columns of the rail running away from the camera. */ bar: [number, number] | null; /** True when nothing but that rail is in the picture. */ alone: boolean }

/** Tells a rail that runs up the map from one that runs across it. `px` is the rail on its own. */
export function shapeOf(px: Uint32Array, stride: number, style: Style): Piece {
  const filled = (x: number) => { let n = 0; for (let y = 0; y < 16; y++) if (px[y * stride + x]) n++; return n; };
  const full = Array.from({ length: 16 }, (_, x) => filled(x) >= 13);
  let from = 0, to = -1;
  for (let x = 0; x < 16; x++) {
    if (!full[x]) continue;
    let end = x;
    while (full[end + 1]) end++;
    if (end - x > to - from) { from = x; to = end; }
    x = end;
  }
  if (to < 0 || to - from > 7) return { style, bar: null, alone: false };
  let rest = 0;
  for (let x = 0; x < 16; x++) if (x < from - 2 || x > to + 2) rest += filled(x);
  if (to - from < 2) from = Math.max(0, to - 2);
  return { style, bar: [from, to + 1], alone: rest < 16 };
}
