/** Emerald's world as solid models with real light, drawn by the graphics chip behind the game's own words and menus. */
import { Color, DataTexture, DirectionalLight, DoubleSide, HemisphereLight, Mesh, type MeshLambertMaterial, NearestFilter, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, RGBAFormat, SRGBColorSpace, Scene, Vector3, WebGLRenderer, type BufferAttribute } from 'three';
import { Finisher } from './finish';
import { Glade } from './glade';
import { Hall } from './hall';
import { Land } from './land';
import { Motes } from './motes';
import { type Nature, loadNature } from './nature';
import { paint, shared, surface } from './paint3d';
import type { Air } from './sky';
import { type Actor, type MapView, type Memory, PEOPLE, World } from './world';

const BORDER = 7, PITCH = (41 * Math.PI) / 180, VIEW = 30, AWAY = 18.5, KEPT = 2, PICTURE = 64;
// Looking down shortens people, so they are drawn a little taller to look right.
const UPRIGHT = 1.2, SLOW = 21, PATIENCE = 70, STEADY = 3;
/** Best first. The picture steps down by itself when a phone cannot keep up. */
const QUALITY = [{ sharp: 2, smooth: true, shadow: 2048 }, { sharp: 1.5, smooth: true, shadow: 2048 }, { sharp: 1.25, smooth: false, shadow: 1536 }, { sharp: 1, smooth: false, shadow: 1024 }, { sharp: 0.75, smooth: false, shadow: 1024 }] as const;
const mix = (a: Color, b: Color, t: number) => a.clone().lerp(b, t);

/** What kind of place the hero is in. */
export type Setting = 'field' | 'room' | 'cave' | 'deep';
/** The colour beyond the walls, where the game draws nothing. */
const INSIDE: Partial<Record<Setting, Color>> = { room: paint(16, 20, 34), cave: paint(14, 12, 22), deep: paint(10, 52, 96) };

interface Figure { mesh: Mesh<PlaneGeometry, MeshLambertMaterial>; texture: DataTexture; w: number; h: number; wide: number }
const picture = (size: number): DataTexture => {
  const t = new DataTexture(new Uint8Array(size * size * 4), size, size, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = t.minFilter = NearestFilter;
  return t;
};

export class Diorama {
  /** How near the camera stands. A pinch changes it. */
  zoom = 1.6;
  /** How long the last map took to build, and the current quality step, for testing. */
  readonly report = { built: 0, quality: 0, frame: 16, calls: 0, triangles: 0 };
  private readonly renderer: WebGLRenderer;
  private readonly finish = new Finisher();
  private readonly world = new World();
  private readonly outside = new Scene();
  private readonly arena = new Scene();
  private readonly camera = new PerspectiveCamera(VIEW, 1.5, 0.5, 90);
  private readonly lens = new PerspectiveCamera(49.8, 1.5, 0.2, 200);
  private readonly lights = [this.outside, this.arena].map((scene) => { const sun = new DirectionalLight(), sky = new HemisphereLight(); scene.add(sun, sun.target, sky); return { sun, sky }; });
  private readonly lamps = Array.from({ length: 3 }, () => new PointLight(paint(255, 178, 92), 0, 7, 1.6));
  private readonly lantern = new PointLight(paint(255, 206, 140), 0, 9, 1.5);
  private readonly motes = [new Motes(), new Motes()] as const;
  private readonly figures: Figure[] = [];
  private readonly lands: (Land | Hall)[] = [];
  private land: Land | Hall | null = null;
  private glade: { of: string; scene: Glade } | null = null;
  private size = '';
  private slow = 0;
  private last = 0;
  private floor = 0;
  /** Seconds since the last picture. */
  private step = 0;
  private hidden = 0;
  private drawn = 0;
  private coming = '';
  private seen = 0;
  private before = 0;
  /** Set when something could not be drawn, so the normal view takes over for good. */
  failed = false;

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly nature: Nature) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.debug.onShaderError = () => { this.failed = true; };
    this.outside.add(...this.lamps, this.lantern, this.motes[0].points);
    this.arena.add(this.motes[1].points);
    this.setQuality(0);
  }

  static async open(canvas: HTMLCanvasElement): Promise<Diorama> { return new Diorama(canvas, await loadNature()); }

  /** False while the phone has taken the graphics chip away, as it may when the app was in the background. */
  get ready(): boolean { return !this.failed && !this.renderer.getContext().isContextLost(); }

  setQuality(step: number): void {
    const own = QUALITY[step];
    if (!own) return;
    this.report.quality = step;
    this.size = '';
    for (const { sun } of this.lights) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(own.shadow, own.shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.035;
      sun.shadow.radius = 2.2;
    }
  }

  /** Draws the hero's surroundings. */
  walk(memory: Memory, map: MapView, place: Setting, actors: Actor[], air: Air, dark: number, fade: number, now: number): void {
    this.pace(now);
    const land = this.settle(memory, map, place);
    if (!land) return;
    const x = map.heroX + BORDER + (120 - map.left) / 16, z = map.heroY + BORDER + (88 - map.top) / 16, time = now / 1000, aspect = this.fit(this.camera);
    const high = land.heightAt(x, z);
    this.floor += (high - this.floor) * 0.18;
    const [cx, cz, near] = land instanceof Hall ? this.frame(land, x, z, aspect) : [x, z, 1], away = (AWAY / this.zoom) * near * Math.max(1, 1.5 / aspect), target = new Vector3(cx, this.floor + 0.55, cz - 0.2);
    this.camera.position.set(cx, target.y + Math.sin(PITCH) * away, target.z + Math.cos(PITCH) * away);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    const open = place === 'field', sunny = open ? air.calm * (1 - air.lamp) : 0, gold = open ? this.dusk(air) * air.calm : 0;
    this.shine(0, air, target, 14);
    this.deepen(0, air);
    shared.dapple.value = sunny;
    this.place(land, map, actors, fade);
    if (land instanceof Land) { land.lit = air.lamp; land.yield(x, z, this.step); }
    const lamps = [...land.lamps].sort((a, b) => a.distanceToSquared(target) - b.distanceToSquared(target));
    this.lamps.forEach((lamp, i) => { const at = lamps[i]; lamp.intensity = at ? air.lamp * 7 : 0; if (at) lamp.position.copy(at); });
    this.lantern.position.set(x, high + 1.5, z + 0.7);
    this.gloom(place, dark, air);
    shared.time.value = time;
    shared.wind.value = 0.8 + air.rain * 1.5 + air.snow * 0.4;
    this.motes[0].update(time, target, this.canvas.height, air);
    const mist = open ? this.mist(air) : dark ? paint(2, 2, 5) : (INSIDE[place] as Color);
    this.outside.background = mist;
    this.draw(this.outside, this.camera, { focus: away, clear: 3.4, ease: 10, blur: 1, mist, from: away + 4 - air.fog * 11, thick: 0.01 + air.fog * 0.045 + air.rain * 0.012, low: 1.2, most: 0.85, bloom: 0.55 + air.lamp * 0.5 + gold * 0.35, shade: 0.3 * air.calm * (1 - air.lamp), fade, time, rich: 1.1 + 0.16 * Math.max(sunny, gold), warm: 0.35 + 0.65 * sunny, lines: 0 });
  }

  /** Draws the battlefield behind the fighters. `pan`, `zoom` and `shake` follow the battle's own camera. */
  fight(memory: Memory, map: MapView, air: Air, view: { pan: number; zoom: number; shake: number }, fade: number, now: number): void {
    this.pace(now);
    const land = this.settle(memory, map, 'field');
    if (!(land instanceof Land)) return;
    const time = now / 1000;
    if (this.glade?.of !== land.plan.key) {
      this.glade?.scene.group.removeFromParent();
      this.glade?.scene.dispose();
      this.glade = { of: land.plan.key, scene: new Glade(land.plan, this.nature) };
      this.arena.add(this.glade.scene.group);
    }
    this.fit(this.lens);
    this.lens.position.set(view.pan * 0.0286 + view.shake * 0.006, 1.15, 0);
    this.lens.rotation.set((-9.5 * Math.PI) / 180, view.pan * 0.0058, 0, 'YXZ');
    this.lens.zoom = 2 - view.zoom;
    this.lens.updateProjectionMatrix();
    this.lens.updateMatrixWorld();
    const middle = new Vector3(0, 0, -9), sun = this.shine(1, air, middle, 17), mist = this.mist(air), { sky } = this.glade.scene, dusk = this.dusk(air);
    this.deepen(1, air);
    this.glade.scene.dapple.value = air.calm * (1 - air.lamp * 0.7);
    sky.high.value.copy(mix(mix(mix(paint(48, 128, 222), paint(92, 104, 196), dusk), paint(10, 16, 44), air.lamp), paint(104, 118, 138), (1 - air.calm) * (1 - air.lamp * 0.8)));
    sky.low.value.copy(mist);
    sky.sun.value.copy(sun).setZ(-Math.abs(sun.z)).setY(sun.y * 0.42);
    sky.glow.value.copy(mix(mix(paint(255, 244, 220), paint(255, 176, 96), dusk), paint(168, 190, 255), air.lamp)).multiplyScalar(air.calm);
    sky.time.value = time;
    sky.night.value = air.lamp * air.calm;
    shared.time.value = time;
    shared.wind.value = 0.8 + air.rain * 1.5;
    shared.hero.value.set(0, 0, 0, 0);
    shared.feet.value.set(0, 0, 99, 0);
    this.motes[1].update(time, new Vector3(0, 0, -5), this.canvas.height, air);
    this.draw(this.arena, this.lens, { focus: 7, clear: 9, ease: 16, blur: 0.5, mist, from: 20 - air.fog * 16, thick: 0.007 + air.fog * 0.06 + air.rain * 0.02, low: 1, most: 0.8, bloom: 0.6 + air.lamp * 0.4, shade: 0.3 * air.calm * (1 - air.lamp), fade, time, rich: 1.28, warm: 0, lines: 330 });
  }

  /** Keeps a room in the middle of the picture, so a small one is not half empty space. */
  private frame({ plan: { bounds: b } }: Hall, x: number, z: number, aspect: number): [number, number, number] {
    const across = b.right - b.left, near = Math.max(0.62, Math.min(1, (across + 1) / 13)), reach = (AWAY / this.zoom) * near * Math.tan((VIEW * Math.PI) / 360), hold = (v: number, from: number, to: number) => (from >= to ? (from + to) / 2 : Math.max(from, Math.min(to, v)));
    return [hold(x, b.left + reach * aspect * 0.92, b.right - reach * aspect * 0.92), hold(z, b.top + reach * 1.5, b.bottom - reach * 1.15), near];
  }

  /** Caves are dim around the hero's lantern. `dark` is how many squares the game lets the hero see there, or 0 when the place is lit. */
  private gloom(place: Setting, dark: number, air: Air): void {
    const own = this.lights[0] as { sun: DirectionalLight; sky: HemisphereLight };
    this.lantern.distance = 9;
    this.lantern.intensity = place === 'cave' ? 7 : air.lamp * 5;
    if (place === 'cave') { own.sun.intensity *= 0.5; own.sky.intensity *= 0.72; }
    if (place === 'deep') { own.sky.color.lerp(paint(60, 150, 230), 0.7); own.sun.color.lerp(paint(110, 200, 255), 0.7); }
    if (!dark) return;
    own.sun.intensity *= 0.01;
    own.sky.intensity *= 0.02;
    this.lantern.distance = dark * 1.7 + 1;
    this.lantern.intensity = 6 + dark * 4;
  }

  private draw(scene: Scene, camera: PerspectiveCamera, finish: Parameters<Finisher['render']>[3]): void {
    const { info, shadowMap } = this.renderer;
    info.reset();
    // Shadows cost as much as the picture itself. On a slower phone they are redrawn every other time, which nobody sees.
    shadowMap.autoUpdate = this.report.quality < 2;
    shadowMap.needsUpdate = this.drawn++ % 2 === 0;
    this.finish.render(this.renderer, scene, camera, finish);
    this.report.calls = info.render.calls;
    this.report.triangles = info.render.triangles;
  }

  private dusk({ tint, lamp }: Air): number { return Math.max(0, Math.min(1, (tint[0] - tint[2] - 14) / 80)) * (1 - lamp); }

  private mist(air: Air): Color {
    const day = mix(paint(196, 226, 232), paint(255, 196, 142), this.dusk(air));
    return mix(mix(day, paint(150, 164, 174), (1 - air.calm) * 0.8), paint(22, 32, 66), air.lamp * 0.94);
  }

  /** A stronger sun against a dimmer sky: the gap between them is what makes the colours glow. */
  private deepen(which: 0 | 1, air: Air): void {
    const { sun, sky } = this.lights[which] as { sun: DirectionalLight; sky: HemisphereLight };
    const dusk = this.dusk(air);
    sun.color.multiplyScalar((which ? 1.25 : 1.08) * (1 + dusk * 0.9));
    sky.intensity *= 0.62 + 0.38 * Math.max(air.lamp, 1 - air.calm);
  }

  /** Sets the sun or moon. Shadows fall away from the camera, so house fronts and faces stay in the light. */
  private shine(which: 0 | 1, air: Air, target: Vector3, reach: number): Vector3 {
    const own = this.lights[which] as { sun: DirectionalLight; sky: HemisphereLight }, { sun, sky } = own, dusk = this.dusk(air), slant = Math.min(1, Math.abs(air.sx) / 9), way = new Vector3((-air.sx / 9) * 1.5 || -0.5, 1.45 - slant * 0.55, 0.62).normalize(), step = (reach * 2) / sun.shadow.mapSize.x;
    sun.color.copy(mix(mix(paint(255, 246, 226), paint(255, 172, 104), dusk), paint(126, 158, 255), air.lamp));
    sun.intensity = (3.3 * (1 - air.lamp) + 0.85 * air.lamp) * (0.28 + 0.72 * air.calm);
    sky.color.copy(mix(mix(paint(186, 214, 255), paint(200, 170, 214), dusk), paint(74, 92, 170), air.lamp));
    sky.groundColor.copy(mix(paint(150, 158, 112), paint(34, 40, 78), air.lamp));
    sky.intensity = 1.55 * (1 - air.lamp) + 0.95 * air.lamp;
    // Moving in whole shadow pixels keeps the edges from crawling while the hero walks.
    sun.target.position.set(Math.round(target.x / step) * step, 0, Math.round(target.z / step) * step);
    sun.position.copy(sun.target.position).addScaledVector(way, 30);
    const { camera } = sun.shadow;
    if (camera.right !== reach) { camera.left = camera.bottom = -reach; camera.right = camera.top = reach; camera.near = 4; camera.far = 60; camera.updateProjectionMatrix(); }
    return way;
  }

  /** The game loads a map on its own thread while we watch. Until it holds still the last picture stays up, because a map read halfway would be kept as the real one. */
  private settle(memory: Memory, map: MapView, place: Setting): Land | Hall | null {
    const key = this.world.mapKey(memory, map);
    if (this.land?.plan.key === key) return this.land;
    const at = this.lands.findIndex((l) => l.plan.key === key);
    this.seen = key === this.coming ? this.seen + 1 : 1;
    this.coming = key;
    if (at < 0 && this.seen < STEADY) return null;
    const began = performance.now(), land = at >= 0 ? (this.lands.splice(at, 1)[0] as Land | Hall) : place === 'room' ? new Hall(this.world.interior(memory, map)) : new Land(this.world.blueprint(memory, map), this.nature);
    if (land.plan.key !== key) { land.dispose(); this.seen = 0; return null; }
    this.land?.group.removeFromParent();
    this.outside.add(land.group);
    this.land = land;
    this.lands.push(land);
    while (this.lands.length > KEPT) this.lands.shift()?.dispose();
    this.report.built = performance.now() - began;
    this.last = 0;
    return land;
  }

  private place(land: Land | Hall, map: MapView, actors: Actor[], fade: number): void {
    let used = 0;
    shared.hero.value.set(0, 0, 0, 0);
    for (const a of actors) {
      if (a.flat) continue;
      const f = this.figures[used] ?? this.figure();
      used++;
      if (f.w !== a.w || f.h !== a.h || f.wide !== a.image.width) {
        if (f.wide !== a.image.width) { f.texture.dispose(); f.texture = f.mesh.material.map = picture(a.image.width); }
        f.w = a.w; f.h = a.h; f.wide = a.image.width;
        const uv = f.mesh.geometry.getAttribute('uv') as BufferAttribute;
        [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].forEach(([u = 0, v = 0], i) => uv.setXY(i, u / a.image.width, v / a.image.height));
        uv.needsUpdate = true;
      }
      (f.texture.image.data as Uint8Array).set(a.image.data);
      f.texture.needsUpdate = true;
      const person = a.person || (a.h === 32 && a.w <= 32), size = (a.size ?? 1) * (person ? PEOPLE : 1), x = map.heroX + BORDER + (a.x + a.w / 2 - map.left) / 16, z = map.heroY + BORDER + (a.y + a.h - map.top) / 16, wide = (a.w / 16) * size, tall = (a.h / 16) * size * UPRIGHT, y = land.heightAt(x, z - 0.2);
      f.mesh.visible = true;
      // The game has already darkened its people, and the finished picture is darkened again.
      f.mesh.material.color.setScalar(fade > 0.15 && fade < 1 ? fade ** -2.2 : 1);
      f.mesh.castShadow = a.shadow || person;
      f.mesh.scale.set(wide, tall, 1);
      f.mesh.position.set(x, y + tall / 2 - 0.02, z - 0.12 - (a.behind ? 0.4 : 0) + used * 0.0005);
      if (!a.hero) continue;
      this.hidden += ((land.hides(x, z) ? 1 : 0) - this.hidden) * 0.12;
      const body = new Vector3(x, y + 0.7, z), away = -body.clone().applyMatrix4(this.camera.matrixWorldInverse).z, seen = body.project(this.camera), { width, height } = this.canvas;
      shared.hero.value.set((seen.x * 0.5 + 0.5) * width, (seen.y * 0.5 + 0.5) * height, ((2.1 * this.hidden) / away) * (this.camera.projectionMatrix.elements[5] ?? 1) * height * 0.5, away);
      shared.feet.value.set(x, y, z - 0.2, 0);
    }
    for (const f of this.figures.slice(used)) f.mesh.visible = false;
  }

  private figure(): Figure {
    const texture = picture(PICTURE), geometry = new PlaneGeometry(1, 1), normal = geometry.getAttribute('normal') as BufferAttribute;
    // Turned halfway up, a flat picture catches the sun like something round would.
    for (let i = 0; i < 4; i++) normal.setXYZ(i, 0, 0.72, 0.69);
    const mesh = new Mesh(geometry, surface({ map: texture, alphaTest: 0.5, side: DoubleSide }));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.outside.add(mesh);
    const made = { mesh, texture, w: 0, h: 0, wide: PICTURE };
    this.figures.push(made);
    return made;
  }

  private fit(camera: PerspectiveCamera): number {
    const { clientWidth: w, clientHeight: h } = this.canvas, own = QUALITY[this.report.quality] ?? QUALITY[0], sharp = Math.min(window.devicePixelRatio || 1, own.sharp), size = `${w}:${h}:${sharp}:${own.smooth}`, aspect = w / Math.max(1, h);
    if (size !== this.size && w && h) {
      this.size = size;
      this.renderer.setPixelRatio(sharp);
      this.renderer.setSize(w, h, false);
      this.finish.resize(this.canvas.width, this.canvas.height, own.smooth);
    }
    if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
    return aspect;
  }

  /** Watches the time between pictures. Short hiccups are ignored; a phone that stays slow gets a lighter picture. */
  private pace(now: number): void {
    const took = now - this.last;
    this.last = now;
    this.step = Math.max(0, Math.min(0.1, took / 1000));
    if (took <= 0 || took > 250) return;
    this.report.frame += (took - this.report.frame) * 0.05;
    this.slow = took > SLOW ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < PATIENCE || !this.adapts) return;
    this.slow = 0;
    const step = this.report.quality;
    if (!step) this.before = this.report.frame;
    if (step < QUALITY.length - 1) { this.setQuality(step + 1); return; }
    this.adapts = false;
    // A lighter picture that is no faster means the phone itself is holding the pace, as in Low Power Mode.
    if (this.report.frame > this.before * 0.85) this.setQuality(1);
  }
  adapts = true;
}
