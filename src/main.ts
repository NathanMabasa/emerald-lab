import './style.css';
import type mGBA from '@thenick775/mgba-wasm';
import type { mGBAEmulator } from '@thenick775/mgba-wasm';
import { Black } from './black';
import { DepthView } from './depth';
import { Online } from './online';
import { letter } from './letters';
import { careful, choices, when } from './settings';
import { type Look, loadLook, saveLook, supportsHero } from './hero';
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
const pause = $<HTMLButtonElement>('pause');
const slots = $('slots');
const page = document.body.dataset;
/** Set by the iPhone and Mac app before the page loads. */
const app = (window as { emeraldApp?: 'phone' | 'mac' }).emeraldApp;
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

const BUTTONS = ['A', 'B', 'Start', 'Select', 'Up', 'Down', 'Left', 'Right'] as const;
type Button = (typeof BUTTONS)[number];
const KEYS: Record<string, Button> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  KeyX: 'A', KeyZ: 'B', Enter: 'Start', Backspace: 'Select',
};
const PAD: readonly (readonly [number, Button])[] = [
  [0, 'A'], [1, 'B'], [2, 'B'], [8, 'Select'], [9, 'Start'], [12, 'Up'], [13, 'Down'], [14, 'Left'], [15, 'Right'],
];

// The view looks for the game twice, because its memory can still move while a save opens. The cover stays up for both.
const LOOK_AGAIN = 1500, SETTLED = LOOK_AGAIN + 200, AFTER_SAVE_MS = 1500, JOIN_MS = 60_000;
/** Emerald time: one clock for everyone online, two hours ahead of UTC, wherever they are and whatever their Time setting says. */
const SHARED_ZONE = 2;

let gba: mGBAEmulator | null = null;
let running = false;
let paused = false;
let emerald = false;
let lettered = false;
let syncTimer = 0;
let mine = false;
let opening = false;
let missing = false;
let restart: (() => Promise<void>) | null = null;
let cartridge: Uint8Array | null = null;
const look: Look = loadLook();
const lookChoice = document.getElementById('look') as HTMLSelectElement;
const view = $<HTMLCanvasElement>('view');
const black = new Black();
const camera = new DepthView(view, black, look);
const loading = new Loading($('loading'), black, () => {
  // Once the game runs, the view decides when to give up looking for it.
  if (startedAt !== Infinity) return;
  opening = false;
  say('This is taking too long. Reload the page to try again.', true);
});
const artReady = black.load();
const fromKeys = new Set<Button>(), fromPad = new Set<Button>(), down = new Set<Button>();
const touch = new TouchPad($('pad'), () => applyInput());

async function persist(m: mGBAEmulator): Promise<void> {
  try { await m.FSSync(); } catch { say('Could not store your save in this browser. Use Download save now.', true); }
}

/** In the app these files are the only lasting copy, so the player has to know when one is not written. */
let failing = false;
async function store(name: string, data: Uint8Array | string): Promise<void> {
  let kept = await keep(name, data);
  if (!app) return;
  if (!kept) { await new Promise((next) => setTimeout(next, 1500)); kept = await keep(name, data); }
  if (kept !== failing) return;
  failing = !kept;
  say(kept ? 'Saving works again.' : 'Your progress is not being saved. Close the app and open it again.', !kept);
}

async function storePlace(m: mGBAEmulator): Promise<void> {
  const auto = m.getAutoSaveState(), name = auto?.autoSaveStateName.split('/').pop();
  if (auto && name) await store(name, auto.data);
}

/** Keeps this exact spot now. The emulator only announces the ones it takes on its own, so this one is stored here. */
async function holdPlace(m: mGBAEmulator): Promise<boolean> {
  if (!m.forceAutoSaveState()) return false;
  await storePlace(m);
  return true;
}

async function boot(): Promise<mGBAEmulator> {
  if (gba) return gba;
  if (!crossOriginIsolated) throw new Error('The emulator needs an isolated page. Start it with npm run dev.');
  const url = new URL('/emulator/mgba.wrapper.js', location.href).href;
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
      unsaved = false;
      savedAt = performance.now();
      clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        void persist(m);
        const data = m.getSave(), name = m.saveName?.split('/').pop();
        if (data && name) void store(name, data);
      }, 400);
    },
    autoSaveStateCapturedCallback: () => {
      void storePlace(m);
    },
    coreCrashedCallback: () => say('The game crashed. Load a save state or open the ROM again.', true),
  });
  gba = m;
  return m;
}

const wanted = (b: Button) => fromKeys.has(b) || fromPad.has(b) || touch.held.has(b);
/** Buttons still held from before a screen changed. They count again once they have been let go. */
const stale = new Set<Button>();
const chosen = new Set<Button>();

function applyInput(): void {
  if (!gba || !running) return;
  const { chooser, start: menu } = camera, asking = chooser.open ? chooser : menu.open ? menu : null;
  for (const b of BUTTONS) {
    if (!wanted(b)) { stale.delete(b); chosen.delete(b); }
    if (asking && !loading.up && wanted(b) && !stale.has(b) && !chosen.has(b)) { chosen.add(b); asking.press(b); }
    const want = !loading.up && !asking && !stale.has(b) && wanted(b);
    if (want === down.has(b)) continue;
    if (want && b === 'A') { const reason = camera.stopsSurf(); if (reason) { say(reason); continue; } }
    if (want) { down.add(b); gba.buttonPress(b); } else { down.delete(b); gba.buttonUnpress(b); }
  }
}

/** Presses a button for the player: long enough for the game to notice, then a rest so the next press is a new one. */
let tapping = false;
function tap(b: Button): void {
  if (tapping) return;
  tapping = true;
  gba?.buttonPress(b);
  setTimeout(() => { gba?.buttonUnpress(b); setTimeout(() => { tapping = false; }, 90); }, 70);
}

/** Buttons held while the screen changes belong to the screen before. */
function letGo(): void {
  for (const b of BUTTONS) if (wanted(b)) stale.add(b);
  touch.clear();
}

/** The emulator keeps the player's place every ten seconds. That waits until the story is on screen, or the title would replace it. */
let keeping = false, unsaved = false, savedAt = 0;
function stopKeeping(): void {
  keeping = false;
  gba?.setCoreSettings({ autoSaveStateEnable: false });
}
function keepPlace(): void {
  if (!gba || !running || !cartridge) return;
  if (keeping && (camera.opening || unsaved)) stopKeeping();
  if (unsaved || !camera.travelling) return;
  if (!keeping) { keeping = true; gba.setCoreSettings({ autoSaveStateEnable: true }); }
  // CONTINUE opens this place, so it must never be older than the player's own save.
  if (savedAt && performance.now() - savedAt > AFTER_SAVE_MS) { savedAt = 0; void holdPlace(gba); }
}

/** Adds ONLINE to the game's start menu, and lets CONTINUE go back to the exact spot. */
function askStart(): void {
  const { start: menu } = camera, now = running && emerald ? camera.menu() : null;
  if (menu.open !== (now !== null)) {
    letGo();
    if (now) menu.begin(now, gba?.getAutoSaveState() != null); else menu.end();
    applyInput();
  }
  const { choice } = menu;
  if (!now?.ready || choice === null) return;
  if (choice === 'online') { menu.choice = null; goOnline(); return; }
  if (choice === 'back') { tap('B'); return; }
  if (choice === 'resume') {
    if (gba?.loadAutoSaveState()) { unsaved = false; return; }
    if (now.kind) { menu.choice = 0; return; }
    menu.choice = null;
    say('That place could not be opened. Try a save slot in Settings.', true);
    return;
  }
  if (now.item !== choice) { tap(now.item < choice ? 'Down' : 'Up'); return; }
  // A new story must not take the place of an old one until the player saves it.
  if (choice === (now.kind ? 1 : 0) && (now.kind || gba?.getAutoSaveState())) { unsaved = true; say('Save inside the game to keep this new story.'); }
  tap('A');
}

const online = new Online((text) => camera.tell(text));
let joining = false;
let joinTimer = 0;
/** Emerald's opening is meant to be seen as it is, so nothing covers it before the story starts. */
let opened = false;
function goOnline(): void {
  if (!cartridge || joining) return;
  joining = true;
  loading.show(cartridge);
  loading.step('Online', 0.35);
  joinTimer = window.setTimeout(() => { leaveOnline(); say('Game Center did not answer. Check your internet and try again.'); }, JOIN_MS);
  // Signing in to Apple can take a while, and that is the player's time.
  online.signingIn = () => clearTimeout(joinTimer);
  void online.join().then((problem) => {
    if (!joining) return;
    clearTimeout(joinTimer);
    joining = false;
    loading.leave();
    if (problem !== null) { if (problem) say(problem); return; }
    loading.step('Online', 1);
    camera.tell(`You are online. It is ${emeraldTime()} Emerald time.`);
    // Back to where the player last was, or into a new story if there is none.
    if (camera.start.open) camera.start.choice = gba?.getAutoSaveState() ? 'resume' : camera.menu()?.kind ? 0 : camera.start.choice ?? 0;
  });
}

function emeraldTime(): string { return new Date(Date.now() + SHARED_ZONE * 3_600_000).toISOString().slice(11, 16); }

/** Whether CONTINUE would bring the player back to this spot. */
function safe(): boolean { return !unsaved && (keeping || !camera.travelling); }

function leaveOnline(): void {
  const cover = joining;
  clearTimeout(joinTimer);
  joining = false;
  online.leave();
  if (cover) loading.leave();
}

/** Set while a new story is choosing its character, until that story starts and can remember it. */
let fresh = false;

/** Every story keeps its own character. Playing another one must not change who the first belongs to. */
function dress(): void {
  if (!running || !emerald) return;
  if (camera.start.open) { fresh = false; return; }
  const story = camera.story();
  if (!story) return;
  if (fresh || (black.ready && !story.art)) camera.markArt(look.art);
  const art = !black.ready ? 'game' : fresh ? look.art : story.art ?? look.art;
  fresh = false;
  if (look.slot !== story.slot || look.art !== art) wear({ art, slot: story.slot });
}

function wear(next: Look): void {
  Object.assign(look, next);
  saveLook(look);
  if (black.ready) void store('hero.json', JSON.stringify(look));
  showLook();
}

function showLook(): void {
  if (lookChoice.value === look.art) return;
  lookChoice.value = look.art;
  lookChoice.dispatchEvent(new Event('change'));
}

/** Runs our own character screen while the game asks boy or girl, and gives the game its answer. */
function askWho(): void {
  const { chooser } = camera, gender = running && emerald ? camera.choosing() : null, asked = camera.on ? gender : null;
  if (gender) fresh = true;
  if (gender && !asked && look.slot !== gender) wear({ ...look, slot: gender });
  chooser.fingers = 'touch' in page && !('controller' in page);
  if (chooser.open !== (asked !== null)) {
    letGo();
    if (asked) chooser.begin(); else chooser.end();
    page.choosing = String(asked !== null);
    applyInput();
  }
  if (!asked) return;
  const { answer, slot } = chooser;
  if (asked !== slot) { tap(slot === 'girl' ? 'Down' : 'Up'); return; }
  if (!answer) return;
  if (look.art !== answer.art || look.slot !== answer.slot) wear(answer);
  tap('A');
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
  if (!app) await shelve(file).catch(() => say('Playing, but this browser could not remember the game for next time'));
});

async function carryOn(): Promise<void> {
  if (app) {
    loading.step('Reading your game', 0.1);
    // The app sees this too, and opens the game again from its own server.
    if (!crossOriginIsolated && location.protocol === 'emerald:') return;
    const r = await fetch('/art/emerald.gba');
    if (!r.ok) throw new Error('This copy of the app has no game inside. Build it again with npm run app.');
    await open(new File([await r.arrayBuffer()], 'emerald.gba'));
    return;
  }
  const file = await lastGame();
  if (!file || running) return;
  mine = await claimTab();
  if (mine) await open(file);
  else say('The game is already open in another tab.');
}

async function start(rom: Uint8Array<ArrayBuffer>, resume: boolean): Promise<void> {
  loading.step('Starting up', 0.3);
  loading.show(null);
  cartridge = supportsHero(rom) ? rom : null;
  leaveOnline();
  // The game before this one keeps going until the new one loads, and must not be saved over the player's place.
  running = false;
  stopKeeping();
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
  if (!black.ready) { missing ||= Boolean(app) || look.art === 'black'; look.art = 'game'; }
  showLook();
  emerald = info.code === 'BPEE' && supportsHero(rom);
  if (emerald && !lettered) { lettered = true; letter($('sheet'), rom); letter($('options'), rom); }
  const name = `${info.code || 'GAME'}-${info.sha1.slice(0, 8)}.gba`;
  await new Promise<void>((done) => { m.uploadRom(new File([rom], name), done); });
  const { gamePath, savePath, autosave } = m.filePaths(), found = resume && !cartridge && m.FS.analyzePath(`${autosave}/${name.replace('.gba', '_auto.ss')}`).exists;
  // Emerald opens on its title, where CONTINUE brings the place back.
  m.setCoreSettings({ restoreAutoSaveStateOnLoad: found, autoSaveStateEnable: !cartridge });
  const sharedSave = info.code === 'BPEE' && !info.label.endsWith('unmodified') ? `${savePath}/emerald-modded.sav` : undefined;
  // Browsers pause drawing in a hidden tab, so the cover has to be up before the game's own picture can appear.
  $('stage').dataset.finding = String(camera.on);
  if (!m.loadGame(`${gamePath}/${name}`, sharedSave)) throw new Error('The emulator could not start that game.');
  opened = cartridge !== null;
  unsaved = false;
  savedAt = 0;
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
  showSlots();
  $('details').textContent = `${info.label}. Code ${info.code}, revision ${info.revision}, SHA-1 ${info.sha1}${info.headerOk ? '' : ', header checksum is wrong'}`;
  if (missing) say('The new artwork could not be opened, so you have the original look for now. Close the app and open it again.', true);
  else say(found ? 'Playing from where you left off' : 'Playing');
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
const SLOTS = [1, 2, 3] as const;
const slotTimes = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem('slot-times') ?? '{}') as Record<string, number>; } catch { return {}; } };
function filled(n: number): boolean {
  const game = gba?.gameName?.split('/').pop()?.replace('.gba', '');
  return Boolean(gba && game && gba.FS.analyzePath(`${gba.filePaths().saveStatePath}/${game}.ss${n}`).exists);
}
function saveSlot(n: number): void {
  if (!gba) return;
  if (cartridge && camera.opening) { say('Start playing first, then save your spot.'); return; }
  const ok = gba.saveState(n), game = gba.gameName?.split('/').pop()?.replace('.gba', '');
  if (!ok) { say('Could not save here. Try again.'); return; }
  void persist(gba);
  localStorage.setItem('slot-times', JSON.stringify({ ...slotTimes(), [n]: Date.now() }));
  showSlots();
  if (game) void keepFile(gba, `${game}.ss${n}`).then((safe) => { say(app ? (safe ? `Saved to slot ${n}` : 'Could not keep that save. Is this device full?') : safe ? `Saved to slot ${n}, with a copy on your Mac` : `Saved to slot ${n}, in this browser only`); });
}
function loadSlot(n: number): void {
  if (!gba?.loadState(n)) { say(`Slot ${n} could not be opened.`); return; }
  unsaved = false;
  fresh = false;
  options(false);
  say(`Loaded slot ${n}`);
  canvas.focus();
}
for (const n of SLOTS) {
  const row = document.createElement('li'), words = document.createElement('p'), name = document.createElement('b'), note = document.createElement('small');
  const button = (text: string) => Object.assign(document.createElement('button'), { type: 'button', textContent: text }), save = button('Save'), load = button('Load');
  name.textContent = `Slot ${n}`;
  save.setAttribute('aria-label', `Save to slot ${n}`);
  load.setAttribute('aria-label', `Load slot ${n}`);
  load.className = 'load';
  words.append(name, note);
  row.append(words, save, load);
  slots.append(row);
  careful(save, 'Replace?', () => filled(n), () => saveSlot(n));
  careful(load, () => (safe() ? 'Leave here?' : 'Lose progress?'), () => !cartridge || keeping || unsaved || Boolean(gba?.getAutoSaveState()), () => loadSlot(n));
}
function showSlots(): void {
  const times = slotTimes();
  [...slots.children].forEach((row, k) => {
    const n = k + 1, has = filled(n), at = times[n], note = row.querySelector('small'), [save, load] = row.querySelectorAll('button');
    if (note) note.textContent = !has ? 'Empty' : at ? when(at) : 'Saved';
    if (save) save.disabled = !running;
    if (load) load.disabled = !has;
  });
}
$('download').addEventListener('click', () => {
  const data = gba?.getSave();
  if (!data) { say('Save inside the game first.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([new Uint8Array(data)]));
  a.download = gba?.saveName?.split('/').pop() ?? 'game.sav';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('stage').addEventListener('pointerdown', (e) => {
  const box = view.getBoundingClientRect();
  const { chooser, start: menu } = camera, asking = chooser.open ? chooser : menu.open ? menu : null;
  if (asking && !loading.up) asking.touch((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
});
/** On a phone the panel covers the game, so the game waits behind it. */
let waiting = false;
function options(open: boolean): void {
  if (open) page.sheet = 'open'; else delete page.sheet;
  $('options').setAttribute('aria-label', open ? 'Close settings' : 'Settings');
  $('options').setAttribute('aria-expanded', String(open));
  if (open) showSlots();
  const wait = open && Boolean(page.touch) && running && !paused;
  if (wait && !waiting) gba?.pauseGame();
  if (!wait && waiting && !paused) gba?.resumeGame();
  waiting = wait;
  touch.clear();
}
$('options').addEventListener('click', () => { options(!page.sheet); canvas.focus(); });
if (app) { page.app = page.touch = app; $('status').textContent = ''; document.title = 'Emerald'; }
if (app === 'mac') page.controller = 'true';
if (matchMedia('(pointer: coarse)').matches) page.touch = 'true';
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { page.touch = 'true'; delete page.controller; } }, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  touch.clear();
  // Closing the game must bring the player back to this very spot, not one from ten seconds ago.
  if (keeping && gba) void holdPlace(gba);
});
$('loading').addEventListener('click', () => { if (joining) leaveOnline(); });
$('full').hidden = !document.fullscreenEnabled;
$('full').addEventListener('click', () => { $('play').requestFullscreen().catch(() => say('Full screen is not available here.')); canvas.focus(); });
$<HTMLSelectElement>('filter').addEventListener('change', (e) => {
  $('stage').dataset.filter = (e.currentTarget as HTMLSelectElement).value;
  canvas.focus();
});
pollPad();

careful($<HTMLButtonElement>('title'), () => (safe() ? 'Leave this spot?' : 'Lose what is not saved?'), () => true, () => void backToTitle().catch(report));
async function backToTitle(): Promise<void> {
  options(false);
  if (keeping && gba && !(await holdPlace(gba))) { say('Could not keep this spot, so nothing was changed. Try again.', true); return; }
  await restart?.();
}

$<HTMLSelectElement>('camera').addEventListener('change', (e) => { const v = (e.currentTarget as HTMLSelectElement).value; camera.on = v !== 'classic'; camera.solid3d = v === '3d'; canvas.focus(); });
$<HTMLSelectElement>('time').addEventListener('change', (e) => {
  const v = (e.currentTarget as HTMLSelectElement).value;
  camera.sky.hour = v === 'auto' ? 'auto' : Number(v);
  canvas.focus();
});
choices(speed, 'Speed', false);
lookChoice.value = look.art;
choices(lookChoice, 'Look', false);
lookChoice.addEventListener('change', () => {
  const art = lookChoice.value === 'black' ? 'black' : 'game';
  if (art === look.art) return;
  if (!black.ready || !camera.story()) { say(black.ready ? 'Start playing first, then choose your look.' : 'The new artwork could not be opened.'); showLook(); return; }
  camera.markArt(art);
  wear({ ...look, art });
});
for (const [id, name] of [['camera', 'View'], ['time', 'Time of day'], ['filter', 'Picture']] as const) choices($<HTMLSelectElement>(id), name);

let lostAt = 0, found = true, startedAt = Infinity;
function drawView(): void {
  view.hidden = !(running && camera.draw());
  // The original picture sits underneath, so keep it covered until the 3D view has found the game.
  const searching = running && camera.searching;
  if (!searching && camera.travelling) opened = false;
  if (searching && found) lostAt = performance.now();
  found = !searching;
  if (running) $('stage').dataset.finding = String(searching && !opened && performance.now() - lostAt < (emerald ? 60_000 : 8000));
  if (!joining && loading.up && running && performance.now() - startedAt > (opened ? 200 : SETTLED) && $('stage').dataset.finding !== 'true') { loading.step('Ready', 1); loading.leave(); }
  askStart();
  askWho();
  dress();
  keepPlace();
  if (online.on) online.share(camera.travelling ? camera.place() : null, performance.now());
  camera.friend = online.friend;
  camera.sky.shared = online.on ? SHARED_ZONE : null;
  document.body.dataset.online = String(online.on);
  requestAnimationFrame(drawView);
}
drawView();
carryOn().catch(report);
if (import.meta.env.DEV) Object.assign(window, { lab: { camera, loading, online, game: () => gba } });
