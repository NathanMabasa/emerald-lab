/** Where battles indoors, in caves and under the sea take place: the floor and walls of the place itself, seen from the fighters' own height. */
import { CanvasTexture, CircleGeometry, Color, ConeGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, RepeatWrapping, RingGeometry, SRGBColorSpace, type BufferAttribute, type BufferGeometry } from 'three';
import type { Place } from './arena';
import { FIGHTERS } from './glade';
import { release, scatter, surface } from './paint3d';

const WIDE = 64, DEEP = 34, BACK = -18, HIGH = 6.6;

export class Den {
  readonly group = new Group();
  readonly tone: Color;
  private readonly made: CanvasTexture[] = [];

  constructor({ floor, wall, terrain }: Place) {
    this.tone = this.average(floor);
    const ground = new Mesh(new PlaneGeometry(WIDE, DEEP), surface({ map: this.tiled(floor, WIDE, DEEP) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, BACK + DEEP / 2);
    ground.receiveShadow = true;
    this.group.add(ground);
    if (terrain === 'room') this.wall(wall); else this.rocks();
    this.rings(terrain === 'room');
  }

  private tiled(from: HTMLCanvasElement, across: number, down: number): CanvasTexture {
    const t = new CanvasTexture(from);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = NearestFilter;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(across, down);
    t.anisotropy = 8;
    this.made.push(t);
    return t;
  }

  private average(from: HTMLCanvasElement): Color {
    const d = from.getContext('2d')?.getImageData(0, 0, from.width, from.height).data ?? [], sum = [0, 0, 0], n = Math.max(1, d.length / 4);
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (d[i + k] ?? 0);
    return new Color().setRGB((sum[0] ?? 0) / n / 255, (sum[1] ?? 0) / n / 255, (sum[2] ?? 0) / n / 255, 'srgb');
  }

  private wall(from: HTMLCanvasElement | null): void {
    const tall = from ? from.height / 16 : 1, wide = from ? (from.width / 16) * (HIGH / tall) : 1;
    const back = new Mesh(new PlaneGeometry(WIDE, HIGH), surface(from ? { map: this.tiled(from, WIDE / wide, 1) } : { color: this.tone.clone().multiplyScalar(0.8) }));
    back.position.set(0, HIGH / 2, BACK);
    back.receiveShadow = true;
    const skirting = new Mesh(new PlaneGeometry(WIDE, 0.22), surface({ color: this.tone.clone().multiplyScalar(0.35) }));
    skirting.position.set(0, 0.11, BACK + 0.02);
    this.group.add(back, skirting);
  }

  /** Lumps of rock along the back, and stone teeth above and below. */
  private rocks(): void {
    const random = scatter(41), put = (g: BufferGeometry, x: number, y: number, z: number, wide: number, tall: number, shade: number) => {
      const p = g.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 5.1 + x) * Math.sin(p.getY(i) * 4.3 + z) * 0.16; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
      g.computeVertexNormals();
      const m = new Mesh(g, surface({ color: this.tone.clone().multiplyScalar(shade), flatShading: true }));
      m.position.set(x, y, z);
      m.scale.set(wide, tall, wide);
      m.rotation.y = random() * 6;
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    };
    for (let n = 0; n < 26; n++) put(new IcosahedronGeometry(1, 2), (n - 12.5) * 1.75 + random(), 1.2 + random() * 1.4, BACK + 1 + random() * 1.6, 2.1 + random() * 1.2, 3 + random() * 2.2, 0.55 + random() * 0.25);
    for (let n = 0; n < 16; n++) { const side = n % 2 ? 1 : -1, x = side * (7 + random() * 12); put(new IcosahedronGeometry(1, 1), x, 0.1, -7 - random() * 9, 0.4 + random() * 0.8, 0.3 + random() * 0.7, 0.7 + random() * 0.25); }
    for (let n = 0; n < 12; n++) { const x = (random() - 0.5) * 34; if (Math.abs(x - 2) > 5) put(new ConeGeometry(0.5, 1, 7, 3), x, 0.7, -12 - random() * 4, 0.8 + random() * 0.6, 1.4 + random() * 1.2, 0.72); }
  }

  /** The marks each side stands on. */
  private rings(painted: boolean): void {
    for (const { x, z, wide } of FIGHTERS) for (const [shape, colour, opacity, up] of [[new CircleGeometry(1, 48), '#0b1020', painted ? 0.2 : 0.3, 0.01], [new RingGeometry(0.9, 1, 48), '#ffffff', painted ? 0.55 : 0.12, 0.015]] as const) {
      const m = new Mesh(shape, new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.scale.set(wide * 1.15, wide * 0.85, 1);
      m.position.set(x, up, z);
      this.group.add(m);
    }
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); release(o.material); } });
    for (const t of this.made) t.dispose();
  }
}
