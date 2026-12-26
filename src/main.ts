import './style.css';
import type mGBA from '@thenick775/mgba-wasm';
import type { mGBAEmulator } from '@thenick775/mgba-wasm';
import { Black } from './black';
import { DepthView } from './depth';
import { type Art, type Look, type Part, PRESETS, dress, loadLook, preview, saveLook, supportsHero } from './hero';
import { Loading } from './loading';
import { identify, readRom } from './rom';
import { claimTab, lastGame, shelve } from './shelf';
import { TouchPad } from './touch';
import { keep, keepFile, recall, restore } from './vault';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};
const canvas = $<HTMLCanvasElement>('screen');
const picker = $<HTMLInputElement>('rom');
const status = $('status');
const speed = $<HTMLSelectElement>('speed');
const slot = $<HTMLSelectElement>('slot');
const pause = $<HTMLButtonElement>('pause');
const page = document.body.dataset;
const say = (text: string, stay = false) => {
  const repeated = status.textContent === text && status.getAnimations().length > 0;
  status.textContent = text;
  status.toggleAttribute('data-stay', stay);
  if (stay) loading.gone();
  // On a phone the words sit over the game, so they show for a moment and go. Holding A repeats the same words every frame.
  if (!page.touch || !page.playing || repeated) return;
  for (const old of status.getAnimations()) old.cancel();
  if (!stay) status.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.05, 0.85, 1] }, 3500);
};
const report = (e: unknown) => say(e instanceof Error ? e.message : 'Something went wrong.', true);

const BUTTONS = ['A', 'B', 'L', 'R', 'Start', 'Select', 'Up', 'Down', 'Left', 'Right'] as const;
type Button = (typeof BUTTONS)[number];
const KEYS: Record<string, Button> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  KeyX: 'A', KeyZ: 'B', KeyA: 'L', KeyS: 'R', Enter: 'Start', Backspace: 'Select',
};
const PAD: readonly (readonly [number, Button])[] = [
  [0, 'A'], [1, 'B'], [2, 'B'], [4, 'L'], [5, 'R'], [8, 'Select'], [9, 'Start'], [12, 'Up'], [13, 'Down'], [14, 'Left'], [15, 'Right'],
];

// The view looks for the game twice, because its memory can still move while a save opens. The cover stays up for both.
const LOOK_AGAIN = 1500, SETTLED = LOOK_AGAIN + 200;

let gba: mGBAEmulator | null = null;
let running = false;
let paused = false;
let syncTimer = 0;
let mine = false;
let opening = false;
let restart: (() => Promise<void>) | null = null;
const look: Look = loadLook();
const view = $<HTMLCanvasElement>('view');
const black = new Black();
const camera = new DepthView(view, black, look);
const loading = new Loading($('loading'), black, look, () => {
  // Once the game runs, the view decides when to give up looking for it.
  if (startedAt !== Infinity) return;
  opening = false;
  say('This is taking too long. Reload the page to try again.', true);
});
const artReady = black.load().then(() => { $<HTMLOptionElement>('black-hero').hidden = !black.ready; });
const fromKeys = new Set<Button>(), fromPad = new Set<Button>(), down = new Set<Button>();
const touch = new TouchPad($('pad'), () => applyInput());

async function persist(m: mGBAEmulator): Promise<void> {
  try { await m.FSSync(); } catch { say('Could not store your save in this browser. Use Download save now.', true); }
}

async function boot(): Promise<mGBAEmulator> {
  if (gba) return gba;
  if (!crossOriginIsolated) throw new Error('The emulator needs an isolated page. Start it with npm run dev.');
  const url = `${location.origin}/emulator/mgba.wrapper.js`;
  const { default: create } = (await import(/* @vite-ignore */ url)) as { default: typeof mGBA };
  const loader = {
    canvas,
    instantiateWasm: (imports: WebAssembly.Imports, ready: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      const memory = Object.values(imports).flatMap((g) => Object.values(g)).find((v) => v instanceof WebAssembly.Memory);
      WebAssembly.instantiateStreaming(fetch('/emulator/mgba.wasm'), imports).then((r) => {
        if (memory instanceof WebAssembly.Memory) camera.attach(memory);
        ready(r.instance, r.module);
      }).catch(report);
      return {};
    },
  };
  const m = await create(loader);
  await m.FSInit();
  m.toggleInput(false);
  m.setCoreSettings({ autoSaveStateTimerIntervalSeconds: 10 });
  m.addCoreCallbacks({
    saveDataUpdatedCallback: () => {
      clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        void persist(m);
        const data = m.getSave(), name = m.saveName?.split('/').pop();
        if (data && name) void keep(name, data);
      }, 400);
    },
    autoSaveStateCapturedCallback: () => {
      const auto = m.getAutoSaveState(), name = auto?.autoSaveStateName.split('/').pop();
      if (auto && name) void keep(name, auto.data);
    },
    coreCrashedCallback: () => say('The game crashed. Load a save state or open the ROM again.', true),
  });
  gba = m;
  return m;
}

function applyInput(): void {
  if (!gba || !running) return;
  for (const b of BUTTONS) {
    const want = !loading.up && (fromKeys.has(b) || fromPad.has(b) || touch.held.has(b));
    if (want === down.has(b)) continue;
    if (want && b === 'A') { const reason = camera.stopsSurf(); if (reason) { say(reason); continue; } }
    if (want) { down.add(b); gba.buttonPress(b); } else { down.delete(b); gba.buttonUnpress(b); }
  }
}

function pollPad(): void {
  fromPad.clear();
  for (const p of navigator.getGamepads()) {
    if (!p) continue;
    for (const [i, b] of PAD) if (p.buttons[i]?.pressed) fromPad.add(b);
    const [x = 0, y = 0] = p.axes;
    if (x < -0.5) fromPad.add('Left');
    if (x > 0.5) fromPad.add('Right');
    if (y < -0.5) fromPad.add('Up');
    if (y > 0.5) fromPad.add('Down');
  }
  if (fromPad.size && !page.controller) { page.controller = 'true'; touch.clear(); }
  applyInput();
  requestAnimationFrame(pollPad);
}

/** One at a time, because two games starting together would share one emulator and one loading screen. */
async function once(work: () => Promise<void>): Promise<void> {
  if (opening) return;
  opening = true;
  startedAt = Infinity;
  try { await work(); } finally { opening = false; }
}

const open = (file: File) => once(async () => {
  loading.step('Reading your game', 0.1);
  say('Reading…');
  const rom = await readRom(file);
  mine = mine || await claimTab();
  restart = () => once(() => start(rom, false));
  await start(rom, true);
  await shelve(file).catch(() => say('Playing, but this browser could not remember the game for next time'));
});

async function carryOn(): Promise<void> {
  const file = await lastGame();
  if (!file || running) return;
  mine = await claimTab();
  if (mine) await open(file);
  else say('The game is already open in another tab.');
}

async function start(rom: Uint8Array<ArrayBuffer>, resume: boolean): Promise<void> {
  loading.step('Starting up', 0.3);
  const info = await identify(rom);
  const m = await boot();
  loading.step('Finding your saves', 0.5);
  if (resume) {
    await restore(m);
    // The browser can come back with an old copy after a crash. The file is written on every change, so it wins.
    const kept = await recall('hero.json');
    if (kept) { localStorage.setItem('hero-4', await kept.text()); Object.assign(look, loadLook()); }
  }
  loading.step('Unpacking the artwork', 0.7);
  await artReady;
  if (look.art === 'black' && !black.ready) look.art = 'game';
  const heroReady = info.code === 'BPEE' && supportsHero(rom);
  const played = heroReady ? dress(rom, look) : rom;
  source = heroReady ? rom : null;
  const name = `${info.code || 'GAME'}-${info.sha1.slice(0, 8)}.gba`;
  await new Promise<void>((done) => { m.uploadRom(new File([played], name), done); });
  const { gamePath, savePath, autosave } = m.filePaths(), found = resume && m.FS.analyzePath(`${autosave}/${name.replace('.gba', '_auto.ss')}`).exists;
  m.setCoreSettings({ restoreAutoSaveStateOnLoad: found });
  const sharedSave = info.code === 'BPEE' && !info.label.endsWith('unmodified') ? `${savePath}/emerald-modded.sav` : undefined;
  // Browsers pause drawing in a hidden tab, so the cover has to be up before the game's own picture can appear.
  $('stage').dataset.finding = String(camera.on);
  if (!m.loadGame(`${gamePath}/${name}`, sharedSave)) throw new Error('The emulator could not start that game.');
  running = true;
  startedAt = lostAt = performance.now();
  loading.step('Entering the world', 0.9);
  page.playing = 'true';
  options(false);
  paused = false;
  camera.reset();
  setTimeout(() => camera.reset(), LOOK_AGAIN);
  pause.textContent = 'Pause';
  m.setFastForwardMultiplier(Number(speed.value));
  for (const el of document.querySelectorAll<HTMLButtonElement>('.needs-game')) el.disabled = false;
  $('details').textContent = `${info.label}. Code ${info.code}, revision ${info.revision}, SHA-1 ${info.sha1}${info.headerOk ? '' : ', header checksum is wrong'}`;
  say(found ? 'Playing from where you left off' : 'Playing');
  canvas.focus();
}

picker.addEventListener('change', () => {
  const f = picker.files?.[0];
  if (f) open(f).catch(report);
  picker.value = '';
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f) open(f).catch(report);
});

const onControl = (e: Event) => e.target instanceof HTMLElement && e.target.closest('select, button, input') !== null;
addEventListener('keydown', (e) => {
  if (!running || onControl(e) || e.metaKey || e.ctrlKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && !loading.up) gba?.setFastForwardMultiplier(4);
    return;
  }
  const b = KEYS[e.code];
  if (b) { e.preventDefault(); fromKeys.add(b); applyInput(); }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') gba?.setFastForwardMultiplier(Number(speed.value));
  const b = KEYS[e.code];
  if (b) { fromKeys.delete(b); applyInput(); }
});
addEventListener('blur', () => {
  fromKeys.clear();
  touch.clear();
  applyInput();
  gba?.setFastForwardMultiplier(Number(speed.value));
});

speed.addEventListener('change', () => { gba?.setFastForwardMultiplier(Number(speed.value)); canvas.focus(); });
pause.addEventListener('click', () => {
  if (!gba) return;
  paused = !paused;
  if (paused) gba.pauseGame(); else gba.resumeGame();
  pause.textContent = paused ? 'Resume' : 'Pause';
  canvas.focus();
});
$('save-state').addEventListener('click', () => {
  if (!gba) return;
  const n = slot.value, ok = gba.saveState(Number(n)), game = gba.gameName?.split('/').pop()?.replace('.gba', '');
  say(ok ? `Saved to slot ${n}` : 'Could not save that state');
  if (ok) {
    void persist(gba);
    if (game) void keepFile(gba, `${game}.ss${n}`).then((safe) => { say(safe ? `Saved to slot ${n}, with a copy on your Mac` : `Saved to slot ${n}, in this browser only`); });
  }
  canvas.focus();
});
$('load-state').addEventListener('click', () => {
  say(gba?.loadState(Number(slot.value)) ? `Loaded slot ${slot.value}` : `Slot ${slot.value} is empty`);
  canvas.focus();
});
$('download').addEventListener('click', () => {
  const data = gba?.getSave();
  if (!data) { say('Save inside the game first.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([new Uint8Array(data)]));
  a.download = gba?.saveName?.split('/').pop() ?? 'game.sav';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
function options(open: boolean): void {
  if (open) page.sheet = 'open'; else delete page.sheet;
  $('options').textContent = open ? 'Close' : 'Settings';
  $('options').setAttribute('aria-expanded', String(open));
  touch.clear();
}
$('options').addEventListener('click', () => { options(!page.sheet); canvas.focus(); });
const coarse = matchMedia('(pointer: coarse)');
if (coarse.matches) page.touch = 'true';
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { page.touch = 'true'; delete page.controller; } }, { capture: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) touch.clear(); });
$('full').hidden = !document.fullscreenEnabled;
$('full').addEventListener('click', () => { $('play').requestFullscreen().catch(() => say('Full screen is not available here.')); canvas.focus(); });
$<HTMLSelectElement>('filter').addEventListener('change', (e) => {
  $('stage').dataset.filter = (e.currentTarget as HTMLSelectElement).value;
  canvas.focus();
});
pollPad();

let tick = 0;
let source: Uint8Array<ArrayBuffer> | null = null;
let dressed: Uint8Array<ArrayBuffer> | null = null;
function showLook(): void {
  for (const el of document.querySelectorAll<HTMLInputElement>('[data-part]')) el.value = look.colours[el.dataset.part as Part];
  $<HTMLSelectElement>('art').value = look.art;
  $('presets').hidden = $('colours').hidden = look.art !== 'recolour';
  dressed = source ? dress(source, look) : null;
  preview($<HTMLCanvasElement>('portrait'), look, tick, dressed, black);
}
$<HTMLSelectElement>('art').addEventListener('change', (e) => { look.art = (e.currentTarget as HTMLSelectElement).value as Art; changeLook(); canvas.focus(); });
function changeLook(): void {
  saveLook(look);
  void keep('hero.json', JSON.stringify(look));
  showLook();
  if (dressed) camera.wear(dressed);
}
for (const el of document.querySelectorAll<HTMLInputElement>('[data-part]')) {
  el.addEventListener('input', () => { look.colours[el.dataset.part as Part] = el.value; changeLook(); });
  el.addEventListener('change', () => canvas.focus());
}
for (const [name, preset] of Object.entries(PRESETS)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.addEventListener('click', () => { Object.assign(look, structuredClone(preset)); changeLook(); canvas.focus(); });
  $('presets').append(b);
}
setInterval(() => { tick++; if (!$('hero').hidden) preview($<HTMLCanvasElement>('portrait'), look, tick, dressed, black); }, 180);
let sure = 0;
$('title').addEventListener('click', (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  clearTimeout(sure);
  if (b.dataset.sure) {
    delete b.dataset.sure;
    b.textContent = 'Title screen';
    restart?.().catch(report);
    return;
  }
  b.dataset.sure = 'yes';
  b.textContent = 'Leave this spot?';
  say('Save state first if you want to come back here.');
  sure = window.setTimeout(() => { delete b.dataset.sure; b.textContent = 'Title screen'; }, 4000);
});

$<HTMLSelectElement>('camera').addEventListener('change', (e) => { const v = (e.currentTarget as HTMLSelectElement).value; camera.on = v !== 'classic'; camera.solid3d = v === '3d'; canvas.focus(); });
$<HTMLSelectElement>('time').addEventListener('change', (e) => {
  const v = (e.currentTarget as HTMLSelectElement).value;
  camera.sky.hour = v === 'auto' ? 'auto' : Number(v);
  canvas.focus();
});
let lostAt = 0, found = true, startedAt = Infinity;
function drawView(): void {
  view.hidden = !(running && camera.draw());
  // The original picture sits underneath, so keep it covered until the 3D view has found the game.
  const searching = running && camera.searching;
  if (searching && found) lostAt = performance.now();
  found = !searching;
  if (running) $('stage').dataset.finding = String(searching && performance.now() - lostAt < (source ? 60_000 : 8000));
  if (loading.up && running && performance.now() - startedAt > SETTLED && $('stage').dataset.finding !== 'true') { loading.step('Ready', 1); loading.leave(); }
  const choice = running && source ? camera.choosing() : null;
  if (choice && (choice !== look.slot || $('hero').hidden)) {
    look.slot = choice;
    changeLook();
  }
  $('hero').hidden = !choice;
  requestAnimationFrame(drawView);
}
drawView();
carryOn().catch(report);
if (import.meta.env.DEV) Object.assign(window, { lab: { camera, loading } });
