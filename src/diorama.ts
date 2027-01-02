/** Emerald's world as solid models with real light, drawn by the graphics chip behind the game's own words and menus. */
import { Pace } from './pace';
import { Color, DataTexture, DirectionalLight, DoubleSide, HemisphereLight, Mesh, type MeshLambertMaterial, NearestFilter, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, RGBAFormat, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderer, type BufferAttribute } from 'three';
import { Ahead } from './ahead';
import { Den } from './den';
import { Finisher } from './finish';
import { Glade } from './glade';
import { Hall } from './hall';
import { Land } from './land';
import type { Mood } from './moments';
import { Motes } from './motes';
import { type Nature, loadNature } from './nature';
import { PITCH, paint, shared, surface } from './paint3d';
import { type Air, lightning } from './sky';
import { Steps } from './steps';
import { aim, inView } from './shade';
import { BORDER, type Actor, type MapView, type Memory, PEOPLE, World, drawnSquares } from './world';

const VIEW = 30, AWAY = 18.5, PICTURE = 64;
// Rooms are seen from further off through a longer lens, so tables and beds keep their shape instead of narrowing away from us.
const ROOM_VIEW = 16, STEP_BACK = Math.tan((VIEW * Math.PI) / 360) / Math.tan((ROOM_VIEW * Math.PI) / 360);
/** Areas stay built until they cover this many squares together. A square takes about 12 KB, and a phone stops an app that takes too much. */
const ROOMY = 7000;
/** How long each picture may spend building: a little while walking, more when the hero is already there. */
const IDLE = 3, HURRY = 14, UNSEEN = 100, MOST_UNSEEN = 1000, APPEAR = 220;
// Looking down shortens people, so they are drawn a little taller to look right.
const UPRIGHT = 1.2, STEADY = 3, UNDERFOOT = 24, NUDGE = 0.25;
/** Best first. The picture steps down by itself when a phone cannot keep up. */
const QUALITY = [{ sharp: 2, smooth: true, shadow: 1536 }, { sharp: 1.5, smooth: true, shadow: 1536 }, { sharp: 1.25, smooth: false, shadow: 1152 }, { sharp: 1, smooth: false, shadow: 768 }, { sharp: 0.75, smooth: false, shadow: 768 }] as const;
/** A battlefield is seen from close by and its shadows cover more of it, so they are drawn sharper. */
const WIDER = 4 / 3, ARENA = [-17, 17].flatMap((x) => [-17, 17].map((z) => new Vector3(x, 0, z)));
/** The share of grass around the hero that makes a battlefield green, and how far the camera moves in on a legend. */
const LUSH = 0.2, LEAN_IN = 0.3;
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
  /** Draws up areas over many pictures, so nothing else may use it meanwhile. */
  private readonly second = new World();
  private readonly ahead = new Ahead();
  private job: { key: string; work: Generator<undefined, Land, undefined>; spent: number; live?: boolean } | null = null;
  private dark = 0;
  private readonly steps = new Steps();
  /** The square the hero last stepped onto. */
  private trod = '';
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
  private glade: { of: string; spot: string; scene: Glade | Den } | null = null;
  private size = '';
  private readonly pace = new Pace(QUALITY.length);
  /** The step the lights and the picture are set up for. */
  private dressed = -1;
  private last = 0;
  private floor = 0;
  /** Seconds since the last picture. */
  private step = 0;
  private hidden = 0;
  private drawn = 0;
  private drew: Scene | null = null;
  private coming = '';
  private seen = 0;
  /** Set when something could not be drawn, so the normal view takes over for good. */
  failed = false;

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly nature: Nature) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.debug.onShaderError = () => { this.failed = true; };
    this.outside.add(...this.lamps, this.lantern, this.motes[0].points, this.motes[0].wisps, this.steps.points);
    this.arena.add(this.motes[1].points, this.motes[1].wisps);
    this.apply();
    canvas.addEventListener('webglcontextrestored', () => this.renew());
  }

  /** Throws away everything built, so it is built again. Needed when the phone takes the graphics chip away, because the pictures are kept only there. */
  renew(): void {
    this.drop();
    this.land?.group.removeFromParent();
    this.land = null;
    this.beside = [];
    for (const l of this.lands.splice(0)) l.dispose();
    this.glade?.scene.group.removeFromParent();
    this.glade?.scene.dispose();
    this.glade = null;
    this.size = '';
    this.seen = 0;
  }

  static async open(canvas: HTMLCanvasElement): Promise<Diorama> { return new Diorama(canvas, await loadNature()); }

  /** False while the phone has taken the graphics chip away, as it may when the app was in the background. */
  get ready(): boolean { return !this.failed && !this.renderer.getContext().isContextLost(); }

  setQuality(step: number): void { this.pace.begin(step); this.apply(); }

  /** Holds the drawing to what the phone's heat and battery allow. */
  ease(fps: number, step: number, calm: boolean): void { this.spares = calm || fps > 30; this.pace.ease(fps, step, calm); this.apply(); }

  /** True when shadows may miss every other picture, because pictures come fast or nothing moves. */
  private spares = false;
  /** Set when the hero's surroundings changed, so the old shadows lie in the wrong place. */
  private stale = true;

  private apply(): void {
    const { step } = this.pace, own = QUALITY[step];
    if (!own || step === this.dressed) return;
    this.dressed = step;
    this.report.quality = step;
    this.size = '';
    for (const [n, { sun }] of this.lights.entries()) {
      const size = n ? own.shadow * WIDER : own.shadow;
      sun.castShadow = true;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.035;
      sun.shadow.radius = 2.2;
    }
  }

  /** True while the hero's surroundings are still being built and only the dark shows. */
  waiting = false;
  private shown: Land | Hall | null = null;
  /** The mood of the place the hero is in, if it has one of its own. */
  mood: Mood | null = null;
  /** How close the hero has come to a legend, from 0 to 1. The camera leans in and the light falls. */
  awe = 0;

  /** Draws the hero's surroundings. False while there is nothing built to show yet. */
  walk(memory: Memory, map: MapView, place: Setting, actors: Actor[], air: Air, dark: number, fade: number, now: number): boolean {
    this.watch(now);
    const found = this.settle(memory, map, place);
    this.waiting = !found;
    // Pictures are slow to come while an area is built, which says nothing about how well this phone draws one.
    if (!found) { this.blank(); this.dark = now; this.last = 0; this.shown = null; return false; }
    const { land } = found, fresh = this.shown !== land, cut = fresh && (!this.shown || this.shown instanceof Land !== land instanceof Land);
    this.shown = land;
    this.stale ||= fresh;
    // Until a joined area is ready the hero walks on across the old one, which already shows its edge.
    if (found.x || found.z) map = { ...map, heroX: map.heroX + found.x, heroY: map.heroY + found.z };
    fade *= Math.min(1, (now - this.dark) / APPEAR);
    const x = map.heroX + BORDER + (120 - map.left) / 16, z = map.heroY + BORDER + (88 - map.top) / 16, time = now / 1000, aspect = this.fit(this.camera);
    this.aloft = this.world.aloft(memory);
    const high = land instanceof Land && land.raised(x, z, this.aloft) ? land.footAt(x, z, this.aloft) : land.heightAt(x, z);
    // After a dark screen everything starts where it belongs. Easing there from the last place would show as a lurch.
    this.floor = cut ? high : this.floor + (high - this.floor) * (1 - 0.82 ** (this.step * 60));
    if (cut) this.hidden = land.hides(x, z) ? 1 : 0;
    const [cx, cz, near] = land instanceof Hall ? this.frame(land, x, z, aspect) : [x, z, 1], inside = land instanceof Hall, away = (AWAY / this.zoom) * near * Math.max(1, 1.5 / aspect) * (inside ? STEP_BACK : 1) * (1 - this.awe * LEAN_IN), view = inside ? ROOM_VIEW : VIEW, target = new Vector3(cx, this.floor + 0.55, cz - 0.2);
    this.camera.position.set(cx, target.y + Math.sin(PITCH) * away, target.z + Math.cos(PITCH) * away);
    this.camera.lookAt(target);
    if (this.camera.fov !== view) { this.camera.fov = view; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
    const open = place === 'field', sunny = open ? air.calm * (1 - air.lamp) : 0, gold = open ? this.dusk(air) * air.calm : 0;
    this.shine(0, air, target, inView(this.camera, target));
    this.deepen(0, air);
    this.strike(0, air);
    shared.dapple.value = sunny;
    this.place(land, map, actors, fade);
    if (fresh || this.drawn % 20 === 0) this.surround(land);
    if (land instanceof Land) for (const l of [land, ...this.beside]) { const { x: ox, z: oz } = l.group.position; l.lit = air.lamp; l.yield(x - ox, z - oz, fresh ? Infinity : this.step); }
    const lamps = (land instanceof Land ? [land, ...this.beside].flatMap((l) => l.shining.map((at) => at.clone().add(l.group.position))) : [...land.lamps]).sort((a, b) => a.distanceToSquared(target) - b.distanceToSquared(target));
    this.lamps.forEach((lamp, i) => { const at = lamps[i]; lamp.intensity = at ? air.lamp * 7 : 0; if (at) lamp.position.copy(at); });
    this.lantern.position.set(x, high + 1.5, z + 0.7);
    this.gloom(place, dark, air);
    shared.time.value = time;
    shared.wind.value = 1 + air.rain * 1.3 + air.sand * 1.5;
    this.tread(memory, land, map, x, z);
    this.motes[0].spark = this.motes[1].spark = this.mood;
    this.motes[0].update(time, target, this.canvas.height, air, place, land instanceof Land && land.plan.plants.length > 0);
    const mist = open ? this.mist(air) : dark ? paint(2, 2, 5) : (INSIDE[place] as Color);
    this.outside.background = mist;
    this.draw(this.outside, this.camera, { focus: away, clear: 3.4, ease: 10, blur: 1, mist, from: away + 4 - air.fog * 11, thick: 0.01 + air.fog * 0.045 + air.rain * 0.012 + air.sand * 0.03 + air.ash * 0.012, low: 1.2, most: 0.85, bloom: 0.55 + air.lamp * 0.5 + gold * 0.35, shade: 0.3 * air.calm * (1 - air.lamp), fade, time, rich: open ? 1.3 - 0.04 * Math.max(sunny, gold) : 1.22, warm: 0.6 + 0.4 * sunny, lines: 0 });
    return true;
  }

  /** Draws the battlefield behind the fighters. `pan`, `zoom` and `shake` follow the battle's own camera. */
  fight(memory: Memory, map: MapView, place: Setting, air: Air, view: { pan: number; zoom: number; shake: number }, fade: number, now: number): boolean {
    this.watch(now);
    const time = now / 1000, scene = this.ground(memory, map, place);
    if (!scene) return false;
    if (this.mood?.storm) air = { ...air, calm: Math.min(air.calm, 0.45), flash: lightning(now) };
    this.fit(this.lens);
    this.lens.position.set(view.pan * 0.0286 + view.shake * 0.006, 1.15, 0);
    this.lens.rotation.set((-9.5 * Math.PI) / 180, view.pan * 0.0058, 0, 'YXZ');
    this.lens.zoom = 2 - view.zoom;
    this.lens.updateProjectionMatrix();
    this.lens.updateMatrixWorld();
    const middle = new Vector3(0, 0, -9), sun = this.shine(1, air, middle, ARENA), mist = scene instanceof Den ? place === 'room' ? scene.tone.clone().multiplyScalar(0.5) : INSIDE[place] as Color : this.mist(air), dusk = this.dusk(air);
    this.deepen(1, air);
    this.strike(1, air);
    this.arena.background = scene instanceof Den ? mist : null;
    this.lean(1);
    if (scene instanceof Den) this.enclose(place);
    else {
      const { sky } = scene;
      scene.dapple.value = air.calm * (1 - air.lamp * 0.7);
      sky.high.value.copy(mix(mix(mix(paint(48, 128, 222), paint(92, 104, 196), dusk), paint(10, 16, 44), air.lamp), paint(104, 118, 138), (1 - air.calm) * (1 - air.lamp * 0.8)));
      if (this.mood?.storm) { sky.high.value.lerp(paint(10, 30, 58), 0.8); mist.lerp(paint(70, 120, 128), 0.7); }
      sky.low.value.copy(mist);
      if (air.flash) { sky.high.value.lerp(paint(206, 222, 255), air.flash * 0.7); sky.low.value.lerp(paint(226, 236, 255), air.flash * 0.6); }
      sky.sun.value.copy(sun).setZ(-Math.abs(sun.z)).setY(sun.y * 0.42);
      sky.glow.value.copy(mix(mix(paint(255, 244, 220), paint(255, 176, 96), dusk), paint(168, 190, 255), air.lamp)).multiplyScalar(air.calm);
      sky.time.value = this.mood?.storm ? time * 9 : time;
      sky.night.value = air.lamp * air.calm;
    }
    shared.time.value = time;
    shared.wind.value = 1 + air.rain * 1.3 + air.sand * 1.5;
    shared.hero.value.set(0, 0, 0, 0);
    shared.feet.value.set(0, 0, 99, 0);
    this.motes[1].update(time, new Vector3(0, 0, -5), this.canvas.height, air, place, true, true);
    this.draw(this.arena, this.lens, { focus: 7, clear: 9, ease: 16, blur: 0.5, mist, from: 20 - air.fog * 16, thick: 0.007 + air.fog * 0.06 + air.rain * 0.02, low: 1, most: 0.8, bloom: 0.6 + air.lamp * 0.4, shade: 0.3 * air.calm * (1 - air.lamp), fade, time, rich: 1.28, warm: 0, lines: 330 });
    return true;
  }

  /** The battlefield for where the hero is, kept until they fight somewhere else. */
  private ground(memory: Memory, map: MapView, place: Setting): Glade | Den | null {
    const spot = `${this.world.mapKey(memory, map)}:${map.heroX}:${map.heroY}`;
    if (this.glade?.spot === spot) return this.glade.scene;
    const land = place === 'field' ? this.settle(memory, map, place)?.land ?? null : null;
    if (place === 'field' && !(land instanceof Land)) return null;
    const afloat = land !== null && this.world.isWater(memory, map, map.heroX, map.heroY), corner = this.world.corner(memory, map, place), high = this.mood?.summit === true;
    const island = this.mood?.island, kind = afloat ? 'sea' : high ? 'summit' : island ? island === 'woods' ? 'lawn' : 'shore' : !land ? 'den' : corner.lawn > LUSH ? 'lawn' : corner.shore ? 'shore' : 'open', of = land instanceof Land && (kind === 'sea' || kind === 'lawn') ? `${land.plan.key}:${kind}` : spot;
    if (this.glade?.of === of) { this.glade.spot = spot; return this.glade.scene; }
    const plan = land instanceof Land ? land.plan : kind === 'lawn' ? this.world.blueprint(memory, map) : null, scene = kind === 'den' ? new Den(corner, this.mood) : new Glade(plan, this.nature, kind === 'sea' ? corner.floor : null, kind === 'sea' || kind === 'lawn' ? null : { kind, place: corner });
    // A map drawn only for this battle has given all it has. A phone is slow to take that much picture memory back by itself.
    if (plan && !(land instanceof Land)) for (const c of [plan.ground, plan.upright]) c.width = c.height = 1;
    this.glade?.scene.group.removeFromParent();
    this.glade?.scene.dispose();
    this.glade = { of, spot, scene };
    this.arena.add(scene.group);
    return scene;
  }

  private enclose(place: Setting): void {
    const { sun, sky } = this.lights[1] as { sun: DirectionalLight; sky: HemisphereLight };
    sun.intensity *= place === 'room' ? 0.8 : 0.55;
    if (place === 'deep') { sky.color.lerp(paint(60, 150, 230), 0.7); sun.color.lerp(paint(110, 200, 255), 0.7); }
  }

  /** Keeps a room in the middle of the picture, so a small one is not half empty space. */
  private frame({ plan: { bounds: b } }: Hall, x: number, z: number, aspect: number): [number, number, number] {
    const across = b.right - b.left, near = Math.max(0.62, Math.min(1, (across + 1) / 13)), reach = (AWAY / this.zoom) * near * Math.tan((VIEW * Math.PI) / 360), hold = (v: number, from: number, to: number) => (from >= to ? (from + to) / 2 : Math.max(from, Math.min(to, v)));
    // The hero never goes so far to one side that a thumb or a button covers them.
    const middle = hold(x, b.left + reach * aspect * 0.92, b.right - reach * aspect * 0.92), aside = reach * aspect * 0.42;
    return [Math.max(x - aside, Math.min(x + aside, middle)), Math.max(z - reach * 0.4, Math.min(z + reach * 0.8, hold(z, b.top + reach * 1.5, b.bottom - reach * 1.15))), near];
  }

  /** Caves are dim around the hero's lantern. `dark` is how many squares the game lets the hero see there, or 0 when the place is lit. */
  private gloom(place: Setting, dark: number, air: Air): void {
    const own = this.lights[0] as { sun: DirectionalLight; sky: HemisphereLight };
    this.lantern.distance = 9;
    this.lantern.intensity = place === 'cave' ? 7 : air.lamp * 5;
    this.lean(0);
    if (this.mood) this.lantern.color.copy(mix(paint(255, 206, 140), paint(...this.mood.glow), this.mood.lean)); else this.lantern.color.copy(paint(255, 206, 140));
    own.sun.intensity *= 1 - this.awe * 0.45;
    own.sky.intensity *= 1 - this.awe * 0.35;
    if (place === 'cave') { own.sun.intensity *= 0.5; own.sky.intensity *= 0.72; }
    if (place === 'deep') { own.sky.color.lerp(paint(60, 150, 230), 0.7); own.sun.color.lerp(paint(110, 200, 255), 0.7); }
    if (!dark) return;
    own.sun.intensity *= 0.01;
    own.sky.intensity *= 0.02;
    this.lantern.distance = dark * 1.7 + 1;
    this.lantern.intensity = 6 + dark * 4;
  }

  /** Lightning, lighting the whole place for a moment. */
  private strike(which: 0 | 1, { flash }: Air): void { const own = this.lights[which]; if (own && flash) own.sky.intensity += flash * 2.6; }

  /** Colours the light of a place that has a mood of its own. */
  private lean(which: 0 | 1): void {
    const { mood } = this, { sun, sky } = this.lights[which] as { sun: DirectionalLight; sky: HemisphereLight };
    if (!mood) return;
    sun.color.lerp(paint(...mood.tint), mood.lean * 0.7);
    sky.color.lerp(paint(...mood.tint), mood.lean);
  }

  private draw(scene: Scene, camera: PerspectiveCamera, finish: Parameters<Finisher['render']>[3]): void {
    const { info, shadowMap } = this.renderer;
    info.reset();
    // Shadows cost as much as the picture itself, and nobody sees when they miss every other one.
    shadowMap.autoUpdate = !this.spares && this.report.quality < 2;
    shadowMap.needsUpdate = this.drawn++ % 2 === 0 || this.stale || this.drew !== scene || this.lights.some(({ sun }) => sun.parent === scene && !sun.shadow.map);
    this.stale = false;
    this.drew = scene;
    this.finish.render(this.renderer, scene, camera, finish);
    this.report.calls = info.render.calls;
    this.report.triangles = info.render.triangles;
  }

  private tread(memory: Memory, land: Land | Hall, map: MapView, x: number, z: number): void {
    const now = `${map.heroX},${map.heroY}`, was = this.trod.split(',').map(Number), far = Math.abs((was[0] ?? 0) - map.heroX) + Math.abs((was[1] ?? 0) - map.heroY);
    this.trod = now;
    if (far > 2) this.steps.clear();
    // The game's own splashes cover the water.
    else if (far && land instanceof Land && !land.raised(x, z, this.aloft) && !this.world.isWater(memory, map, map.heroX, map.heroY)) { const tone = land.tint(x, z); if (tone) this.steps.kick(x, land.heightAt(x, z), z, tone, land.tufted(x, z) ? 9 : 4); }
    this.steps.update(this.step);
  }

  private blank(): void {
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear();
  }

  private dusk({ tint, lamp }: Air): number { return Math.max(0, Math.min(1, (tint[0] - tint[2] - 14) / 80)) * (1 - lamp); }

  private mist(air: Air): Color {
    const day = mix(paint(196, 226, 232), paint(255, 196, 142), this.dusk(air));
    return mix(mix(mix(day, paint(150, 164, 174), (1 - air.calm) * 0.6), paint(222, 184, 120), air.sand * 0.85), paint(22, 32, 66), air.lamp * 0.94);
  }

  /** A stronger sun against a dimmer sky: the gap between them is what makes the colours glow. */
  private deepen(which: 0 | 1, air: Air): void {
    const { sun, sky } = this.lights[which] as { sun: DirectionalLight; sky: HemisphereLight };
    const dusk = this.dusk(air);
    sun.color.multiplyScalar((which ? 1.25 : 1.08) * (1 + dusk * 0.9));
    sky.intensity *= 0.62 + 0.38 * Math.max(air.lamp, 1 - air.calm);
  }

  /** Sets the sun or moon. Shadows fall away from the camera, so house fronts and faces stay in the light. */
  private shine(which: 0 | 1, air: Air, target: Vector3, seen: readonly Vector3[]): Vector3 {
    const own = this.lights[which] as { sun: DirectionalLight; sky: HemisphereLight }, { sun, sky } = own, dusk = this.dusk(air), slant = Math.min(1, Math.abs(air.sx) / 9), way = new Vector3((-air.sx / 9) * 1.5 || -0.5, 1.45 - slant * 0.55, 0.62).normalize();
    sun.color.copy(mix(mix(paint(255, 246, 226), paint(255, 172, 104), dusk), paint(126, 158, 255), air.lamp));
    sun.intensity = (3.3 * (1 - air.lamp) + 0.85 * air.lamp) * (0.5 + 0.5 * air.calm);
    sky.color.copy(mix(mix(paint(186, 214, 255), paint(200, 170, 214), dusk), paint(74, 92, 170), air.lamp));
    sky.groundColor.copy(mix(paint(150, 158, 112), paint(34, 40, 78), air.lamp));
    sky.intensity = 1.55 * (1 - air.lamp) + 0.95 * air.lamp;
    aim(sun, way, target, seen);
    return way;
  }

  /** The game loads a map on its own thread while we watch. Until it holds still the last picture stays up, because a map read halfway would be kept as the real one. */
  private settle(memory: Memory, map: MapView, place: Setting): { land: Land | Hall; x: number; z: number } | null {
    const key = this.world.mapKey(memory, map), here = (land: Land | Hall) => ({ land, x: 0, z: 0 });
    if (this.land?.plan.key === key) { this.prepare(memory, map, place); return here(this.land); }
    const known = this.lands.find((l) => l.plan.key === key);
    if (known) return here(this.enter(known));
    this.seen = key === this.coming ? this.seen + 1 : 1;
    this.coming = key;
    const was = this.land instanceof Land && place === 'field' ? this.ahead.shift(memory, Number(this.land.plan.key.split(':')[0])) : null;
    // Ash and floating logs change the map underfoot. Building waits until the hero stops, or every step would begin it again.
    if (this.seen >= (was && !was.x && !was.z ? UNDERFOOT : STEADY)) {
      if (place === 'room') { const began = performance.now(), hall = new Hall(this.world.interior(memory, map)); this.report.built = performance.now() - began; if (hall.plan.key === key) return here(this.enter(hall)); hall.dispose(); }
      else {
        if (this.job?.key !== key) { this.drop(); this.job = { key, work: this.raise(memory, map), spent: 0, live: true }; this.worked = performance.now(); }
        // Nobody can see the old area through a door, so the new one may take big bites behind the dark. It still lets go in between, or a slow phone would stand still until it is done. Where pictures come seldom the bites are longer, so the building always gets half the time.
        const land = this.advance(was ? Math.min(16, HURRY * this.pace.room) : Math.max(UNSEEN, Math.min(MOST_UNSEEN, performance.now() - this.worked)));
        if (land?.plan.key === key) return here(this.enter(land, was));
        if (land) { land.dispose(); this.seen = 0; }
      }
    }
    return was && this.land ? { land: this.land, ...was } : null;
  }

  /** Gives up on the area being built, and gives back the memory it had taken. */
  private drop(): void { const { job } = this; this.job = null; job?.work.return(undefined as never); }

  private *raise(memory: Memory, map: MapView): Generator<undefined, Land, undefined> {
    // The game may be somewhere else by the time the drawing is done.
    const joins = this.ahead.joins(memory), land = new Land(yield* this.second.draft(memory, map), joins);
    let whole = false;
    try {
      yield* land.grow(this.nature);
      // Sending the pictures to the graphics chip now saves a pause when they are first seen.
      for (const t of land.pictures) { this.renderer.initTexture(t); yield; }
      // The chip prepares its programs by itself in the meantime, so the first picture need not wait for them.
      this.finish.ready(this.renderer, land.group, this.camera, this.outside);
      yield;
      land.lighten();
      whole = true;
      return land;
    } finally { if (!whole) { land.dispose(); land.lighten(); land.plan.upright.width = land.plan.upright.height = 1; } }
  }

  /** Works on the area being built for a few thousandths of a second. */
  private advance(budget: number): Land | null {
    this.building = this.job !== null;
    try { return this.work(budget); } finally { this.worked = performance.now(); }
  }
  private worked = 0;
  /** True when the last picture also carried building work, which says nothing about how well this phone draws. */
  private building = false;

  private work(budget: number): Land | null {
    const { job } = this, began = performance.now();
    if (!job) return null;
    for (;;) {
      const step = job.work.next();
      if (step.done) { this.job = null; this.report.built = job.spent + performance.now() - began; return step.value; }
      if (performance.now() - began > budget) { job.spent += performance.now() - began; return null; }
    }
  }

  /** Builds the next area while the hero is still walking towards it. */
  private prepare(memory: Memory, map: MapView, place: Setting): void {
    // This one reads the game as it runs, so it is only right while the hero is still in that area.
    if (this.job?.live && this.job.key !== this.world.mapKey(memory, map)) this.drop();
    if (this.job) {
      const land = this.advance(IDLE * this.pace.room);
      if (land) this.keep(land);
      return;
    }
    if (this.drawn % 20) return;
    if (place !== 'field') { const next = this.ahead.outside(memory, map); if (next !== null) this.begin(memory, next); return; }
    const near = this.ahead.nearest(memory, map), built = (next: number) => this.lands.find((l) => l.plan.key.startsWith(`${memory.u32[next >> 2]}:`)), squares = (l: Land | Hall | undefined | null) => (l ? l.plan.wide * l.plan.tall : 0);
    let room = ROOMY - squares(this.land);
    for (const [n, next] of near.entries()) {
      const { wide, tall } = this.ahead.size(memory, next), size = squares(built(next)) || drawnSquares(wide, tall);
      // Building one that does not fit beside the closer ones would throw those away, and then they would be built again.
      if (n && size > room) return;
      room -= size;
      if (!built(next)) { this.begin(memory, next); return; }
    }
  }

  private begin(memory: Memory, next: number): void {
    if (this.lands.some((l) => l.plan.key.startsWith(`${memory.u32[next >> 2]}:`))) return;
    const plan = this.ahead.layout(memory, next);
    this.job = { key: this.second.mapKey(plan.memory, plan.map), work: this.raise(plan.memory, plan.map), spent: 0 };
  }

  /** Builds the area the player was last in while the opening plays, so CONTINUE has it ready. */
  warm(memory: Memory, group: number, number: number): void {
    // A build that reads the running game means nothing once the game is back at its title.
    if (this.job?.live) this.drop();
    if (this.job) { const land = this.advance(IDLE * 2); if (land) this.keep(land); return; }
    if (this.warmed) return;
    this.warmed = true;
    const next = this.ahead.header(memory, group, number);
    if (next !== null) this.begin(memory, next);
  }
  private warmed = false;

  /** Gets the battlefield ready while the screen is still closing over the map. */
  brace(memory: Memory, map: MapView, place: Setting): void {
    const was = this.glade?.scene, scene = this.ground(memory, map, place);
    if (scene && scene !== was) this.finish.ready(this.renderer, scene.group, this.lens, this.arena);
  }

  private keep(land: Land | Hall): void {
    this.lands.push(land);
    const squares = () => this.lands.reduce((n, l) => n + l.plan.wide * l.plan.tall, 0);
    while (this.lands.length > 2 && squares() > ROOMY) {
      const spare = (l: Land | Hall) => l !== this.land && l !== land, far = this.lands.findIndex((l) => spare(l) && !this.beside.includes(l as Land)), at = far < 0 ? this.lands.findIndex(spare) : far;
      if (at < 0) break;
      const [gone] = this.lands.splice(at, 1);
      this.beside = this.beside.filter((l) => l !== gone);
      gone?.dispose();
    }
    if (this.land) this.surround(this.land);
  }

  /** The joined areas that are drawn around the hero's own. */
  private beside: Land[] = [];
  /** Puts every joined area that is ready in its place, so the country goes on past the edge and no house is cut in half. */
  private surround(land: Land | Hall): void {
    const was = this.beside;
    this.beside = [];
    if (land instanceof Land) land.border((join) => {
      const other = this.lands.filter((l): l is Land => l instanceof Land && l !== land && l.plan.key.startsWith(`${join.place}:`)).at(-1);
      if (!other || this.beside.includes(other)) return false;
      other.group.position.set(join.x, 0, join.z);
      other.alone();
      this.outside.add(other.group);
      this.beside.push(other);
      return true;
    });
    land.group.position.set(0, 0, 0);
    for (const l of was) if (l !== land && !this.beside.includes(l)) l.group.removeFromParent();
  }

  private enter(land: Land | Hall, shift: { x: number; z: number } | null = null): Land | Hall {
    const { x, z } = land.group.position;
    if (this.beside.includes(land as Land)) shared.origin.value.add(new Vector2(x, z)); else if (shift) shared.origin.value.add(new Vector2(shift.x, shift.z)); else if (this.land?.plan.key.split(':')[0] !== land.plan.key.split(':')[0]) shared.origin.value.set(0, 0);
    this.land?.group.removeFromParent();
    this.outside.add(land.group);
    this.land = land;
    const at = this.lands.indexOf(land);
    if (at >= 0) this.lands.splice(at, 1);
    this.keep(land);
    this.last = 0;
    return land;
  }

  private aloft = false;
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
      const person = a.person || (a.h === 32 && a.w <= 32), size = (a.size ?? 1) * (person ? PEOPLE : 1), x = map.heroX + BORDER + (a.x + a.w / 2 - map.left) / 16, z = map.heroY + BORDER + (a.y + a.h - map.top) / 16, wide = (a.w / 16) * size, tall = (a.h / 16) * size * UPRIGHT, y = land.footAt(x, z, a.hero === true && this.aloft), fixed = a.fixed && land instanceof Hall ? land.spot(x, z) : null;
      f.mesh.visible = true;
      // The game has already darkened its people, and the finished picture is darkened again.
      f.mesh.material.color.setScalar(fade > 0.15 && fade < 1 ? fade ** -2.2 : 1);
      f.mesh.castShadow = !fixed && (a.shadow || person);
      f.mesh.scale.set(wide, tall, 1);
      f.mesh.position.set(x, y + tall / 2 - 0.02, z - 0.12 - (a.behind ? 0.4 : 0) + used * 0.0005);
      // Nearer along the line of sight: the same place in the picture, but clear of the surface behind.
      if (fixed) f.mesh.position.set(x, fixed.y + tall / 2 + NUDGE * Math.tan(PITCH), fixed.z + NUDGE + used * 0.0005);
      if (!a.hero) continue;
      this.hidden += ((land.hides(x, z) ? 1 : 0) - this.hidden) * (1 - 0.88 ** (this.step * 60));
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

  private watch(now: number): void {
    const took = now - this.last;
    this.last = now;
    this.step = took > 250 ? 1 / 60 : Math.max(0, Math.min(0.1, took / 1000));
    const built = this.building;
    this.building = false;
    if (took <= 0 || took > 250 || built) return;
    this.pace.saw(took);
    this.report.frame = this.pace.frame;
    this.apply();
  }
}
