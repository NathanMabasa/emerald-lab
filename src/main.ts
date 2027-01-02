import { CALM_FPS, Calm, Comfort, type Phone } from './comfort';
import './style.css';
import type mGBA from '@thenick775/mgba-wasm';
import type { mGBAEmulator } from '@thenick775/mgba-wasm';
import { Black } from './black';
import { PLACES, Bout, type Reply } from './bout';
import { DepthView } from './depth';
import { Online } from './online';
import { letter } from './letters';
import { moodAt } from './moments';
import { PauseMenu } from './menu';
import { buzz } from './buzz';
import { careful, when } from './settings';
import { Sound } from './sound';
import { Steady } from './steady';
import { type Look, loadLook, saveLook, supportsHero } from './hero';
import { Loading } from './loading';
import { SHARED_ZONE, sharedTime } from './ride';
import { identify, readRom } from './rom';
import { claimTab, lastGame, shelve } from './shelf';
import { type Press, taps } from './taps';
import { TouchPad } from './touch';
import { erase, keep, keepFile, recall, restore } from './vault';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};
const canvas = $<HTMLCanvasElement>('screen');
const status = $('status');
const pause = $<HTMLButtonElement>('pause');
const slots = $('slots');
const page = document.body.dataset;
/** Set by the iPhone and Mac app before the page loads. */
declare global { interface Window { emeraldPhone?: Phone } }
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
const SOON = 15_000, HUNG_MS = 6000, STILL_MS = 1000, UNSEEN_MS = 30_000, PROVEN_BEATS = 60, CALM_BEATS = 600, MOST_REVIVES = 2, LOOK_AGAIN = 1500, SETTLED = LOOK_AGAIN + 200, BUILT_BY = 30_000, AFTER_SAVE_MS = 1500, JOIN_MS = 60_000, ENTER_MS = 60_000, PLACED_MS = 400, SETTLE_MS = 6000, MOST_TRIES = 4, ALIVE_BEATS = 4, QUIT_MS = 3000, SURE_MS = 20_000;
/** Online runs on South African time for everyone, wherever they are. It is two hours ahead of UTC all year. */
/** How much faster the game runs while it is only getting somewhere behind the loading screen. */
const HURRY = 8, NORMAL = 1;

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
let goThere: (() => Promise<void>) | null = null;
let cartridge: Uint8Array | null = null;
const look: Look = loadLook();
const view = $<HTMLCanvasElement>('view');
const black = new Black();
const camera = new DepthView(view, black, look);
camera.aloud = say;
const loading = new Loading($('loading'), () => {
  // Once the game runs, the view decides when to give up looking for it.
  if (startedAt !== Infinity) return;
  opening = false;
  say('This is taking too long. Reload the page to try again.', true);
});
const trip = { clock: sharedTime };
const artReady = black.load();
const fromKeys = new Set<Button>(), fromPad = new Set<Button>(), down = new Set<Button>();
const touch = new TouchPad($('pad'), () => applyInput());

async function persist(m: mGBAEmulator): Promise<void> {
  try { await m.FSSync(); } catch { say('Could not store your save in this browser. Use Download save now.', true); }
}

/** In the app these files are the only lasting copy, so the player has to know when one is not written. */
let failing = false;
async function store(name: string, data: Uint8Array | string): Promise<boolean> {
  let kept = await keep(name, data);
  if (!app) return kept;
  if (!kept) { await new Promise((next) => setTimeout(next, 1500)); kept = await keep(name, data); }
  if (kept !== failing) return kept;
  failing = !kept;
  say(kept ? 'Saving works again.' : 'Your progress is not being saved. Close the app and open it again.', !kept);
  return kept;
}

async function storePlace(m: mGBAEmulator): Promise<void> {
  const auto = m.getAutoSaveState(), name = auto?.autoSaveStateName.split('/').pop();
  if (!auto || !name) return;
  newest = { name, data: new Uint8Array(auto.data), beats };
  await store(name, newest.data);
}

/** Keeps this exact spot now. The emulator only announces the ones it takes on its own, so this one is stored here. */
async function holdPlace(m: mGBAEmulator): Promise<boolean> {
  if (!lively() || !m.forceAutoSaveState()) return false;
  await storePlace(m);
  return true;
}

/** The emulator ties these to the game that is open and forgets them with it, so every game that opens needs them again. */
function listen(m: mGBAEmulator): void {
  m.addCoreCallbacks({
    saveDataUpdatedCallback: () => {
      unsaved = false;
      savedAt = performance.now();
      // Opening a place can report this too, and nobody saves that soon after.
      if (savedAt - resumedAt > SETTLED) outdate();
      clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        void persist(m);
        const data = m.getSave(), name = m.saveName?.split('/').pop();
        if (data && name) void store(name, data);
      }, 400);
    },
    autoSaveStateCapturedCallback: () => {
      if (!reviving && lively()) void storePlace(m);
    },
    coreCrashedCallback: () => revive(),
  });
}

async function boot(): Promise<mGBAEmulator> {
  if (gba) return gba;
  // The colours beside the game's picture are copied from it, so the picture has to outlive the moment it is drawn.
  const context = canvas.getContext.bind(canvas) as (kind: string, options?: object) => RenderingContext | null;
  canvas.getContext = ((kind: string, options?: object) => context(kind, { ...options, preserveDrawingBuffer: true })) as typeof canvas.getContext;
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
  gba = m;
  return m;
}

/** True while a finger rests on the game's words, which hurries them along as holding A does. */
let resting = false;
const wanted = (b: Button) => fromKeys.has(b) || fromPad.has(b) || touch.held.has(b) || (b === 'A' && resting) || (b === 'B' && touch.far && camera.afoot);
/** Buttons still held from before a screen changed. They count again once they have been let go. */
const stale = new Set<Button>();
const chosen = new Set<Button>();

function applyInput(): void {
  if (!gba || !running) return;
  if (page.sheet) {
    // A controller has no Done to tap.
    if (wanted('B') && !stale.has('B')) { letGo(); options(null); }
    for (const b of BUTTONS) if (down.delete(b)) gba.buttonUnpress(b);
    if (!wanted('B')) stale.delete('B');
    return;
  }
  const { chooser, start: menu, starter } = camera, asking = chooser.open ? chooser : starter.open ? starter : menu.open ? menu : null;
  for (const b of BUTTONS) {
    if (!wanted(b)) { stale.delete(b); chosen.delete(b); }
    if (asking && !loading.up && wanted(b) && !stale.has(b) && !chosen.has(b)) { chosen.add(b); asking.press(b); }
    const want = !loading.up && !asking && !stale.has(b) && wanted(b);
    if (want === down.has(b)) continue;
    if (want && b === 'A') {
      if (camera.quitting) quitAt = performance.now();
      const met = camera.meetsWater();
      if (met) {
        stale.add(b);
        if (met === 'swim') camera.swim(); else camera.tell(met.stay);
        continue;
      }
    }
    if (want) { down.add(b); gba.buttonPress(b); } else { down.delete(b); gba.buttonUnpress(b); }
  }
}

/** Presses a button for the player: long enough for the game to notice, then a rest so the next press is a new one. */
let tapping = false;
/** A choice tapped while the last press was still finishing. It waits its turn instead of being lost. */
let early: (() => void) | null = null;
function tap(b: Button, then?: () => void, quick = false): void {
  if (tapping) return;
  tapping = true;
  gba?.buttonPress(b);
  setTimeout(() => { gba?.buttonUnpress(b); setTimeout(() => { tapping = false; then?.(); const next = early; early = null; next?.(); }, quick ? 40 : 90); }, quick ? 45 : 70);
}

/** Moves the game's own pointer round the battle until it is on the one tapped, then lets the move go. */
function take(who: number, tries = 4): void {
  if (camera.target === who) tap('A'); else if (tries) tap('Right', () => requestAnimationFrame(() => { if (camera.turn()?.ask === 'target') take(who, tries - 1); }));
}

const bout = new Bout($('bout'), answer);
function answer({ button, cursor, up }: Reply): void {
  if (loading.up || page.sheet) return;
  if (camera.entering) { camera.skipEntrance(); return; }
  const asked = page.bout;
  // Held only for the same question, so a quick tap through the text can never choose a move.
  if (tapping) { early = () => { if (page.bout === asked && camera.turn()?.ask === asked) answer({ button, cursor, up }); }; return; }
  if (asked === 'target' && cursor !== undefined) { take(PLACES[cursor] ?? 1); return; }
  if (cursor !== undefined) camera.point(cursor);
  if (up) tap('Up', () => { if (camera.turn()?.ask === 'yesno') tap('A'); }); else tap(button);
}
const sideways = matchMedia('(orientation: landscape)');
/** On a touch screen held sideways, a battle swaps the cross and buttons for choices you tap. */
function askTurn(): void {
  const turn = page.touch && sideways.matches && running && !loading.up ? camera.turn() : null, ask = turn?.ask ?? '';
  camera.besideFight = turn && turn.ask !== 'pad' ? bout : null;
  bout.show(turn);
  if (ask === (page.bout ?? '')) return;
  if (!page.bout || !ask || ask === 'pad' || page.bout === 'pad') letGo();
  if (ask) page.bout = ask; else delete page.bout;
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
const WHY = 'stopped', BROKEN = 'broken', REVIVES = 'revives';
/** The kept place that stops the game and has no good one before it. CONTINUE offers the save from the START menu instead, if there is one. */
let broken = sessionStorage.getItem(BROKEN), reviving = false, resumedAt = -Infinity;
type Place = { name: string; data: Uint8Array; beats: number };
/** The newest place, and the newest one the game is known to have run on from. Only the second may ever replace a place. */
let newest: Place | null = null, good: Place | null = null;
const lastOf = (name: string): string => name.replace('_auto.ss', '_last.ss'), outdated = (name: string): string => `outdated-${name}`;
/** A save from the START menu is newer than every place before it, and going back to one of those would lose it. */
function outdate(): void {
  newest = good = proving = null;
  const name = gba?.getAutoSaveState()?.autoSaveStateName.split('/').pop();
  if (name) localStorage.setItem(outdated(name), '1');
}
async function keepLast(name: string, data: Uint8Array): Promise<void> { if (await keep(lastOf(name), data)) localStorage.removeItem(outdated(name)); }
/** The game ran on from this place, so CONTINUE may open it. */
function trust(place: Place): void {
  good = place;
  if (broken === place.name) { broken = null; sessionStorage.removeItem(BROKEN); }
  if (localStorage.getItem(outdated(place.name))) void keepLast(place.name, place.data);
}
/**
 * The game has stopped for good. A stopped game reports it thousands of times a second and must not be kept as the
 * player's place, so it is reloaded at once. If the place CONTINUE opened did it, the last one known to run takes its turn.
 */
function revive(blame = performance.now() - resumedAt < SOON): void {
  if (reviving || !gba) return;
  reviving = true;
  running = false;
  const m = gba, back = good;
  // The emulator waits for this to return, so nothing here may ask anything of it yet, or both would wait for ever.
  setTimeout(() => void (async () => {
    m.quickReload();
    stopKeeping();
    let why = 'The game stopped and was started again. Choose CONTINUE to go on.';
    if (back) await putPlace(m, back.name, back.data); else if (blame) why = await stepBack(m);
    sessionStorage.setItem(WHY, why);
    sessionStorage.setItem(REVIVES, String(Number(sessionStorage.getItem(REVIVES)) + 1));
    // An emulator that has crashed locks the page when it is given a game again, so everything starts afresh.
    location.reload();
  })().catch(report));
}
let beat: number | null = null, beatAt = 0, looked = 0, beats = 0, blind = 0;
/** False once the game's clock has stood still for a moment. What is on screen then may be a game that has hung. */
const lively = (): boolean => performance.now() - beatAt < STILL_MS;
/** A game can also hang without a word. Its own clock tells: once it has run in a story, it never stands still this long. */
function watchBeat(now: number): void {
  const gap = now - looked, next = camera.beat;
  looked = now;
  if (!running || !emerald || paused || waiting || reviving || gap > 1000 || next === null || camera.opening && next !== -1) {
    beatAt = now;
    if (!running || camera.opening) { beats = 0; newest = null; }
    return;
  }
  // A dark scene can hide the game from us for a while, which says nothing about whether it runs. Only a place that never shows itself is given up.
  if (next === -1) {
    beatAt = now;
    if (!beats && resumedAt > 0 && (blind += gap) > UNSEEN_MS) revive(true);
    return;
  }
  blind = 0;
  if (next !== beat) {
    beat = next;
    beatAt = now;
    beats++;
    if (newest && beats - newest.beats > PROVEN_BEATS) { trust(newest); newest = null; }
    if (beats === CALM_BEATS) sessionStorage.removeItem(REVIVES);
    return;
  }
  if ((beats > 30 || now - resumedAt < SOON) && now - beatAt > HUNG_MS) revive();
}
async function putPlace(m: mGBAEmulator, name: string, data: Uint8Array): Promise<boolean> {
  if (!await store(name, data)) return false;
  m.FS.writeFile(`${m.filePaths().autosave}/${name}`, data);
  return true;
}
/** Puts the last place known to run where CONTINUE looks. Nothing is replaced or hidden until the one that would not open is kept beside it. */
async function stepBack(m: mGBAEmulator): Promise<string> {
  const same = 'That spot could not be opened. Nothing was changed. Choose CONTINUE to try again.';
  const place = m.getAutoSaveState(), name = place?.autoSaveStateName.split('/').pop();
  if (!place || !name || !await keep(name.replace('_auto.ss', '_lost.ss'), new Uint8Array(place.data))) return same;
  const last = localStorage.getItem(outdated(name)) ? null : await recall(lastOf(name)), data = last ? new Uint8Array(await last.arrayBuffer()) : null;
  if (data && !equal(data, place.data)) return await putPlace(m, name, data) ? 'That spot could not be opened. CONTINUE now goes to the one before it.' : same;
  sessionStorage.setItem(BROKEN, name);
  return 'That spot could not be opened. CONTINUE now uses your last save from the START menu, if you have one.';
}
const equal = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
function keepPlace(): void {
  if (!gba || !running || !cartridge) return;
  if (keeping && (camera.opening || unsaved)) stopKeeping();
  if (unsaved || (world === 'online' && !mayKeep) || !camera.travelling || camera.starter.open || camera.arriving && world === 'online') return;
  if (!keeping) { keeping = true; gba.setCoreSettings({ autoSaveStateEnable: true }); }
  // CONTINUE opens this place, so it must never be older than the player's own save.
  if (savedAt && lively() && performance.now() - savedAt > AFTER_SAVE_MS) { savedAt = 0; void holdPlace(gba); }
}

const isBroken = (path: string): boolean => broken !== null && path.endsWith(`/${broken}`);
/** Adds ONLINE to the game's start menu, and lets CONTINUE go back to the exact spot. */
function askStart(): void {
  const { start: menu } = camera, now = running && emerald && world === 'alone' ? camera.menu() : null;
  if (menu.open !== (now !== null)) {
    letGo();
    const place = now ? gba?.getAutoSaveState() : null;
    if (now) menu.begin(now, place != null && !(now.kind && isBroken(place.autoSaveStateName))); else menu.end();
    applyInput();
  }
  const { choice } = menu;
  if (!now?.ready || choice === null) return;
  if (choice === 'online') { menu.choice = null; goOnline(); return; }
  if (choice === 'settings') { menu.choice = null; letGo(); options('title'); return; }
  if (choice === 'back') { tap('B'); return; }
  if (choice === 'resume') {
    // The story opens behind the scenery, and only shows once the land around the hero stands.
    loading.show(cartridge, trip);
    loading.step('Opening your story', 0.6);
    if (gba?.loadAutoSaveState()) { unsaved = opened = false; startedAt = resumedAt = performance.now(); blind = 0; sessionStorage.removeItem(REVIVES); prove(gba); return; }
    loading.gone();
    if (now.kind) { menu.choice = 0; return; }
    menu.choice = null;
    say('That place could not be opened. Try a save in Settings.', true);
    return;
  }
  if (now.item !== choice) { tap(now.item < choice ? 'Down' : 'Up'); return; }
  // A new story must not take the place of an old one until the player saves it.
  if (choice === (now.kind ? 1 : 0) && (now.kind || gba?.getAutoSaveState())) { unsaved = true; say('Save inside the game to keep this new story.'); }
  tap('A');
}

const online = new Online((text) => camera.tell(text));
let joining = false;
/** Online is a story of its own, in files of its own. The offline story is never opened or saved while playing it. */
let world: 'alone' | 'online' = 'alone';
/** Finding the way back into the online story, or to the start of a new one. The loading screen stays up until then. */
let entering: 'back' | 'new' | null = null;
let enterSeen = 0, waited = 0, placedAt = 0;
/** Whether this visit opened the kept online place, or there was none. Until then nothing may be written over it. */
let mayKeep = true;
/** The kept place would not open, and whether the player has been told and wants a new story. */
let lost = false, startOver = false;
/** The last place would not open: the copy from the last good visit is being fetched, or is in use. */
let rescue: 'fetching' | 'used' | null = null;
let putBack: (() => void) | null = null;
let proving: { name: string; data: Uint8Array; clock: number; beats: number } | null = null;
/** True once the online player stands in their own story, past the first questions. */
let home = false;
let missed: string[] = [];
let joinTimer = 0;
/** Emerald's opening is meant to be seen as it is, so nothing covers it before the story starts. */
let opened = false;
function goOnline(): void {
  if (!cartridge || joining) return;
  joining = true;
  say('');
  loading.show(cartridge, trip, 'ONLINE');
  loading.step('Signing in to Game Center', 0.35);
  joinTimer = window.setTimeout(() => { leaveOnline(); say('Game Center did not answer. Check your internet and try again.'); }, JOIN_MS);
  // Signing in to Apple can take a while, and that is the player's time.
  online.signingIn = () => clearTimeout(joinTimer);
  void online.join().then((problem) => {
    if (!joining) return;
    clearTimeout(joinTimer);
    joining = false;
    if (problem !== null) { loading.leave(); if (problem) say(problem); return; }
    void goThere?.().catch((e: unknown) => { leaveOnline(); entering = null; report(e); });
  });
}

/** The hero is on the map, but the land around them is still being built. */
const unbuilt = (): boolean => camera.travelling && camera.diorama?.ready === true && camera.diorama.waiting;

/** Opens the online story behind the loading screen: at the player's last place, or through a new game's first questions. */
function enter(now: number): void {
  const frame = Math.min(100, now - enterSeen);
  enterSeen = now;
  if (!entering || !gba || !running) return;
  // Only time spent looking counts, so an app that was put away does not come back to a wait that is over.
  waited += frame;
  if (waited > ENTER_MS) { goBack('The online story took too long to open. Nothing was changed. Try again.'); return; }
  if (entering === 'back') {
    if (!camera.callback || rescue === 'fetching') return;
    if (!placedAt && gba.loadAutoSaveState()) { placedAt = resumedAt = now; blind = 0; return; }
    if (placedAt && !camera.opening) { if (now - placedAt > PLACED_MS && !(unbuilt() && now - placedAt < BUILT_BY)) { mayKeep = true; if (!rescue) prove(gba); arrive(); } return; }
    if (placedAt && now - placedAt <= AFTER_SAVE_MS) return;
    if (!rescue) { rescue = 'fetching'; void fetchLast(gba); return; }
    putBack?.();
    rescue = putBack = null;
    entering = 'new';
    lost = true;
    return;
  }
  loading.step('Opening your story', Math.min(0.95, 0.5 + waited / (ENTER_MS * 2)));
  const menu = camera.menu();
  if (menu && !menu.kind && lost && !startOver) {
    startOver = true;
    goBack('Your online story could not be opened. A copy is kept. Choose ONLINE again to start a new one.');
    return;
  }
  if (camera.choosing() || camera.travelling) { arrive(); return; }
  tap(!menu && waited % 2000 < 1000 ? 'Start' : 'A');
}

/** Sets a place that will not open aside, then puts the copy from the last good visit there instead. */
async function fetchLast(m: mGBAEmulator): Promise<void> {
  const place = m.getAutoSaveState(), name = place?.autoSaveStateName.split('/').pop();
  if (!place || !name) { rescue = 'used'; return; }
  const bad = new Uint8Array(place.data), path = `${m.filePaths().autosave}/${name}`;
  const safe = await keep(name.replace('_auto.ss', '_lost.ss'), bad), last = safe ? await recall(name.replace('_auto.ss', '_last.ss')) : null;
  const data = last ? new Uint8Array(await last.arrayBuffer()) : null;
  if (entering !== 'back' || rescue !== 'fetching') return;
  if (!safe) { goBack('Your online story could not be opened or copied, so nothing was changed. Free up some space and try again.'); return; }
  mayKeep = true;
  putBack = () => m.FS.writeFile(path, bad);
  if (data) m.FS.writeFile(path, data);
  placedAt = 0;
  rescue = 'used';
}

function prove(m: mGBAEmulator): void {
  const place = m.getAutoSaveState(), name = place?.autoSaveStateName.split('/').pop();
  if (place && name) proving = { name, data: new Uint8Array(place.data), clock: camera.clock, beats: 0 };
}

/** Copies the place this visit opened, once the game's own clock shows that it really runs. */
function proveOpened(): void {
  if (!proving || (world === 'online' && !home) || !camera.travelling) return;
  const { clock } = camera;
  if (clock === proving.clock) return;
  proving.clock = clock;
  if (++proving.beats < ALIVE_BEATS) return;
  const { name, data } = proving;
  proving = null;
  resumedAt = -Infinity;
  void keepLast(name, data);
  trust({ name, data, beats });
}

/** Leaves online for the title screen, with the online story as it was last kept. */
function goBack(why: string): void {
  entering = null;
  void restart?.().then(() => say(why, true)).catch(report);
}

const greet = () => { if (rescue || lost) camera.tell(rescue ? 'Your last spot could not be opened, so you are back where you last came online.' : 'Your last spot could not be opened, so this is your last save from the START menu.'); };

function arrive(): void {
  // A story that already has its Pokemon came from the player's own save.
  if (!camera.opening && !camera.arriving) { home = true; greet(); }
  entering = null;
  gba?.setFastForwardMultiplier(NORMAL);
  loading.step('Ready', 1);
  loading.leave();
}

/** Asks a new online player for their first Pokemon while Emerald's moving truck drives, then takes them to Littleroot. */
let settling: 'home' | 'gifts' | null = null, hurrying = false, settledAt = 0, tries = 0;
function askStarter(): void {
  const { starter } = camera;
  starter.fingers = 'touch' in page && !('controller' in page);
  if (!running || world !== 'online') { if (starter.open) starter.end(); settling = null; hurrying = false; tries = 0; return; }
  if (!starter.open) {
    if (!camera.arriving) return;
    letGo();
    starter.begin();
    page.choosing = 'true';
    applyInput();
    return;
  }
  const { answer } = starter;
  if (answer === null) return;
  if (!hurrying) { hurrying = true; gba?.setFastForwardMultiplier(HURRY); }
  if (!camera.free) return;
  const next = camera.arriving ? 'home' : camera.team ? null : 'gifts';
  if (next) {
    const now = performance.now();
    if (settling === next && now - settledAt < SETTLE_MS) return;
    if (++tries > MOST_TRIES) { goBack('Your new story could not start. Choose ONLINE to try again.'); return; }
    settling = next;
    settledAt = now;
    camera.settle(answer);
    return;
  }
  settling = null;
  hurrying = false;
  gba?.setFastForwardMultiplier(NORMAL);
  letGo();
  starter.end();
  // Closing the game right after choosing must not lose the choice.
  savedAt = performance.now();
  home = true;
  startOver = lost = false;
  greet();
  page.choosing = 'false';
  applyInput();
}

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
const steady = new Steady();
function dress(): void {
  if (!running || !emerald || paused || waiting) return;
  if (camera.start.open) { fresh = false; return; }
  const story = camera.story();
  if (!steady.holds(story ? `${story.slot}/${story.art}` : '', performance.now(), camera.travelling ? 150 : 1000) || !story) return;
  const own = fresh;
  if (black.ready && (own || !story.art)) camera.markArt(look.art);
  const art = !black.ready ? 'game' : own ? look.art : story.art ?? look.art;
  fresh = false;
  if (look.slot !== story.slot || look.art !== art) wear({ art, slot: story.slot });
}

function wear(next: Look): void {
  Object.assign(look, next);
  saveLook(look);
  if (black.ready) void store('hero.json', JSON.stringify(look));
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
  goThere = () => once(async () => {
    if (app && gba && missed.length) missed = await restore(gba);
    if (app && missed.length) { leaveOnline(); loading.leave(); say('Your saves could not be read. Close the app and open it again.', true); return; }
    await start(rom, false, 'online');
  });
  await start(rom, true);
  if (!app) await shelve(file).catch(() => say('Playing, but this browser could not remember the game for next time'));
});

async function carryOn(): Promise<void> {
  if (Number(sessionStorage.getItem(REVIVES)) > MOST_REVIVES) {
    sessionStorage.removeItem(REVIVES);
    loading.gone();
    say('The game keeps stopping. Nothing was deleted. Close this and open it again to try once more.', true);
    return;
  }
  if (app) {
    loading.step('Reading your game', 0.1);
    // The app sees this too, and opens the game again from its own server.
    if (!crossOriginIsolated && location.protocol === 'emerald:') return;
    const r = await fetch('/art/emerald.gba');
    if (!r.ok) throw new Error('Emerald could not open. Install the app again.');
    await open(new File([await r.arrayBuffer()], 'emerald.gba'));
    return;
  }
  const file = await lastGame();
  if (!file || running) return;
  mine = await claimTab();
  if (mine) await open(file);
  else say('The game is already open in another tab.');
}

async function start(rom: Uint8Array<ArrayBuffer>, resume: boolean, where: typeof world = 'alone'): Promise<void> {
  const away = where === 'online';
  loading.step(away ? 'Opening your story' : 'Starting up', 0.3);
  cartridge = supportsHero(rom) ? rom : null;
  loading.show(away ? cartridge : null, trip, 'ONLINE');
  entering = null;
  if (!away) leaveOnline();
  // The game before this one keeps going until the new one loads, and must not be saved over the player's place.
  running = false;
  stopKeeping();
  world = where;
  const info = await identify(rom);
  const m = await boot();
  loading.step(away ? 'Opening your story' : 'Finding your saves', away ? 0.4 : 0.5);
  if (resume) {
    missed = await restore(m);
    // The browser can come back with an old copy after a crash. The file is written on every change, so it wins.
    const kept = await recall('hero.json');
    if (kept) { localStorage.setItem('hero-4', await kept.text()); Object.assign(look, loadLook()); }
  }
  if (!away) loading.step('Unpacking the artwork', 0.7);
  await Promise.all([artReady, worldReady]);
  if (!black.ready) { missing ||= Boolean(app) || look.art === 'black'; look.art = 'game'; }
  emerald = info.code === 'BPEE' && supportsHero(rom);
  if (emerald && !lettered) { lettered = true; letter($('sheet'), rom); letter($('options'), rom); letter($('bout'), rom); letter($('menu'), rom); }
  const own = `${info.code || 'GAME'}-${info.sha1.slice(0, 8)}`, name = `${own}${away ? '-online' : ''}.gba`, other = `${own}${away ? '' : '-online'}.gba`;
  await new Promise<void>((done) => { m.uploadRom(new File([rom], name), done); });
  const { gamePath, savePath, autosave } = m.filePaths(), found = resume && !cartridge && !sessionStorage.getItem(WHY) && m.FS.analyzePath(`${autosave}/${name.replace('.gba', '_auto.ss')}`).exists;
  // Emerald opens on its title, where CONTINUE brings the place back.
  m.setCoreSettings({ restoreAutoSaveStateOnLoad: found, autoSaveStateEnable: !cartridge });
  const sharedSave = info.code === 'BPEE' && !info.label.endsWith('unmodified') ? `${savePath}/emerald-${away ? 'online' : 'modded'}.sav` : undefined;
  // Browsers pause drawing in a hidden tab, so the cover has to be up before the game's own picture can appear.
  $('stage').dataset.finding = String(camera.on);
  if (!m.loadGame(`${gamePath}/${name}`, sharedSave)) throw new Error('The game could not start.');
  listen(m);
  // Both stories run the same cartridge, and one copy of it in memory is enough for a phone.
  if (m.FS.analyzePath(`${gamePath}/${other}`).exists) m.FS.unlink(`${gamePath}/${other}`);
  opened = cartridge !== null && !away;
  unsaved = false;
  savedAt = 0;
  newest = good = null;
  resumedAt = -Infinity;
  running = true;
  startedAt = lostAt = performance.now();
  proving = null;
  if (away) { const place = m.getAutoSaveState(), bad = place !== null && isBroken(place.autoSaveStateName); entering = place && !bad ? 'back' : 'new'; enterSeen = performance.now(); waited = placedAt = 0; mayKeep = entering === 'new'; lost = bad; home = false; rescue = putBack = proving = null; }
  if (!away) loading.step('Entering the world', 0.9);
  page.playing = 'true';
  options(null);
  paused = false;
  camera.reset();
  setTimeout(() => camera.reset(), LOOK_AGAIN);
  pause.textContent = 'Pause';
  m.setFastForwardMultiplier(entering === 'new' ? HURRY : NORMAL);
  for (const el of document.querySelectorAll<HTMLButtonElement>('.needs-game')) el.disabled = false;
  showSlots();
  $('details').textContent = `${info.label}. Code ${info.code}, revision ${info.revision}, SHA-1 ${info.sha1}${info.headerOk ? '' : ', header checksum is wrong'}`;
  if (missing) say('The new artwork could not be opened, so you have the original look for now. Close the app and open it again.', true);
  else if (!away) { say(sessionStorage.getItem(WHY) ?? (found ? 'Playing from where you left off' : 'Playing')); sessionStorage.removeItem(WHY); }
  canvas.focus();
}

// The installed app is one game. Only a browser can open others.
if (!app) {
  const picker = $<HTMLInputElement>('rom');
  say('Open a .gba or .zip from your computer. It never leaves this browser.');
  picker.addEventListener('change', () => {
    const f = picker.files?.[0];
    if (f) open(f).catch(report);
    picker.value = '';
  });
  addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files[0];
    if (f) open(f).catch(report);
  });
}
for (const kind of ['dragover', 'drop'] as const) addEventListener(kind, (e) => e.preventDefault());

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
  if (e.code === 'Space') gba?.setFastForwardMultiplier(NORMAL);
  const b = KEYS[e.code];
  if (b) { fromKeys.delete(b); applyInput(); }
});
addEventListener('blur', () => {
  fromKeys.clear();
  touch.clear();
  applyInput();
  gba?.setFastForwardMultiplier(NORMAL);
});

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
  options(null);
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
    const n = k + 1, has = filled(n), at = times[n]; row.toggleAttribute('data-empty', !has);
    const note = row.querySelector('small'), [save, load] = row.querySelectorAll('button');
    if (note) note.textContent = !has ? 'Empty' : at ? when(at) : 'Saved';
    if (save) save.disabled = !running || camera.opening;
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
const asked = () => { const { chooser, start: menu, starter } = camera; return chooser.open ? chooser : starter.open ? starter : menu.open ? menu : null; };
const WAYS: readonly Press[] = ['Up', 'Down', 'Left', 'Right'], DRAG = 34, LIFT = 16, LINGER = 260, MOST_STEPS = 120;
/** How long the game may take to show that a press has moved its cursor. In real time, since screens refresh at different speeds. */
const LANDS_MS = 420;
/** Only the latest tap is followed. */
let aim = 0, choseAt = 0;
const AGAIN = 260;
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
/** Presses the game's own cursor along to whatever was tapped, then chooses it. It waits to see each press land, so it can never run past or choose the wrong line. `done` hears whether it was chosen. */
function reach(key: string, done?: (chosen: boolean) => void, steps = 0, stuck = 0, mine = ++aim): void {
  const end = (chosen: boolean) => done?.(chosen);
  if (mine !== aim) { end(false); return; }
  // A second tap while the cursor is still moving replaces the first. It has to wait for that press to finish, or both would be lost.
  if (tapping || camera.stale) { if (key === 'words' || performance.now() - choseAt < AGAIN) end(false); else requestAnimationFrame(() => reach(key, done, steps, stuck, mine)); return; }
  const spot = taps.find(key), { mark } = taps;
  if (!spot || loading.up || steps > MOST_STEPS) { end(false); return; }
  if (spot.careful && steps && spot.next === 'A') { end(false); return; }
  if (spot.once) { tap(spot.next, () => end(true), true); return; }
  if (!WAYS.includes(spot.next)) { choseAt = performance.now(); tap(spot.next, () => end(true)); return; }
  if (stuck && spot.or) { reach(spot.or, done, 0, 0, mine); return; }
  // A game that will not move its cursor may be showing words first. Without words, choosing now would choose the wrong line.
  if (stuck > 1) { if (taps.find('words')) tap('A'); else if (camera.onBag) tap('B'); end(false); return; }
  const landed = (since: number): void => {
    const moved = taps.mark !== mark;
    if ((!moved || taps.settling) && performance.now() - since < LANDS_MS) requestAnimationFrame(() => landed(since)); else reach(key, done, steps + 1, moved ? 0 : stuck + 1, mine);
  };
  const member = camera.onTeam && /^member (\d)$/.exec(key);
  if (member && !camera.teamReady) { if (taps.find('words')) tap('A'); end(false); return; }
  if (member) { camera.pointMember(Number(member[1])); requestAnimationFrame((now) => landed(now)); } else tap(spot.next, () => requestAnimationFrame((now) => landed(now)), true);
}
const reached = (key: string) => new Promise<boolean>((done) => reach(key, done));
async function until(ready: () => boolean, most = 1500): Promise<boolean> {
  for (const start = performance.now(); performance.now() - start < most; await frame()) if (ready()) return true;
  return false;
}
/** Two of the team change places, the way the game does it: choose one, choose to move them, choose where. */
async function trade(from: string, to: string): Promise<void> {
  if (!(await reached(from)) || !(await until(() => taps.covered && camera.switchLine >= 0))) return;
  const line = taps.lines[camera.switchLine];
  if (line && (await reached(line)) && (await until(() => camera.teamMoving && camera.teamReady && !taps.covered))) await reached(to);
}
/** A tap outside an open list closes it. If it was on another of the team, that one is chosen next. */
async function aside(x: number, y: number): Promise<void> {
  const next = taps.under(x, y)?.key;
  tap('B');
  if (camera.onTeam && next?.startsWith('member ') && (await until(() => camera.teamReady && !taps.covered && taps.find(next) !== undefined))) reach(next);
}
let finger: { id: number; x: number; y: number; moved: boolean; timer: number; on: string | undefined } | null = null;
const spotOf = (e: PointerEvent): [number, number] => { const shown = view.hidden ? canvas : view, box = shown.getBoundingClientRect(), shape = shown.width / shown.height, w = Math.min(box.width, box.height * shape), h = w / shape; return [(e.clientX - box.left - (box.width - w) / 2) / w, (e.clientY - box.top - (box.height - h) / 2) / h]; };
function endFinger(): void {
  if (!finger) return;
  clearTimeout(finger.timer);
  finger = taps.held = null;
  if (resting) { resting = false; applyInput(); }
}
$('stage').addEventListener('pointerdown', (e) => {
  if (loading.up || !running || page.sheet || e.button > 0 || (e.target as Element).closest('button, #menu')) return;
  const asking = asked();
  if (asking) { const [x, y] = camera.dot(...spotOf(e)); if ('fingers' in asking) asking.touch(x / 960, y / 640); else asking.touch(x, y); return; }
  // A page played with the buttons can still have one of its own to tap.
  const [x, y] = spotOf(e), [px, py] = camera.dot(x, y), button = camera.bare && taps.at(px + taps.from, py) !== undefined;
  if ((page.explore && !button) || (page.bout && page.bout !== 'pad') || finger || !emerald) return;
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, on: camera.stale ? undefined : taps.near(px + taps.from, py)?.key, timer: window.setTimeout(() => { if (finger && !finger.moved && !taps.choosing) { resting = true; applyInput(); } }, LINGER) };
});
addEventListener('pointermove', (e) => {
  if (!finger || finger.id !== e.pointerId || resting) return;
  const dx = e.clientX - finger.x, dy = e.clientY - finger.y, across = Math.abs(dx) > Math.abs(dy);
  if (taps.held || (camera.teamLoose && finger.on?.startsWith('member ') && Math.hypot(dx, dy) > LIFT)) {
    const [x, y] = camera.dot(...spotOf(e));
    if (!taps.held) buzz('light');
    taps.held = { key: finger.on ?? '', x: x + taps.from, y };
    return;
  }
  if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG) return;
  // The team and a short list stay where they are, so a finger that slides a little still means what it touched.
  if (camera.onTeam || (taps.covered && taps.choosing)) return;
  Object.assign(finger, { x: e.clientX, y: e.clientY, moved: true });
  // A list follows the finger, as lists do. Anything else moves the way the finger goes.
  const ahead = (across ? dx : dy) > 0 !== taps.choosing;
  tap(across ? ahead ? 'Right' : 'Left' : ahead ? 'Down' : 'Up', undefined, true);
});
addEventListener('pointerup', (e) => {
  if (finger?.id !== e.pointerId) return;
  const chose = !finger.moved && !resting, { on } = finger, { held } = taps, [x, y] = camera.dot(...spotOf(e)), to = taps.near(x + taps.from, y)?.key;
  endFinger();
  if (held) { if (to?.startsWith('member ') && to !== held.key) void trade(held.key, to); return; }
  if (!chose) return;
  // Between two pages the last picture stays up for a moment. The tap waits for the next one instead of being lost.
  if (camera.stale) { if (on) void until(() => !camera.stale, 600).then((ready) => { if (ready && taps.find(on)) reach(on); }); return; }
  if (on && on === to) reach(on); else if (to) reach(to); else if (taps.covered) void aside(x + taps.from, y); else if (!taps.choosing) tap('A');
});
addEventListener('pointercancel', (e) => { if (finger?.id === e.pointerId) endFinger(); });
$('back').addEventListener('click', () => tap('B'));
void artReady.then(() => $('back').replaceChildren(black.sign('back')));

const pauseMenu = new PauseMenu($('menu'), black, (row) => {
  if (loading.up || page.sheet || tapping) return;
  if (row < 0) { tap('B'); return; }
  camera.pointMenu(row);
  if (camera.quitting) quitAt = performance.now();
  tap('A');
});
/** The cross and buttons belong to walking about. Everywhere else the picture itself is what you touch. */
let left = 0;
function askHands(now: number): void {
  const walking = running && !asked() && (!emerald || camera.bare || !sideways.matches || (camera.free && !camera.resting));
  if (walking) left = now;
  // Doors and short scenes take a moment. The buttons stay for that long so they do not blink.
  const explore = walking || (now - left < 220 && !asked() && !camera.resting && !camera.talking);
  if (explore) page.explore = 'true'; else delete page.explore;
  if (camera.bare) page.bare = 'true'; else delete page.bare;
  if (explore) endFinger();
  const rest = running && emerald && !loading.up ? camera.rest() : null;
  pauseMenu.show(rest);
  $('back').hidden = !(page.touch && running && emerald && !explore && !rest && !loading.up && !page.sheet && !asked() && camera.menus && (!page.bout || page.bout === 'pad'));
}

/** Two fingers on the picture itself, or the wheel on a Mac, bring the solid world nearer. Fingers on the buttons never count. */
const pinch = new Map<number, [number, number]>();
const spread = () => { const [a, b] = [...pinch.values()]; return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
const nearer = (by: number) => { if (camera.solid && camera.diorama) camera.diorama.zoom = Math.min(2.2, Math.max(0.9, camera.diorama.zoom * by)); };
const keepNear = () => { if (camera.diorama) localStorage.setItem('near', String(camera.diorama.zoom)); };
$('stage').addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && pinch.size < 2 && !page.sheet) pinch.set(e.pointerId, [e.clientX, e.clientY]); });
addEventListener('pointermove', (e) => {
  if (!pinch.has(e.pointerId)) return;
  const before = spread();
  pinch.set(e.pointerId, [e.clientX, e.clientY]);
  if (before > 20) nearer(spread() / before);
});
for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => { if (pinch.size > 1) keepNear(); pinch.delete(e.pointerId); });
$('stage').addEventListener('wheel', (e) => { if (!camera.solid) return; e.preventDefault(); nearer(Math.exp(-e.deltaY * 0.002)); keepNear(); }, { passive: false });
/** On a phone the panel covers the game, so the game waits behind it. It holds everything on the title screen, and only the saves during a story. */
let waiting = false;
function options(part: 'title' | 'rest' | null): void {
  const open = part !== null;
  if (part) page.sheet = part; else delete page.sheet;
  $('options').setAttribute('aria-expanded', String(open));
  if (open) showSlots();
  const wait = open && Boolean(page.touch) && running && !paused;
  if (wait && !waiting) gba?.pauseGame();
  if (!wait && waiting && !paused) gba?.resumeGame();
  waiting = wait;
  touch.clear();
  pinch.clear();
}
$('options').addEventListener('click', () => { options(page.sheet ? null : 'rest'); canvas.focus(); });
// Left to itself, iOS zooms the whole page on a stray pinch or double tap, and nothing on screen brings it back.
if (app) document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
if (app) { page.app = page.touch = app; $('status').textContent = ''; document.title = 'Emerald'; }
if (app === 'mac') page.controller = 'true';
if (matchMedia('(pointer: coarse)').matches) page.touch = 'true';
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { page.touch = 'true'; delete page.controller; } }, { capture: true });
const sound = new Sound(() => gba?.SDL2?.audioContext, () => document.hidden);
// A call or Siri takes the speaker without hiding the page, so the next touch looks too.
addEventListener('pointerup', () => { if (sound.silent) void sound.wake(); }, { capture: true });
addEventListener('focus', () => void sound.wake());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { void sound.wake(); return; }
  touch.clear();
  // Closing the game must bring the player back to this very spot, not one from ten seconds ago.
  if (keeping && gba) void holdPlace(gba);
  if (good) void keepLast(good.name, good.data);
});
$('loading').addEventListener('click', () => { if (joining) leaveOnline(); else if (entering && !opening) { entering = null; void restart?.().catch(report); } });
$('full').hidden = !document.fullscreenEnabled;
$('full').addEventListener('click', () => { $('play').requestFullscreen().catch(() => say('Full screen is not available here.')); canvas.focus(); });
pollPad();

careful($<HTMLButtonElement>('title'), () => (safe() ? 'Leave this spot?' : 'Lose what is not saved?'), () => true, () => void backToTitle().catch(report));
/** Set when QUIT is chosen. The menu closes itself first, so CONTINUE comes back to the map and not to the menu. */
let quitAt = 0, warnedAt = -Infinity;
function quit(now: number): void {
  if (!quitAt) return;
  if (now - quitAt > QUIT_MS || !running) { quitAt = 0; return; }
  if (!camera.free || camera.resting) return;
  quitAt = 0;
  if (!safe() && now - warnedAt > SURE_MS) { warnedAt = now; camera.tell('This spot is not saved. Choose QUIT again to leave without it.'); return; }
  letGo();
  void backToTitle().catch(report);
}
async function backToTitle(): Promise<void> {
  options(null);
  if (keeping && gba && !(await holdPlace(gba))) { say('Could not keep this spot, so nothing was changed. Try again.', true); return; }
  await restart?.();
}

careful($<HTMLButtonElement>('forget'), 'Delete it for good?', () => true, () => void forgetOnline().catch(report));
/** Deletes the online story and nothing else. The next visit asks for a new trainer and a new starter. */
async function forgetOnline(): Promise<void> {
  if (!gba || world === 'online') return;
  const gone = await erase(gba, (name) => name.includes('online'));
  say(gone ? 'Your online story is deleted. Choose ONLINE to begin a new one.' : 'It could not be deleted. Try again.');
}

const scene = $<HTMLCanvasElement>('scene');
/** Marks that the solid world is starting. If the phone runs out of memory and ends the game, the mark is still there and the next start is lighter. */
const TRYING = 'hd-trying', PROVEN_MS = 20_000, LIGHTER = 3;
let solidAt = 0, proven = false;
async function buildWorld(): Promise<void> {
  const careful = localStorage.getItem(TRYING) !== null;
  localStorage.setItem(TRYING, '1');
  const made = await import('./diorama').then((m) => m.Diorama.open(scene)), near = Number(localStorage.getItem('near'));
  if (near >= 0.9 && near <= 2.2) made.zoom = near;
  if (careful) made.setQuality(LIGHTER);
  camera.diorama = made;
}
function watchWorld(): void {
  if (!camera.solid || proven) return;
  solidAt ||= performance.now();
  if (performance.now() - solidAt < PROVEN_MS) return;
  proven = true;
  localStorage.removeItem(TRYING);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) localStorage.removeItem(TRYING); });
addEventListener('pagehide', () => localStorage.removeItem(TRYING));
const worldReady = buildWorld().catch((e: unknown) => { console.error(e); localStorage.removeItem(TRYING); });

/** Fills the space beside the game's own picture with its colours, so no screen has black bars. */
const around = $<HTMLCanvasElement>('around');
let shaded = 0;
function spreadColours(now: number): void {
  if (!view.hidden || now - shaded < 50) return;
  shaded = now;
  const g = around.getContext('2d');
  const { clientWidth: w, clientHeight: h } = around, wide = Math.max(240, Math.round((160 * w) / Math.max(1, h))), side = Math.min(120, (wide - 240) / 2);
  if (!g || side < 1) return;
  if (around.width !== wide) around.width = wide;
  // Each side is the picture's own edge seen in a mirror, so grass runs on into grass and white into white.
  const { width, height } = canvas, part = (side / 240) * width * 0.4;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(canvas, side, 0, 240, 160);
  for (const [turn, from] of [[side, 0], [wide, width - part]] as const) { g.setTransform(-1, 0, 0, 1, turn, 0); g.drawImage(canvas, from, 0, part, height, 0, 0, side, 160); }
}
camera.original = canvas;
const fitView = () => { const { clientWidth: w, clientHeight: h } = $('stage'); if (w && h) camera.fit(w / h); };
new ResizeObserver(fitView).observe($('stage'));
fitView();

const comfort = new Comfort(), calmness = new Calm();
for (const kind of ['pointerdown', 'pointermove', 'wheel'] as const) addEventListener(kind, () => calmness.stir(performance.now()), { passive: true });
let lostAt = 0, found = true, startedAt = Infinity;
/** One bad frame must not stop every one after it. */
function drawView(): void {
  requestAnimationFrame(drawView);
  const at = performance.now(), { fps, step } = comfort.effort(window.emeraldPhone, paused || waiting, at);
  const calm = running && !paused && calmness.rests({ ...camera.stance, asks: page.bout === 'action' || page.bout === 'moves' || page.bout === 'safari' || page.bout === 'target' || page.bout === 'yesno', pressing: tapping || finger !== null || down.size > 0 }, at);
  const rate = calm ? Math.min(fps, CALM_FPS) : fps;
  if (!comfort.due(rate, at)) return;
  camera.diorama?.ease(rate, step, calm);
  view.hidden = !(running && camera.draw());
  scene.hidden = view.hidden || !camera.solid;
  watchWorld();
  spreadColours(performance.now());
  // The original picture sits underneath, so keep it covered until the 3D view has found the game.
  const searching = running && camera.searching;
  if (!searching && camera.travelling) opened = false;
  if (searching && found) lostAt = performance.now();
  found = !searching;
  if (running) $('stage').dataset.finding = String(searching && !opened && performance.now() - lostAt < (emerald ? 60_000 : 8000));
  const building = unbuilt() && performance.now() - startedAt < BUILT_BY;
  if (!joining && !entering && !building && loading.up && running && performance.now() - startedAt > (opened ? 200 : SETTLED) && $('stage').dataset.finding !== 'true') { loading.step('Ready', 1); loading.leave(); }
  if (running && emerald) camera.offerQuit();
  if (running && world === 'online') { camera.dropSave(); }
  if (running) proveOpened();
  watchBeat(performance.now());
  quit(performance.now());
  enter(performance.now());
  // Restarting Emerald by its own buttons would show a title that belongs to neither story.
  if (world === 'online' && home && !entering && !opening && camera.titled) { home = false; void restart?.().catch(report); }
  askTurn();
  askHands(performance.now());
  askStart();
  askWho();
  askStarter();
  dress();
  keepPlace();
  if (online.on) online.share(camera.travelling && !camera.starter.open && !camera.arriving ? camera.place() : null, performance.now());
  const resting = String(running && (page.touch && app !== 'mac' ? world === 'online' && !home && !entering && !camera.story() : camera.resting || (world === 'online' && !home && !entering)));
  if (page.resting !== resting) page.resting = resting;
  camera.friend = online.friend;
  camera.sky.shared = world === 'online' ? SHARED_ZONE : null;
  document.body.dataset.online = String(world === 'online');
}
drawView();
carryOn().catch(report);
if (import.meta.env.DEV) Object.assign(window, { lab: { camera, loading, online, moodAt, taps, game: () => gba } });
