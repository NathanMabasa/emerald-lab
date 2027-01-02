import { Ahead } from './ahead';
import { Naming } from './naming';
import { Entrance } from './entrance';
import { isLair, momentOf, moodAt } from './moments';
import { type Friend, type Place } from './friend';
import { Font } from './font';
import { type Air, type Light, Sky } from './sky';
import { Ambience } from './ambience';
import { type Menu, StartMenu } from './start';
import type { Black, Gait, Swimmer, Way } from './black';
import { Chooser } from './chooser';
import { bringHome, handOver } from './newcomer';
import { Starter } from './starter';
import type { Art, Look, Slot } from './hero';
import { Battle, asksYesNo } from './battle';
import { cure, shake } from './cures';
import { openMirageIsland } from './mirage';
import { deliver, owed } from './tickets';
import { QUIT, addQuit } from './quit';
import { BREATH, drown, goSwimming, spent } from './swim';
import { NEEDS, type Surfer, type Water, findSurfer, waterFor } from './surf';
import { Card } from './card';
import { Dex } from './dex';
import { Options } from './options';
import { Shop } from './shop';
import { Pack } from './pack';
import { Atlas } from './atlas';
import { Boxes } from './boxes';
import { Navigator, partOf } from './navigator';
import { Scenes } from './scenes';
import { sharedTime } from './ride';
import { Roster, movingMember, pointMember, switchLine } from './roster';
import { taps } from './taps';
import { TALL, WIDE, Windows, flood, lay, room } from './windows';
import { Summary } from './summary';
import { buzz } from './buzz';
import { PLACES, SAFARI,type Ask, type Ball, type Turn } from './bout';
import { isLesson, lessonShows } from './lesson';
import { type Strip, gather, join } from './pieces';
import type { Diorama, Setting } from './diorama';
import type { Rest } from './menu';
import { MOVES, MOVE_NAME, MOVE_NAMES, MOVE_SIZE, type Member, readParty, words } from './party';
import { type Live, People } from './people';
import { type Actor, type MapView, PEOPLE, World } from './world';

/** Redraws the running game's map closer up, with cast shadows and light around the hero. */
const W = 240, H = 160, ABOVE = 32, GROUND_H = 224, SCALE = 4, ZOOM = 5;
const SIZES = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]] as const;
const CB2_ADDRESS = 0x22c4, FRAME_COUNTER = 0x22e0;
// Value the US release holds at that address while the player is on the map.
/** Start menu and Birch, title, intro, then Hall of Fame and credits. */
const OPENINGS = [[0x0802f6b0, 0x08032000], [0x080aa7a4, 0x080aafa4], [0x0816cbe8, 0x081700f8], [0x08173560, 0x08177558]] as const;
const ON_MAP = 0x08085e5d, BATTLE_STARTING = 0x08085e51, IN_BATTLE = 0x08038421, PARTY_MENU = 0x081b01b1, BAG = 0x081aad5d, SUMMARY = 0x081bfab5, CARD = 0x080c2711, DEX = 0x080bb775, SHOP = 0x080dfd65, OPTIONS = 0x080ba4b1, MEETING_BIRCH = 0x0802f6b1, PC_BOXES = 0x080c7d55, FLYING = 0x081248d5, NAVIGATOR = 0x081c7401, CLOCK = 0x08134c9d, EGG = 0x08071a95;
/** Birch's bag: the screen itself, then its steps while the player looks and while it asks if they are sure. */
const BAG_OF_THREE = 0x081341e1, OPENS_BAG = 0x08133f0d, STARTER_CHOSEN = 0x080b1159, FIRST_BATTLE = 0x080b11a9, LOOKS = [0x081341fc, 0x08134690] as const, SURE = [0x08134390, 0x081344ac] as const, ANSWER = 0x3cd92;
/** Pages of our own that spread to the right. The widest picture is a little wider than any phone. */
const PAGES = new Set<number>([PARTY_MENU, BAG, SUMMARY, CARD, DEX, SHOP, OPTIONS, PC_BOXES, NAVIGATOR]), MOST_WIDE = 1500;
/** An evolution at home, and one that happens in a trade. */
const EVOLVING = new Set([0x0813e3a5, 0x0813e3c1]), EVOLVING_STEPS = [[0x0813e3d0, 0x08140000]] as const;
const SETTING_UP = new Set<number>([OPENS_BAG, 0x08036761, 0x08036fad, 0x08137201, 0x081b01e1, 0x081b7f35, 0x080a92f9, 0x080a933d, 0x08059d41, 0x08059d51, 0x081aab9d, 0x081aad8d, 0x080bb535, 0x080dfd95]), MAP_CODE = 0x08085dc0, MAP_CODE_END = 0x08086300;

/** Emerald leaves two bytes unused between the player's options and their Pokedex. The first one holds the art. */
const GENDER = 8, ART_MARK = 0x16, ART_MARKS = { game: 0xe1, black: 0xb1 } as const;
const SAVE_POINTER = 0x5d8c, SETTINGS_POINTER = 0x5d90, MAP_LAYOUT = 0x5dc0, MAP_TYPE = 0x3732f, MAP_BORDER = 7;
const OUTDOORS = new Set([1, 2, 3, 6]); // town, city, route, ocean route
const ROOM = 8, UNDERGROUND = 4, UNDERWATER = 5, MAP_HEADER = 0x37318, SETTLE_FRAMES = 12;
const HERO_X = 112, HERO_Y = 72, LAST_LAND = 'last-land';
const signed = (v = 0) => (v << 16) >> 16;
// Black draws people 26 pixels tall; Emerald draws them 21.
// The hero sits on top of a Pokemon while swimming, so at full size the pair would tower over everyone else.
const HERO_SIZE = 21 / 26, SWIM_SIZE = 0.88;
const AVATAR = 0x37590, OBJECTS = 0x37350, OBJECT_SIZE = 0x24, PLAYER_ID = 0xff, SPRITES = 0x20630, SPRITE_SIZE = 0x44;
const WAYS: (Way | undefined)[] = [undefined, 'down', 'up', 'left', 'right'];
/** The routine behind the blue shape the game draws under anyone on water. Nothing else uses it. */
const BLUE_SHAPE = 0x08155659, CALLBACK = 0x1c, IN_USE = 0x3e, WATERLINE = 52;
const SURFING = 8, CONTROLS_LOCKED = 0xf2c, SURF_BADGE = 0x1270 + 0x10d, SURF_BADGE_BIT = 8, KEEP_HERO = 2500, NOTICE = 3200;
const REFLECTED = 120, SAME_COLOURS = 0.6, FEW_COLOURS = 24;
const NEARLY_BLACK = 0.35, LEAVING = 2000, LOST = 1200, HOLD = 4000, BRIDGE = 700, SHUT_AFTER = 420, SHUT_IN = 420;
// The game's own "does anyone know Surf?" check. The A button and the party menu both ask it, so the size rule lives here.
// Without a Surf Pokemon to show, the hero would sit on the game's plain blue shape.
const STAND_IN: Surfer = { dex: 320, shiny: false, name: 'WAILMER', metres: 2 };
const KNOWS_SURF = 0x8be00, ASKS = 0x2008b530, ANSWERS_NO = 0x47702000;
/** The game's own steps for setting out over water, and its questions about wild Pokemon and climbing out. */
const SURF_STEPS = 0x55c4e4, SURF_STEP = [0x80b8e15, 0x80b8e61, 0x80b8ea9, 0x80b8f25] as const, MEETS_WILD = 0xb5288, MEETS = 0x464fb5f0;
/** A number the game saves but never uses. It remembers how much breath is gone. */
const VARS = 0x139c, SPENT = 0xfc;
const STANDS_AT = 0x0b, WATER_LEVEL = 1, GROUND_LEVEL = 3, WET_MS = 20_000, ASK_AGAIN = 150, UNUSED = 0xff;
const STEPS: Record<Way, readonly [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
interface Hero { tile: number; bank: number; way: Way; step: number; gait: Gait }
const MOST_STUMBLES = 4, PATIENCE = 1500;
const CHOOSES_MEMBER = 0x081b1371;
const TASKS = 0x5e00, TASK_SIZE = 0x28, ASK_GENDER = 0x08030dc9, ASK_NAME = 0x08030fd5, CHOSEN = 6, MENU_OPENS = 0x0802fba5, MENU_LISTENS = 0x0803024d, MENU_ENDS = 0x080305a4, UNFADED = 0x37714, FADED = 0x37b14;

/** The truck every new story begins in, and the script the game is running. */
const TRUCK = [25, 40] as const, SCRIPT = 0xe40, SCRIPT_SIZE = 0x74, SCRIPT_STATE = 0xe38, SCRIPT_OVER = 2, START_MENU = 0x0809fa35, TEAM = 0x244e9, COMMANDS = 0x081db67c, COMMANDS_END = 0x081dba08;
/** An empty stretch at the end of the cartridge. Only the running copy is written to, never the file. */
/** What someone on the map is busy doing, and the game's numbers for jumping down a ledge. */
const DOING = 0x1c, LEAPS = [0x0c, 0x0f] as const, FIRST_BADGE = 0x867;
const SPARE = 0xf00000, FLAGS = 0x1270, TICKETS_AGAIN = 5000, TOWNS = new Set([1, 2]);
/** The swimming scripts stay in one place, because a save made while one is running comes back to the same spot. */
const SWIM_SCRIPT = SPARE + 0x400, DROWN_SCRIPT = SPARE + 0x600, TICKET_SCRIPT = SPARE + 0x2000, PASSES = 0, RELEASES = 0x6b, ENDS = 0x02;
/** Where the running game puts SAVE in its START menu, and the instruction that does nothing instead. */
const ADDS_SAVE = 0x09f518, SAVE_ROW = [0x2005, 0xf7ff, 0xffc9] as const, NOTHING = 0x46c0;
const MENU_STEP = 0x5df4, MENU_WAITS = 0x0809fac5, MENU_CURSOR = 0x3760e, MENU_ROWS = 0x37610, MENU_COUNT = 0x3760f, PLACE_NAMES = 0x5a147c, NAMING = 0x080e4f59;

/** How far each of the game's cave darkness levels reaches, in squares. Level 0 is lit. */
const FLASH = 0x30, WEATHER = 0x2e, SIGHT = [0, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 0.5] as const;

interface Square { x: number; top: number }
interface Hardware { rom: number; io: number; iwram: number; wram: number; palette: number; vram: number; oam: number }

/** Which part of the game is waiting for our side in a battle, and where it keeps the arrow. */
const CONTROLLERS = 0x5d60, ASKS_ACTION = 0x57588, ASKS_TARGET = 0x57824, ASKS_SAFARI = 0x1593d8, AIMED_AT = 0x5d74, ASKS_MOVE = 0x57bfc, ACTION_CURSOR = 0x244ac, MOVE_CURSOR = 0x244b0, BATTLERS = 0x24084, BATTLER_SIZE = 0x58, OUR_PARTY = 0x244ec, THEIR_PARTY = 0x24744, MEMBER_SIZE = 100, BATTLE_KIND = 0x22fec;

export class DepthView {
  on = true;
  solid3d = true;
  private fought = 0;
  /** The solid world of the HD test, once it has loaded, and whether it drew the last picture. */
  diorama: Diorama | null = null;
  solid = false;
  /** Showing a page the game draws itself, which has nothing of ours to tap. */
  bare = false;
  /** The game's own picture. */
  original: HTMLCanvasElement | null = null;
  private counted: { at: number; team: Member[] } = { at: -Infinity, team: [] };
  private wetAt = -Infinity;
  aloud: ((text: string) => void) | null = null;
  private ticks = -1;
  private asked: { at: number; surfer: Surfer | null } = { at: -Infinity, surfer: null };
  private readonly world = new World();
  private readonly people = new People();
  private readonly battle: Battle;
  private readonly roster: Roster;
  private readonly boxes: Boxes;
  private readonly scenes: Scenes;
  private readonly atlas = new Atlas();
  private readonly navigator = new Navigator();
  private readonly pack = new Pack();
  private readonly summary = new Summary();
  private readonly card = new Card();
  private readonly dex = new Dex();
  private readonly shop = new Shop();
  private readonly options = new Options();
  readonly chooser: Chooser;
  readonly start = new StartMenu();
  readonly starter: Starter;
  friend: Friend | null = null;
  private readonly tags = new Map<string, ImageData>();
  private readonly font = new Font();
  private readonly ambience = new Ambience();
  private shownAt = 0;
  private drawnAt = -Infinity;
  private unsettled = 0;
  private readonly naming: Naming;
  private readonly ahead = new Ahead();
  private candidates: { hw: Hardware; frame: number }[] = [];
  readonly sky = new Sky();
  private travelled = { x: 0, y: 0, sx: 0, sy: 0 };
  private moved = { x: 0, y: 0, at: 0 };
  private matchedAt = 0;
  private water: Water = 'calm';
  private notice = { text: '', at: -Infinity };
  private raft = { alone: false, tile: -1, way: 'down' as Way, at: -Infinity };
  private last: { hero: Hero; at: number } | null = null;
  private hw: Hardware | null = null;
  private u8 = new Uint8Array(0);
  private u16 = new Uint16Array(0);
  private u32 = new Uint32Array(0);
  private readonly ground = Object.assign(document.createElement('canvas'), { width: W, height: GROUND_H });
  private readonly piece = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  private readonly windows = new Windows();
  private readonly cover = new Uint8Array(W * GROUND_H);
  private nextSearch = 0;
  private readonly standing = Object.assign(document.createElement('canvas'), { width: W, height: GROUND_H });
  private readonly shade = Object.assign(document.createElement('canvas'), { width: W, height: GROUND_H });
  private still: { view: MapView; key: string } | null = null;
  /** `from` is where the hero last stood still with the picture in step. */
  private anchor: { x: number; y: number; dx: number; dy: number; map: string; from: string } | null = null;

  constructor(private readonly out: HTMLCanvasElement, private readonly black: Black, private readonly look: Look) {
    this.battle = new Battle(black, look);
    this.roster = new Roster(black);
    this.boxes = new Boxes(black, this.roster);
    this.scenes = new Scenes(black);
    this.chooser = new Chooser(black, look);
    this.naming = new Naming(black, look);
    this.starter = new Starter(black);
    out.width = W * SCALE;
    out.height = H * SCALE;
  }

  attach(memory: WebAssembly.Memory): void {
    this.u8 = new Uint8Array(memory.buffer);
    this.u16 = new Uint16Array(memory.buffer);
    this.u32 = new Uint32Array(memory.buffer);
  }

  /** True while the 3D view is wanted but the running game has not been found yet. */
  get searching(): boolean { return this.on && !this.hw; }

  reset(): void { this.hw = null; this.world.forget(); this.people.forget(); this.candidates = []; this.anchor = null; this.nextSearch = 0; }

  /** Which hero the game is offering, while Professor Birch asks if you are a boy or a girl. */
  choosing(): Slot | null {
    if (!this.hw) return null;
    for (let at = this.hw.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) {
      const step = this.u32[at >> 2] ?? 0;
      if (this.u8[at + 4] === 1 && step >= ASK_GENDER && step < ASK_NAME) return this.u16[(at + 8 + CHOSEN * 2) >> 1] ? 'girl' : 'boy';
    }
    return null;
  }

  /** The game's own start menu, from the moment it is drawn until it has faded away. */
  menu(): Menu | null {
    if (!this.hw || this.callback !== MEETING_BIRCH) return null;
    for (let at = this.hw.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) {
      const step = this.u32[at >> 2] ?? 0, data = (k: number) => this.u16[(at + 8 + k * 2) >> 1] ?? 0;
      if (this.u8[at + 4] === 1 && step > MENU_OPENS && step < MENU_ENDS) return { kind: data(0), item: data(1), ready: step === MENU_LISTENS };
    }
    return null;
  }

  /** True on the title, intro, start menu, ending and a restart: nothing there is a place to come back to. */
  get opening(): boolean { return !this.callback || OPENINGS.some(([from, to]) => this.callback >= from && this.callback < to); }

  /** True on Emerald's own intro and title screen. */
  get titled(): boolean { return [OPENINGS[1], OPENINGS[2]].some(([from, to]) => this.callback >= from && this.callback < to); }

  /** True once the story is on screen, with a place worth coming back to. */
  /** What the frame rate depends on: whether the 3D world shows, whether a fight is on, and where the player is. */
  get stance(): { solid: boolean; fighting: boolean; x: number; y: number } {
    if (!this.hw) return { solid: false, fighting: false, x: 0, y: 0 };
    const at = this.saved() >> 1;
    return { solid: this.solid, fighting: this.solid && !this.travelling, x: this.u16[at] ?? 0, y: this.u16[at + 1] ?? 0 };
  }

  get travelling(): boolean { return this.callback === ON_MAP; }

  /** True while the player has the game's own START menu open on the map. */
  get resting(): boolean {
    if (!this.hw || !this.travelling) return false;
    for (let at = this.hw.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) if (this.u8[at + 4] === 1 && this.u32[at >> 2] === START_MENU) return true;
    return false;
  }

  /** Gives the START menu its QUIT row. */
  offerQuit(): void { if (this.hw) addQuit(this.u16, this.hw.rom); }

  /** True while the START menu points at QUIT and is waiting for a button. */
  get quitting(): boolean {
    if (!this.hw || !this.resting) return false;
    const { iwram, wram } = this.hw;
    return this.u32[(iwram + MENU_STEP) >> 2] === MENU_WAITS && this.u8[wram + MENU_ROWS + (this.u8[wram + MENU_CURSOR] ?? 0)] === QUIT;
  }

  /** The START menu while it waits for a choice, with what a player wants to know at a glance. */
  rest(): Rest | null {
    if (!this.hw || !this.resting) return null;
    const { iwram, wram, rom } = this.hw, { u8, u32 } = this;
    if (u32[(iwram + MENU_STEP) >> 2] !== MENU_WAITS) return null;
    const name = (u32[(rom + PLACE_NAMES + (u8[wram + MAP_HEADER + 0x14] ?? 0) * 8 + 4) >> 2] ?? 0) - 0x08000000, now = performance.now();
    if (now - this.counted.at > ASK_AGAIN * 4) this.counted = { at: now, team: readParty(u8, wram, rom) };
    return { rows: [...u8.subarray(wram + MENU_ROWS, wram + MENU_ROWS + Math.min(9, u8[wram + MENU_COUNT] ?? 0))], cursor: u8[wram + MENU_CURSOR] ?? 0, place: name > 0 && name < 0x1000000 ? words(u8, rom + name, 20) : '', clock: this.sky.clock, weather: this.sky.sign, team: this.counted.team, girl: this.look.slot === 'girl' };
  }

  get onTeam(): boolean { return !this.stale && this.callback === PARTY_MENU; }
  get onBag(): boolean { return !this.stale && this.callback === BAG; }
  get teamLoose(): boolean { return this.onTeam && this.roster.loose; }
  /** True only while the game waits for one of the team to be chosen. During its messages it still works on the one chosen before, and that must not change under it. */
  get teamReady(): boolean {
    if (!this.hw || !this.onTeam) return false;
    for (let n = 0, at = this.hw.iwram + TASKS; n < 16; n++, at += TASK_SIZE) if (this.u8[at + 4] === 1 && this.u32[at >> 2] === CHOOSES_MEMBER) return true;
    return false;
  }
  get teamMoving(): boolean { return this.hw !== null && this.onTeam && movingMember(this.u8, this.hw.wram); }
  get switchLine(): number { return this.hw && this.onTeam ? switchLine(this.u8, this.u32, this.hw.wram) : -1; }
  pointMember(n: number): void { if (this.hw && this.teamReady) pointMember(this.u8, this.hw.wram, n); }
  pointMenu(row: number): void { if (this.hw) this.u8[this.hw.wram + MENU_CURSOR] = row; }

  /** True on foot, where holding B runs. On a bike it means something else. */
  get afoot(): boolean { return this.free && ((this.u8[(this.hw as Hardware).wram + AVATAR] ?? 0) & 0x0e) === 0; }

  /** True where going back is worth a button: any menu or page, and any list of choices on the map. */
  get menus(): boolean { return this.travelling ? this.talking && taps.choosing : (this.callback !== NAMING && !this.opening && this.callback !== BATTLE_STARTING && this.callback !== IN_BATTLE) || this.callback === IN_BATTLE; }

  /** Changes with every turn of the game's own main loop once a story is open. Its play clock stops for good after 999 hours, which is not a fault. */
  get beat(): number | null {
    if (!this.hw) return -1;
    const { iwram, wram } = this.hw, at = (this.u32[(iwram + SETTINGS_POINTER) >> 2] ?? 0) - 0x02000000 + wram;
    return at < wram || at > wram + 0x3f000 ? -1 : (this.u16[(at + 0xe) >> 1] ?? 0) >= 999 ? null : (this.u8[at + 0x11] ?? 0) * 60 + (this.u8[at + 0x12] ?? 0);
  }

  /** The seconds on the game's own play clock, which stand still when the game does. */
  get clock(): number {
    if (!this.hw) return 0;
    const { iwram, wram } = this.hw, at = (this.u32[(iwram + SETTINGS_POINTER) >> 2] ?? 0) - 0x02000000 + wram;
    return at >= wram && at <= wram + 0x3f000 ? this.u8[at + 0x11] ?? 0 : 0;
  }

  /** Online keeps the player's place by itself, so its START menu has no SAVE. Only the running copy changes, never the ROM file. */
  dropSave(): void {
    if (!this.hw) return;
    const at = (this.hw.rom + ADDS_SAVE) >> 1;
    if (SAVE_ROW.every((code, i) => this.u16[at + i] === code)) this.u16.fill(NOTHING, at, at + SAVE_ROW.length);
  }

  /** True while a new story waits in the moving truck, before anything has happened in it. */
  get arriving(): boolean {
    if (!this.hw || !this.travelling) return false;
    const { iwram, wram } = this.hw, save = (this.u32[(iwram + SAVE_POINTER) >> 2] ?? 0) - 0x02000000 + wram;
    return save >= wram && save <= wram + 0x3c000 && this.u8[save + 4] === TRUCK[0] && this.u8[save + 5] === TRUCK[1];
  }

  /** True when the player could walk: no scene, message or script is holding them. */
  get free(): boolean { return this.travelling && !this.u8[(this.hw as Hardware).iwram + CONTROLS_LOCKED] && this.u8[(this.hw as Hardware).iwram + SCRIPT_STATE] === SCRIPT_OVER; }

  /** How many Pokemon the player carries. */
  get team(): number { return this.hw ? this.u8[this.hw.wram + TEAM] ?? 0 : 0; }

  /** Has the game itself take a new online player home, and then give them their Pokemon and kit there. */
  settle(starter: number): void { this.perform(this.arriving ? bringHome(starter, this.look.slot) : handOver(starter)); }

  private perform(script: Uint8Array): void {
    this.u8.set(script, (this.hw as Hardware).rom + SPARE);
    this.run(SPARE);
  }

  private run(script: number): void {
    const { iwram } = this.hw as Hardware, at = iwram + SCRIPT;
    this.u8.fill(0, at, at + SCRIPT_SIZE);
    this.u32[(at + 8) >> 2] = 0x08000000 + script;
    this.u32[(at + 92) >> 2] = COMMANDS;
    this.u32[(at + 96) >> 2] = COMMANDS_END;
    this.u8[at + 1] = 1;
    // The game may look at any moment, so it is told to start only once everything is in place.
    this.u8[iwram + SCRIPT_STATE] = 0;
  }

  private drawStart(ctx: CanvasRenderingContext2D): boolean {
    const hw = this.hw as Hardware, { u8, u32, u16 } = this, scrolled = u16[(hw.io >> 1) + 9] ?? 0;
    this.start.draw(ctx, { rom: u8.subarray(hw.rom, hw.rom + 0x1000000), clock: sharedTime(), left: room.left, paper: { u8, u16, u32, ...hw }, pixel: (x, y) => this.pixel(0, x, y - scrolled), colours: this.colours() }, performance.now());
    return true;
  }

  /** Moves the weather and the sea on. This runs in every view, so changing the view cannot calm the water. */
  private weather(now: number): { outdoors: boolean; light: Air } {
    const outdoors = OUTDOORS.has(this.u8[(this.hw as Hardware).wram + MAP_TYPE] ?? 0), light = this.sky.update(now, outdoors, this.u8[this.saved() + WEATHER] ?? 0);
    this.watchWater(waterFor(light));
    this.guardSurf(outdoors);
    this.guardSwim();
    openMirageIsland(this.u16, (this.hw as Hardware).rom);
    this.bringTickets(now);
    return { outdoors, light };
  }

  private askedTickets = -Infinity;
  /** Sends a new Champion their tickets, out in a town where no story scene is waiting to begin. */
  private bringTickets(now: number): void {
    const { u8 } = this, { wram } = this.hw as Hardware;
    if (now - this.askedTickets < TICKETS_AGAIN || !this.free || this.resting || !TOWNS.has(u8[wram + MAP_TYPE] ?? 0) || (u8[wram + AVATAR] ?? 0) & SURFING) return;
    const flags = this.saved() + FLAGS, tickets = owed((flag) => ((u8[flags + (flag >> 3)] ?? 0) & (1 << (flag & 7))) !== 0);
    // A full Key Items pocket takes no tickets, so the letter comes once each time the game is opened.
    this.askedTickets = tickets.length ? Infinity : now;
    if (tickets.length) this.run(TICKET_SCRIPT);
  }

  /** Makes the running game refuse Surf while the sea is too rough for the party. The ROM file is never touched. */
  private guardSurf(outdoors: boolean): void {
    const { wram } = this.hw as Hardware, need = outdoors && this.black.ready ? NEEDS[this.water] : 0, surfer = this.surfer();
    this.answer(KNOWS_SURF, ASKS, ((this.u8[wram + AVATAR] ?? 0) & SURFING) !== 0 || (surfer !== null && surfer.metres >= need));
  }

  /** Lets one of the game's own yes or no questions run as it always does, or has it always say no. */
  private answer(question: number, asks: number, asking: boolean): void {
    const at = ((this.hw as Hardware).rom + question) >> 2, now = this.u32[at], wanted = asking ? asks : ANSWERS_NO;
    if ((now === asks || now === ANSWERS_NO) && now !== wanted) this.u32[at] = wanted;
  }

  private saved(): number { const { iwram, wram } = this.hw as Hardware; return (this.u32[(iwram + SAVE_POINTER) >> 2] ?? 0) - 0x02000000 + wram; }

  private get badge(): boolean { return ((this.u8[this.saved() + SURF_BADGE] ?? 0) & SURF_BADGE_BIT) !== 0; }

  /** The Pokemon that carries the hero over water. Without one they swim by themselves. */
  private rides(): Surfer | null { return this.badge ? this.surfer() : null; }

  /** Reading the whole party takes a while, and it cannot change many times a second. */
  private surfer(): Surfer | null {
    const { wram, rom } = this.hw as Hardware, now = performance.now();
    if (now - this.asked.at > ASK_AGAIN) this.asked = { at: now, surfer: findSurfer(this.u8, wram, rom) };
    return this.asked.surfer;
  }

  private get alone(): boolean { return this.black.ready && !this.rides(); }

  /** What pressing A at the water's edge does: a reason to stay ashore, a swim, or null when the game should decide as usual. */
  meetsWater(): { stay: string } | 'swim' | null {
    if (!this.hw || this.callback !== ON_MAP || !this.black.ready || !this.free || !this.team || this.resting) return null;
    const { u8, u32 } = this, { wram } = this.hw, type = u8[wram + MAP_TYPE] ?? 0, outdoors = OUTDOORS.has(type), map = this.savedMap(), way = this.hero()?.way;
    if (!map || !way || (u8[wram + AVATAR] ?? 0) & SURFING || !(outdoors || type === UNDERGROUND)) return null;
    const [dx, dy] = STEPS[way], x = map.heroX + dx, y = map.heroY + dy, me = u8[wram + AVATAR + 5] ?? 0, ahead = this.world.footing(this.memory(), map, x, y);
    if (!ahead.water || ahead.solid || ahead.level !== WATER_LEVEL || ((u8[wram + OBJECTS + me * OBJECT_SIZE + STANDS_AT] ?? 0) & 15) !== GROUND_LEVEL) return null;
    for (let n = 0, at = wram + OBJECTS; n < 16; n++, at += OBJECT_SIZE) if (n !== me && (u32[at >> 2] ?? 0) & 1 && this.u16[(at + 0x10) >> 1] === x + MAP_BORDER && this.u16[(at + 0x12) >> 1] === y + MAP_BORDER) return null;
    const need = outdoors ? NEEDS[this.water] : 0, surfer = this.rides();
    if (surfer) return surfer.metres < need ? { stay: `The sea is ${this.water}. ${surfer.name} is ${surfer.metres.toFixed(1)} m; you need ${need.toFixed(1)} m or calmer weather.` } : null;
    return need ? { stay: `The water is too ${this.water} to swim. You need a big Water Pokemon that knows SURF.` } : 'swim';
  }

  /** Has the game ask, and then take the hero into the water without a Pokemon. They may climb out on any shore. */
  swim(): void {
    this.u16[((this.saved() + VARS) >> 1) + SPENT] = 0;
    this.guardSwim();
    this.run(SWIM_SCRIPT);
  }

  /**
   * Puts our own scenes into the running game before any place is opened. CONTINUE can land in the middle of one, and
   * the game stops for good on a scene that is not there. Where one-off scenes go, one caught halfway lets go and ends.
   */
  private writeScenes(rom: number): void {
    const { u8 } = this;
    if (u8[rom + SWIM_SCRIPT] !== UNUSED) return;
    u8.fill(PASSES, rom + SPARE, rom + SWIM_SCRIPT - 2);
    u8.set([RELEASES, ENDS], rom + SWIM_SCRIPT - 2);
    u8.set(goSwimming(0x08000000 + SWIM_SCRIPT), rom + SWIM_SCRIPT);
    u8.set(drown(0x08000000 + DROWN_SCRIPT), rom + DROWN_SCRIPT);
    u8.set(deliver(0x08000000 + TICKET_SCRIPT), rom + TICKET_SCRIPT);
  }

  /** Keeps the game's water rules in step with a hero who has no Pokemon under them. */
  private guardSwim(): void {
    const { rom, wram } = this.hw as Hardware, alone = this.alone, swimming = ((this.u8[wram + AVATAR] ?? 0) & SURFING) !== 0, steps = (rom + SURF_STEPS) >> 2;
    // The game would show a Pokemon first. A swimmer goes straight to the jump.
    const [pose, show, jump, end] = SURF_STEP;
    if (this.u32[steps + 2] === jump && this.u32[steps + 3] === end) { this.u32[steps] = alone ? jump : pose; this.u32[steps + 1] = alone ? end : show; }
    const early = alone && swimming && !this.badge;
    this.answer(MEETS_WILD, MEETS, !early);
    if (alone && swimming) { this.wetAt = performance.now(); this.breathe(); } else this.ticks = -1;
  }

  private breath(): number { return Math.max(0, 1 - (this.u16[((this.saved() + VARS) >> 1) + SPENT] ?? 0) / BREATH); }

  /** Swimming costs breath, counted by the game's own clock. Talking, battles and menus do not. */
  private breathe(): void {
    const at = this.owner(), now = at ? this.clock * 60 + (this.u8[at + 0x12] ?? 0) : -1, before = this.ticks;
    this.ticks = this.free ? now : -1;
    if (now < 0 || before < 0 || !this.free) return;
    const passed = (now - before + 3600) % 3600, slot = ((this.saved() + VARS) >> 1) + SPENT, was = this.breath();
    if (!passed || passed > 600) return;
    this.u16[slot] = Math.min(BREATH, (this.u16[slot] ?? 0) + spent(passed, this.water));
    if (was > 0.35 && this.breath() <= 0.35) this.tell('You are getting tired. Head for the shore!');
    if (this.breath() > 0) return;
    this.ticks = -1;
    this.run(DROWN_SCRIPT);
  }

  /** What is left of the swimmer's breath. */
  private drawBreath(g: CanvasRenderingContext2D, now: number): void {
    if (!this.hw || !this.free || !this.alone || !((this.u8[this.hw.wram + AVATAR] ?? 0) & SURFING)) return;
    const left = this.breath(), wide = 240, x = (WIDE - wide) / 2, y = this.out.height - 46;
    g.save();
    g.fillStyle = 'rgba(18, 23, 35, 0.94)';
    g.fillRect(x - 6, y - 6, wide + 12, 24);
    g.fillStyle = '#2b3650';
    g.fillRect(x, y, wide, 12);
    g.fillStyle = left > 0.35 ? '#4aa8ff' : left > 0.15 || Math.floor(now / 200) & 1 ? '#ffc857' : '#ff5d5d';
    g.fillRect(x, y, Math.round(wide * left), 12);
    g.restore();
  }

  /** Shows words over our own view. Emerald's plain picture has nowhere for them, so the page says them. */
  tell(text: string): void { this.notice = { text, at: performance.now() }; if (!this.on) this.aloud?.(text); }

  private memory() { const { u8, u16, u32 } = this, { wram, rom, vram } = this.hw as Hardware; return { u8, u16, u32, wram, rom, vram }; }

  private drawNotice(g: CanvasRenderingContext2D, now: number): void {
    const age = now - this.notice.at;
    if (age > NOTICE) return;
    g.save();
    g.globalAlpha = Math.min(1, age / 160, (NOTICE - age) / 400);
    g.font = '600 24px system-ui, sans-serif';
    const wide = Math.min(this.out.width - 40, g.measureText(this.notice.text).width + 48), x = (WIDE - wide) / 2;
    g.fillStyle = 'rgba(18, 23, 35, 0.94)';
    g.fillRect(x, 24, wide, 52);
    g.fillStyle = '#4aa8ff';
    g.fillRect(x, 24, 4, 52);
    g.fillStyle = '#f2f6fa';
    g.textBaseline = 'middle';
    g.fillText(this.notice.text, x + 26, 51, wide - 40);
    g.restore();
  }

  get callback(): number { return this.hw ? this.u32[(this.hw.iwram + CB2_ADDRESS) >> 2] ?? 0 : 0; }

  private isRom(p: number): boolean {
    return p > 0 && p + 0xb0 < this.u8.length && this.u8[p + 0xac] === 0x42 && this.u8[p + 0xad] === 0x50 && this.u8[p + 0xae] === 0x45 && this.u8[p + 0xaf] === 0x45;
  }

  /** The emulator keeps its RAM pointers side by side, followed by the I/O registers; video memory sits in the same structure. */
  private locate(): Hardware[] {
    const { u32 } = this, found: Hardware[] = [];
    for (let i = 3; i < u32.length - 0x4000; i++) {
      const rom = u32[i] ?? 0;
      if (rom < 0x10000 || rom & 3 || !this.isRom(rom)) continue;
      const iwram = u32[i - 1] ?? 0, wram = u32[i - 2] ?? 0;
      if (iwram < 0x10000 || wram < 0x10000 || iwram & 3 || wram & 3 || iwram >= this.u8.length || wram >= this.u8.length) continue;
      const video = this.locateVideo(i, wram);
      if (video) found.push({ rom, io: (i + 1) * 4, iwram, wram, ...video });
    }
    return found;
  }

  /** Finds the colour table by comparing it with the game's own copy. Other memory can have the same shape, above all before the title screen has loaded. */
  private locateVideo(from: number, wram: number): { palette: number; vram: number; oam: number } | null {
    const { u16, u32 } = this;
    let best: { palette: number; vram: number; oam: number } | null = null, closest = SAME_COLOURS;
    for (let i = Math.max(0x100, from - 0x4000); i < from + 0x4000; i++) {
      const vram = u32[i] ?? 0;
      if (vram < 0x10000 || vram & 3 || vram + 0x18000 > this.u8.length) continue;
      let shapes = 0;
      while (shapes < 128 && ((u16[(i + 1) * 2 + shapes * 4] ?? 0) >> 14) < 3) shapes++;
      if (shapes < 128) continue;
      const palette = i * 4 - 0x400, match = this.sameColours(palette, wram);
      if (match >= closest) { closest = match; best = { palette, vram, oam: (i + 1) * 4 }; }
    }
    return best;
  }

  /** How much of a colour table agrees with the game's copy, from 0 to 1. Zero when the game has too few colours loaded to tell. */
  private sameColours(palette: number, wram: number): number {
    let used = 0, same = 0;
    for (let k = 0; k < 512; k++) {
      const c = this.u16[((wram + FADED) >> 1) + k] ?? 0;
      if (!c) continue;
      used++;
      if (this.u16[(palette >> 1) + k] === c) same++;
    }
    return used < FEW_COLOURS ? 0 : same / used;
  }

  /** Returns true when the depth view was drawn; menus and battles keep the normal picture. */
  draw(): boolean {
    const now = performance.now();
    if (!this.connect(now)) return this.on && now - this.drawnAt < HOLD;
    const drawn = this.paint();
    if (drawn) this.drawnAt = now;
    return drawn;
  }

  private wipe(g: CanvasRenderingContext2D): void { g.clearRect(-room.left, 0, this.out.width, this.out.height); }

  /** Fits the picture to the screen: always 640 dots high, and as wide as the screen is. */
  fit(aspect: number): void {
    const wide = Math.max(WIDE, Math.min(MOST_WIDE, Math.round((TALL * aspect) / 2) * 2));
    if (this.out.width !== wide) this.out.width = wide;
  }

  /** A point of the picture, from 0 to 1 each way, in the dots its pages are laid out on. */
  dot(x: number, y: number): [number, number] { return [x * this.out.width - room.left, y * TALL]; }

  /** True while the game is showing words or a choice on the map. */
  get talking(): boolean { return this.windows.open; }

  /** Draws this moment of the game. Once the story has begun the game's own picture never shows by itself: the last one of ours stays up, and a page that lasts is set into our stage. */
  private paint(): boolean {
    const was = this.solid, now = performance.now();
    this.stale = false;
    const made = this.compose();
    if (this.titled) this.warm();
    this.greet(now, made);
    if (made || this.entrance.on) { this.composedAt = now; return true; }
    if (!this.hw || !this.on || !this.solid3d || this.opening || !this.black.ready) return false;
    if (now - this.composedAt < BRIDGE) { this.solid = was; this.stale = true; return true; }
    const ctx = this.out.getContext('2d');
    return ctx !== null && this.frame(ctx);
  }
  private composedAt = -Infinity;

  /** The opening gives time to build the place the player left. */
  private warm(): void {
    if (!this.hw || !this.diorama?.ready) return;
    const { u8, u16, u32, hw } = this, [group = NaN, number = NaN] = (localStorage.getItem(LAST_LAND) ?? '').split('.').map(Number);
    if (Number.isInteger(group) && Number.isInteger(number)) this.attempt((d) => { d.warm({ u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, group, number); return true; });
  }
  private lastLand = '';
  private remember(): void {
    const at = this.saved(), here = `${this.u8[at + 4]}.${this.u8[at + 5]}`;
    if (here === this.lastLand) return;
    this.lastLand = here;
    localStorage.setItem(LAST_LAND, here);
  }
  private readonly entrance = new Entrance();
  private met = false;
  /** How close a waiting legend is, from 0 to 1. */
  awe = 0;

  /** True while a great opponent makes their entrance over the battle. */
  get entering(): boolean { return this.entrance.on; }
  skipEntrance(): void { this.entrance.skip(performance.now()); }

  /** Draws the entrance of whoever the battle about to start is against, if they are worth one. */
  private greet(now: number, made: boolean): void {
    if (!this.hw || !this.on || !this.solid3d || !this.black.ready) return;
    const { callback } = this, { u8, u16, u32, hw } = this, memory = { u8, u16, u32, ...hw }, ctx = this.out.getContext('2d');
    if (ctx && callback === ON_MAP && this.solid && !this.opening) { this.cheer(now); this.battle.glory.draw(ctx, now); }
    if (callback === ON_MAP || this.opening) { this.met = this.battle.grand = false; this.entrance.clear(); return; }
    if (callback === BATTLE_STARTING && !this.met && now - this.startedAt > SHUT_AFTER + SHUT_IN) { this.met = true; const moment = momentOf(memory); this.battle.grand = moment !== null; this.entrance.begin(moment, memory, this.black, now); }
    if (ctx && this.entrance.on) this.entrance.draw(ctx, memory, callback === IN_BATTLE && made && this.battle.fade(memory) > 0.6, now);
  }

  private badges = { won: 0, place: 0 };
  private leaping = false;
  /** Marks a new badge with sparks, and the landing from a ledge with a tap of the phone. */
  private cheer(now: number): void {
    const { u8, hw } = this, { wram } = hw as Hardware, save = this.saved(), won = [0, 1, 2, 3, 4, 5, 6, 7].filter((n) => (u8[save + FLAGS + ((FIRST_BADGE + n) >> 3)] ?? 0) & (1 << ((FIRST_BADGE + n) & 7))).length;
    const place = ((u8[save + 4] ?? 0) << 8) | (u8[save + 5] ?? 0), action = u8[wram + OBJECTS + (u8[wram + AVATAR + 5] ?? 0) * OBJECT_SIZE + DOING] ?? 0, leaping = action >= LEAPS[0] && action <= LEAPS[1];
    if (won === this.badges.won + 1 && place === this.badges.place) this.battle.glory.begin('badge', now);
    this.badges = { won, place };
    if (this.leaping && !leaping) buzz('light');
    this.leaping = leaping;
  }

  /** Passes on the mood of the place, and how near the hero has come to the legend waiting in it. */
  private feel(d: Diorama, walking: boolean): void {
    const { u8, u16, hw } = this, { wram } = hw as Hardware, at = this.saved(), group = u8[at + 4] ?? 0, map = u8[at + 5] ?? 0, x = (u16[at >> 1] ?? 0) + 7, y = (u16[(at + 2) >> 1] ?? 0) + 7;
    d.mood = moodAt(group, map);
    let near = 0;
    if (walking && isLair(group, map)) for (let n = 0; n < 16; n++) {
      const who = wram + OBJECTS + n * OBJECT_SIZE;
      if (!((u8[who] ?? 0) & 1) || u8[who + 8] === PLAYER_ID) continue;
      near = Math.max(near, 1 - (Math.hypot((u16[(who + 0x10) >> 1] ?? 0) - x, (u16[(who + 0x12) >> 1] ?? 0) - y) - 1.5) / 7);
    }
    this.awe += (Math.max(0, Math.min(1, near)) - this.awe) * 0.035;
    d.awe = this.awe;
  }
  /** Set while the last picture stays up and the game has already gone on to another page. A tap now would be meant for what is no longer there. */
  stale = false;

  private compose(): boolean {
    this.solid = false;
    taps.clear();
    const canvas = this.out.getContext('2d');
    if (canvas) lay(canvas, this.out.width - WIDE, PAGES.has(this.callback) && !this.start.open && !this.starter.open);
    if (!this.hw) return false;
    const page = this.start.open ? this.out.getContext('2d') : null;
    if (page) return this.drawStart(page);
    const first = this.starter.open ? this.out.getContext('2d') : null;
    if (first) { this.starter.draw(first, { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw }, performance.now()); return true; }
    this.bare = false;
    if (!this.on) { if (this.callback === ON_MAP) this.weather(performance.now()); return false; }
    const io = this.hw.io >> 1, dispcnt = this.u16[io] ?? 0;
    const ctx = this.out.getContext('2d');
    if (!ctx) return false;
    const { callback } = this, empty = !(dispcnt & 0xf00) || (dispcnt & 0x80) !== 0;
    const playing = callback === ON_MAP || callback === BATTLE_STARTING, loading = SETTING_UP.has(callback) || (!playing && callback >= MAP_CODE && callback < MAP_CODE_END);
    if (loading || (empty && (playing || callback === IN_BATTLE || callback === DEX || callback === SHOP))) {
      flood(ctx, '#000');
      return true;
    }
    if (empty || ((dispcnt & 7) !== 0 && callback !== IN_BATTLE && callback !== FLYING && callback !== NAVIGATOR)) return false;
    this.battle.changing = EVOLVING.has(this.callback) ? this.evolving().slice(0, 2) : [];
    this.battle.step = this.battle.changing.length ? this.evolving()[2] ?? 0 : 0;
    if (this.battle.changing.length && this.solid3d) { const shown = this.drawBattle(ctx); this.battle.answers(); return shown; }
    if (this.callback === IN_BATTLE && this.solid3d) return this.drawDex(ctx) || this.drawBattle(ctx);
    if (this.callback === PARTY_MENU) return this.roster.draw(ctx, { u8: this.u8, wram: this.hw.wram, rom: this.hw.rom }, (bg, x, y) => this.pixel(bg, x, y), this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw }), performance.now());
    if (this.callback === PC_BOXES) return this.boxes.draw(ctx, { u8: this.u8, u32: this.u32, ...this.hw }, (bg, x, y) => this.pixel(bg, x, y), this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw }), performance.now());
    if (this.black.ready && (callback === FLYING || callback === NAVIGATOR || callback === CLOCK || callback === EGG)) {
      const memory = { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw }, fade = this.battle.fade(memory), now = performance.now(), read = (bg: number, x: number, y: number) => this.pixel(bg, x, y);
      if (callback === FLYING) return this.atlas.draw(ctx, memory, true, fade, now);
      if (callback === NAVIGATOR) return this.drawNavigator(ctx, fade, now);
      if (!this.original) return false;
      if (callback === CLOCK) this.bare = this.scenes.clock(ctx, memory, this.original, read, fade, now); else this.scenes.egg(ctx, memory, this.original, read, this.colours(), now);
      return true;
    }
    if (this.callback === BAG) return this.drawBag(ctx);
    if (this.callback === SUMMARY || this.callback === CARD) return this.drawPages(ctx, this.callback === CARD);
    if (this.callback === DEX) return this.drawDex(ctx);
    if (this.callback === SHOP) return this.drawShop(ctx);
    if (this.callback === BAG_OF_THREE && this.black.ready) return this.drawThree(ctx);
    if (this.callback === STARTER_CHOSEN || this.callback === FIRST_BATTLE) { this.shut(ctx, performance.now() - this.startedAt + SHUT_AFTER); return true; }
    if (this.callback === OPTIONS && this.black.ready) { this.options.draw(ctx, { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw }, this.black, this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw })); return true; }
    if (this.callback === NAMING && this.black.ready) return this.naming.draw(ctx, { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw }, this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw }));
    if (this.callback === MEETING_BIRCH && this.chooser.open) { this.chooser.draw(ctx, { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw }, this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw }), performance.now()); return true; }
    if (this.callback === MEETING_BIRCH) return this.battle.introduce(ctx, { u8: this.u8, u16: this.u16, ...this.hw }, this.colours(), (bg, x, y) => this.pixel(bg, x, y), performance.now());
    // Many pages open through a step or two of their own. Our last picture stays up meanwhile, and only a page that lasts is framed.
    if (this.callback !== ON_MAP && this.callback !== BATTLE_STARTING) return false;
    const colours = this.colours();
    const scroll = () => [this.u16[io + 10] ?? 0, this.u16[io + 11] ?? 0] as const;
    let [sx, sy] = scroll();
    const now = performance.now(), { outdoors, light } = this.weather(now);
    const starting = this.callback === BATTLE_STARTING, brightness = this.battle.fade({ u8: this.u8, u16: this.u16, ...this.hw }), lit = brightness > NEARLY_BLACK;
    const { u8, u16, u32, hw } = this, room = u8[hw.wram + MAP_TYPE] === ROOM, standing = (outdoors || room || this.modelled()) && this.solid3d;
    const look = () => {
      const map = this.findMap();
      if (!map || !standing) this.drawGround(colours);
      return { map, actors: map && standing ? [...this.beyond(colours, map), ...this.visitor(colours, map), ...this.actors(colours, false)] : [] };
    };
    let { map, actors } = look();
    // The game runs on its own thread; if it scrolled while we were reading, read again so the ground and the people stay in step.
    if (scroll().join() !== `${sx},${sy}`) { [sx, sy] = scroll(); ({ map, actors } = look()); }
    if (this.arriving) actors = actors.filter((a) => a.hero);
    if (!starting) { this.track(sx, sy); this.startedAt = now; }
    if (map && standing && this.modelled() && this.attempt((d) => { this.feel(d, true); return d.walk({ u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, map, this.setting(), actors, light, this.unlit(), brightness, now); })) {
      this.wipe(ctx);
      this.solid = true;
      if (starting) {
        const field = this.savedMap();
        if (field) this.attempt((d) => { d.brace({ u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, field, this.setting()); return true; });
        this.shut(ctx, now - this.startedAt);
        return true;
      }
      if (outdoors) this.remember();
      this.drawOverlay(ctx, colours, dispcnt);
      this.drawBreath(ctx, now);
      this.drawNotice(ctx, now);
      return true;
    }
    if (this.solid3d && this.expected(now)) { flood(ctx, '#000'); return true; }
    if (map && standing) {
      this.world.render(ctx, { u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, colours, map, actors, light, room, outdoors ? { water: lit ? this.water : 'calm', lit: brightness, now } : null, outdoors);
      this.drawLight(ctx, light);
      if (outdoors && lit) this.world.glow(ctx, light.lamp);
      if (outdoors && lit) this.ambience.draw(ctx, now, this.travelled.x, this.travelled.y, light.lamp, light.calm);
      if (lit) this.sky.draw(ctx, now, this.travelled.x * ZOOM, this.travelled.y * ZOOM);
      this.drawOverlay(ctx, colours, dispcnt);
      this.drawBreath(ctx, now);
      this.drawNotice(ctx, now);
      return true;
    }
    const solid = map && u8[hw.wram + MAP_TYPE] !== UNDERGROUND ? this.findSolid(map) : [];
    this.drawStanding(colours, dispcnt, solid);
    const left = WIDE / 2 - (W / 2) * ZOOM, top = this.out.height / 2 - (H / 2) * ZOOM;
    const place = (g: CanvasRenderingContext2D, image: HTMLCanvasElement, dx = 0, dy = 0) =>
      g.drawImage(image, left + dx * ZOOM, top + (dy - ABOVE) * ZOOM, W * ZOOM, GROUND_H * ZOOM);
    ctx.imageSmoothingEnabled = false;
    flood(ctx, '#000');
    place(ctx, this.ground);
    this.castShadows();
    ctx.globalAlpha = light.shadow;
    ctx.filter = 'blur(3px)';
    place(ctx, this.shade, light.sx, light.sy);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    place(ctx, this.standing);
    if (map) this.world.falls(ctx, { u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, colours, map, (x, y) => [left + x * ZOOM, top + y * ZOOM, ZOOM], brightness, now);
    this.drawActors(ctx, colours, left, top);
    this.drawLight(ctx, light);
    this.sky.draw(ctx, now, this.travelled.x * ZOOM, this.travelled.y * ZOOM);
    this.drawOverlay(ctx, colours, dispcnt);
    this.drawBreath(ctx, now);
    this.drawNotice(ctx, now);
    return true;
  }

  /** Slanted shutters close over the whole width as a battle starts, and stay shut until it is ready. */
  private shut(g: CanvasRenderingContext2D, since: number): void {
    const t = Math.max(0, Math.min(1, (since - SHUT_AFTER) / SHUT_IN)), wide = this.out.width, reach = (wide / 2 + TALL * 0.2) * t * t * (3 - 2 * t), lean = TALL * 0.1;
    if (since < SHUT_AFTER) { flood(g, `rgba(255, 255, 255, ${0.5 * Math.abs(Math.sin((since / SHUT_AFTER) * Math.PI * 2))})`); return; }
    g.fillStyle = '#000';
    for (const [edge, way] of [[-room.left, 1], [wide - room.left, -1]] as const) {
      g.beginPath();
      g.moveTo(edge - way * lean * 2, 0); g.lineTo(edge + way * reach - lean, 0); g.lineTo(edge + way * reach + lean, TALL); g.lineTo(edge - way * lean * 2, TALL);
      g.fill();
    }
  }
  private startedAt = 0;

  private connect(now: number): boolean {
    if (!this.u8.length) return false;
    if (!this.hw) {
      // A restarted game leaves a dead copy of itself in memory. Only the live one keeps counting frames.
      const live = this.candidates.find(({ hw, frame }) => this.u32[(hw.iwram + FRAME_COUNTER) >> 2] !== frame);
      if (!live) {
        if (performance.now() < this.nextSearch) return false;
        this.candidates = this.locate().map((hw) => ({ hw, frame: this.u32[(hw.iwram + FRAME_COUNTER) >> 2] ?? 0 }));
        this.nextSearch = performance.now() + 1000;
        return false;
      }
      this.hw = live.hw;
      cure(this.u16, live.hw.rom);
      this.writeScenes(live.hw.rom);
      shake(this.u32, live.hw.iwram);
      this.shownAt = this.matchedAt = now;
    }
    const io = this.hw.io >> 1, dispcnt = this.u16[io] ?? 0;
    if (this.u32[(this.hw.io >> 2) - 1] !== this.hw.rom || this.u32[(this.hw.oam >> 2) - 1] !== this.hw.vram) { this.reset(); return false; }
    // Restarting the game moves its memory; an empty display that stays empty means we are reading the old copy.
    if (dispcnt & 0xf00) this.shownAt = now;
    if (now - this.shownAt > LOST) { this.reset(); return false; }
    // A battle's opening flash writes colours of its own, so only settled scenes can show that we are reading the wrong table.
    const settled = this.callback === ON_MAP || this.callback === MEETING_BIRCH;
    if (!settled || this.sameColours(this.hw.palette, this.hw.wram) >= SAME_COLOURS || !this.coloursLoaded()) this.matchedAt = now;
    if (now - this.matchedAt > LOST) { this.reset(); return false; }
    return true;
  }

  private coloursLoaded(): boolean {
    const at = ((this.hw as Hardware).wram + FADED) >> 1;
    let used = 0;
    for (let k = 0; k < 512; k++) if (this.u16[at + k]) used++;
    return used >= FEW_COLOURS;
  }

  /** Professor Birch's bag, with the three Pokemon to choose from. */
  private drawThree(ctx: CanvasRenderingContext2D): boolean {
    const { u8, u16, u32 } = this, hw = this.hw as Hardware;
    for (let at = hw.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) {
      const step = u32[at >> 2] ?? 0;
      if (u8[at + 4] !== 1 || step < LOOKS[0] || step >= LOOKS[1]) continue;
      this.startedAt = performance.now();
      this.starter.mirror(ctx, { u8, u16, u32, ...hw }, { at: Math.min(2, u16[(at + 8) >> 1] ?? 0), asking: step >= SURE[0] && step < SURE[1], yes: !u8[hw.wram + ANSWER] }, this.battle.fade({ u8, u16, ...hw }, 0, 256), performance.now());
      return true;
    }
    return false;
  }

  private drawBag(ctx: CanvasRenderingContext2D): boolean {
    const hw = this.hw as Hardware, base = (pointer: number) => hw.wram + (this.u32[(hw.iwram + pointer) >> 2] ?? 0) - 0x02000000;
    const memory = { u8: this.u8, u16: this.u16, wram: hw.wram, rom: hw.rom, save: base(SAVE_POINTER), settings: base(SETTINGS_POINTER) };
    return this.pack.draw(ctx, memory, (bg, x, y) => this.pixel(bg, x, y), this.battle.fade({ u8: this.u8, u16: this.u16, ...hw }, 0, 256), performance.now());
  }

  private drawDex(ctx: CanvasRenderingContext2D): boolean {
    const hw = this.hw as Hardware, { u8, u16, u32 } = this, settings = hw.wram + (u32[(hw.iwram + SETTINGS_POINTER) >> 2] ?? 0) - 0x02000000;
    const memory = { u8, u16, u32, ...hw, settings }, fade = this.battle.fade({ u8, u16, ...hw }, 0, 256), now = performance.now();
    if (this.callback === IN_BATTLE) {
      const shown = this.dex.drawCaught(ctx, memory, this.black, fade, now);
      if (shown) this.battle.camera(now);
      return shown;
    }
    return this.dex.draw(ctx, memory, this.black, this.look.slot, (bg, x, y) => this.pixel(bg, x, y), this.colours(), fade, now);
  }

  private drawShop(ctx: CanvasRenderingContext2D): boolean {
    const hw = this.hw as Hardware, { u8, u16, u32 } = this, base = (pointer: number) => hw.wram + (u32[(hw.iwram + pointer) >> 2] ?? 0) - 0x02000000;
    return this.shop.draw(ctx, { u8, u16, u32, ...hw, save: base(SAVE_POINTER), settings: base(SETTINGS_POINTER) }, this.pack, (bg, x, y) => this.pixel(bg, x, y), this.colours(), this.battle.fade({ u8, u16, ...hw }, 0, 256), performance.now());
  }

  private drawPages(ctx: CanvasRenderingContext2D, card: boolean): boolean {
    const hw = this.hw as Hardware, { u8, u16, u32 } = this, now = performance.now(), fade = this.battle.fade({ u8, u16, ...hw }, 0, 256), pixel = (bg: number, x: number, y: number) => this.pixel(bg, x, y);
    if (!card) return this.summary.draw(ctx, { u8, u16, u32, ...hw }, this.black, pixel, fade, now);
    return this.card.draw(ctx, { u8, u16, u32, ...hw, save: hw.wram + (u32[(hw.iwram + SAVE_POINTER) >> 2] ?? 0) - 0x02000000 }, this.black, pixel, fade, now);
  }

  /** What a battle is asking for, for the touch buttons. Null when we are not the ones drawing it. */
  turn(): Turn | null {
    if (!this.hw || !this.on || !this.solid3d || this.callback !== IN_BATTLE) return null;
    if (this.entrance.on) return { ask: 'tap', cursor: 0, moves: [], drawn: false, balls: { ours: [], theirs: [] }, who: '', undo: false };
    const { u8, u16, u32 } = this, { iwram, wram, rom } = this.hw, arrow = this.battle.arrow, drawn = performance.now() - this.fought < 200, waits = [0, 2].map((n) => ({ n, what: ((u32[(iwram + CONTROLLERS + n * 4) >> 2] ?? 0) & ~1) - 0x08000000 }));
    const party = (from: number): Ball[] => [0, 1, 2, 3, 4, 5].map((n) => { const at = (wram + from + n * MEMBER_SIZE) >> 1; return !u16[at + 0x58 / 2] ? 'none' : u16[at + 0x56 / 2] ? 'ready' : 'out'; });
    // Only a trainer has a party to show. A wild Pokemon stands alone.
    const kind = u32[(wram + BATTLE_KIND) >> 2] ?? 0, balls = { ours: party(OUR_PARTY), theirs: kind & 8 ? party(THEIR_PARTY) : [] };
    const lesson = isLesson(kind) ? lessonShows(u16[(this.hw.io >> 1) + 9] ?? 0) : null;
    const own = lesson ? (lesson === 'tap' ? undefined : { n: 0, what: lesson === 'action' ? ASKS_ACTION : ASKS_MOVE }) : waits.find(({ what }) => what === ASKS_ACTION || what === ASKS_MOVE);
    if (!lesson && waits[0]?.what === ASKS_SAFARI) return { ask: 'safari', cursor: u8[wram + ACTION_CURSOR] ?? 0, moves: [...SAFARI], drawn, balls: { ours: [], theirs: [] }, who: '', undo: false };
    const aiming = lesson ? undefined : waits.find(({ what }) => what === ASKS_TARGET);
    if (aiming) {
      const moves = PLACES.map((n) => { const at = wram + BATTLERS + n * BATTLER_SIZE, there = n !== aiming.n && (u16[(at + 0x28) >> 1] ?? 0) > 0; return { name: there ? words(u8, at + 0x30, 10) : '', type: n & 1 ? 10 : 12, pp: 1, most: 1, note: n & 1 ? 'Foe' : 'Your side' }; });
      return { ask: 'target', cursor: PLACES.findIndex((n) => n === this.target), moves, drawn, balls, who: '', undo: false };
    }
    if (!own) {
      const ask: Ask = lesson ?? (!drawn || !arrow ? 'tap' : asksYesNo(arrow) ? 'yesno' : 'pad');
      return { ask, cursor: ask === 'yesno' && arrow && arrow.top >= 80 ? 1 : 0, moves: [], drawn, balls, who: '', undo: false };
    }
    // With two Pokemon out, the buttons say whose turn it is, and the second one can hand the choice back to the first.
    const who = kind & 1 ? words(u8, wram + BATTLERS + own.n * BATTLER_SIZE + 0x30, 10) : '';
    if (own.what === ASKS_ACTION) return { ask: 'action', cursor: u8[wram + ACTION_CURSOR + own.n] ?? 0, moves: [], drawn, balls, who, undo: own.n === 2 };
    const at = wram + BATTLERS + own.n * BATTLER_SIZE, extra = u8[at + 0x3b] ?? 0;
    const moves = [0, 1, 2, 3].flatMap((i) => {
      const id = u16[(at + 0x0c + i * 2) >> 1] ?? 0, about = rom + MOVES + id * MOVE_SIZE, base = u8[about + 4] ?? 0;
      return id ? [{ name: words(u8, rom + MOVE_NAMES + id * MOVE_NAME, MOVE_NAME), type: u8[about + 2] ?? 0, pp: u8[at + 0x24 + i] ?? 0, most: base + Math.floor((base * 20 * ((extra >> (i * 2)) & 3)) / 100) }] : [];
    });
    return { ask: 'moves', cursor: u8[wram + MOVE_CURSOR + own.n] ?? 0, moves, drawn, balls, who, undo: false };
  }

  /** Whom the game's own pointer is on while a move is being aimed. */
  get target(): number { return this.hw ? this.u8[this.hw.iwram + AIMED_AT] ?? 0 : 0; }

  /** Puts the game's own arrow on a choice, ready for A. */
  point(cursor: number): void {
    const { iwram, wram } = this.hw as Hardware;
    for (const n of [0, 2]) {
      const what = ((this.u32[(iwram + CONTROLLERS + n * 4) >> 2] ?? 0) & ~1) - 0x08000000, at = what === ASKS_ACTION || what === ASKS_SAFARI ? ACTION_CURSOR : what === ASKS_MOVE ? MOVE_CURSOR : 0;
      if (at) { this.u8[wram + at + n] = cursor; return; }
    }
  }

  set besideFight(to: Battle['apart']) { this.battle.apart = to; }

  /** A page we have not redrawn. Its cursor is part of its picture, so it is played with the buttons. */
  private frame(g: CanvasRenderingContext2D): boolean {
    if (this.opening || !this.original || !this.black.ready) return false;
    this.bare = true;
    lay(g, this.out.width - WIDE, false);
    this.scenes.plain(g, this.original);
    return true;
  }

  /** Returns false for the parts of the PokéNav that fill the screen with a picture of their own. */
  private drawNavigator(ctx: CanvasRenderingContext2D, fade: number, now: number): boolean {
    const memory = { u8: this.u8, u16: this.u16, u32: this.u32, ...(this.hw as Hardware) }, part = partOf(memory);
    return part.menu ? this.navigator.draw(ctx, memory, part.menu, fade, now) : part.map && this.atlas.draw(ctx, memory, false, fade, now);
  }

  /** The species before and after and how far it is, kept by the game's own evolution task. */
  private evolving(): number[] {
    const { iwram } = this.hw as Hardware;
    for (let n = 0, at = iwram + TASKS; n < 16; n++, at += TASK_SIZE) {
      const step = this.u32[at >> 2] ?? 0;
      if (this.u8[at + 4] === 1 && EVOLVING_STEPS.some(([from, to]) => step >= from && step < to)) return [this.u16[(at + 10) >> 1] ?? 0, this.u16[(at + 12) >> 1] ?? 0, this.u16[(at + 8) >> 1] ?? 0];
    }
    return [];
  }

  /** The map stays loaded during a battle, so it can be drawn again behind the fighters. */
  private drawBattle(ctx: CanvasRenderingContext2D): boolean {
    const { u8, u16, u32 } = this, hw = this.hw as Hardware, type = u8[hw.wram + MAP_TYPE] ?? 0, outdoors = OUTDOORS.has(type);
    const terrain = outdoors ? 'field' : type === UNDERGROUND ? 'cave' : type === UNDERWATER ? 'deep' : 'room', map = this.savedMap();
    const now = this.fought = performance.now();
    if (!map || (!this.modelled() && this.expected(now))) { flood(ctx, '#000'); return true; }
    const light = this.sky.update(now, outdoors, u8[this.saved() + WEATHER] ?? 0), { pan, zoom, shakeX, shakeY } = this.battle.camera(now), memory = { u8, u16, ...hw };
    if (this.modelled() && this.attempt((d) => { this.feel(d, false); return d.fight({ u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, map, terrain, light, { pan, zoom, shake: shakeX }, this.battle.fade(memory), now); })) {
      this.solid = true;
      this.wipe(ctx);
      ctx.save();
      ctx.translate(shakeX, shakeY);
      this.battle.draw(ctx, memory, this.colours(), (bg, x, y) => this.pixel(bg, x, y), light.tint, now);
      ctx.restore();
      return true;
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.world.stage(ctx, { u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, map, terrain, light, pan, zoom, now);
    this.drawLight(ctx, { ...light, lamp: light.lamp * 0.6, dark: light.dark * 0.8 });
    if (outdoors) {
      this.world.shine(ctx, light, now);
      this.ambience.draw(ctx, now, this.travelled.x, this.travelled.y, light.lamp, light.calm);
    }
    this.sky.draw(ctx, now, pan * ZOOM, 0);
    const fade = this.battle.fade(memory);
    if (fade < 0.97 || fade > 1.03) {
      ctx.fillStyle = fade < 1 ? `rgba(0, 0, 0, ${1 - fade})` : `rgba(255, 255, 255, ${Math.min(1, (fade - 1) * 2)})`;
      ctx.fillRect(-20 - room.left, -20, this.out.width + 40, this.out.height + 40);
    }
    this.battle.draw(ctx, memory, this.colours(), (bg, x, y) => this.pixel(bg, x, y), light.tint, now);
    ctx.restore();
    return true;
  }

  /** Draws the solid world. If it cannot, the normal view draws this same picture instead. */
  private attempt(draw: (d: Diorama) => boolean): boolean {
    const d = this.diorama;
    if (!d) return false;
    try { if (draw(d)) this.stumbles = 0; } catch (e) {
      console.error(e);
      if (++this.stumbles > MOST_STUMBLES) d.failed = true; else d.renew();
    }
    return !d.failed;
  }

  private stumbles = 0;
  private lostAt = 0;

  /** True while the solid world can still be counted on. The phone may keep the graphics chip for good, and then the flat view must take over. */
  private expected(now: number): boolean {
    if (!this.diorama || this.diorama.failed) return false;
    if (this.diorama.ready) { this.lostAt = 0; return true; }
    this.lostAt ||= now;
    return now - this.lostAt < PATIENCE;
  }

  /** True in the places the solid world covers. */
  private modelled(): boolean {
    if (this.diorama?.ready !== true) return false;
    this.lostAt = 0;
    return true;
  }

  /** How many squares a dark cave lets the hero see, or 0 in the light. */
  private unlit(): number { return SIGHT[this.u8[this.saved() + FLASH] ?? 0] ?? 0; }

  private setting(): Setting {
    const type = this.u8[(this.hw as Hardware).wram + MAP_TYPE] ?? 0;
    return OUTDOORS.has(type) ? 'field' : type === UNDERGROUND ? 'cave' : type === UNDERWATER ? 'deep' : 'room';
  }

  private savedMap(): MapView | null {
    const { iwram, wram } = this.hw as Hardware, { u16, u32 } = this, save = (u32[(iwram + SAVE_POINTER) >> 2] ?? 0) - 0x02000000;
    const data = (u32[(iwram + MAP_LAYOUT + 8) >> 2] ?? 0) - 0x02000000, width = u32[(iwram + MAP_LAYOUT) >> 2] ?? 0, height = u32[(iwram + MAP_LAYOUT + 4) >> 2] ?? 0;
    if (save < 0 || save > 0x3fffc || save & 3 || data < 0 || data & 1 || width > 512 || height > 512 || data + width * height * 2 > 0x40000) return null;
    return { data, width, height, heroX: u16[(wram + save) >> 1] ?? 0, heroY: u16[(wram + save + 2) >> 1] ?? 0, left: HERO_X, top: HERO_Y };
  }

  private colours(): Uint32Array {
    const out = new Uint32Array(512), at = (this.hw as Hardware).palette >> 1;
    for (let i = 0; i < 512; i++) {
      const c = this.u16[at + i] ?? 0, r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31;
      out[i] = 0xff000000 | (((b << 3) | (b >> 2)) << 16) | (((g << 3) | (g >> 2)) << 8) | ((r << 3) | (r >> 2));
    }
    return out;
  }

  private castShadows(): void {
    const g = this.shade.getContext('2d');
    if (!g) return;
    g.globalCompositeOperation = 'copy';
    g.drawImage(this.standing, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#0b1230';
    g.fillRect(0, 0, W, GROUND_H);
  }

  private track(sx: number, sy: number): void {
    const t = this.travelled, near = (d: number) => ((((d + 128) % 256) + 256) % 256) - 128;
    const dx = near(sx - t.sx), dy = near(sy - t.sy);
    if (Math.abs(dx) < 32 && Math.abs(dy) < 32) { t.x += dx; t.y += dy; }
    t.sx = sx;
    t.sy = sy;
  }

  private drawLight(g: CanvasRenderingContext2D, light: Light): void {
    const x = this.out.width / 2, y = this.out.height / 2, { width: w, height: h } = this.out;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = `rgb(${light.tint.map(Math.round).join(',')})`;
    g.fillRect(0, 0, w, h);
    const edge = g.createRadialGradient(x, y, 140, x, y, w * 0.66);
    edge.addColorStop(0, 'rgba(16, 20, 56, 0)');
    edge.addColorStop(1, `rgba(16, 20, 56, ${light.dark})`);
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    if (light.lamp > 0.02) {
      g.globalCompositeOperation = 'soft-light';
      const lamp = g.createRadialGradient(x, y, 10, x, y, 270);
      lamp.addColorStop(0, `rgba(255, 214, 140, ${0.85 * light.lamp})`);
      lamp.addColorStop(1, 'rgba(255, 190, 110, 0)');
      g.fillStyle = lamp;
      g.fillRect(0, 0, w, h);
    }
    g.restore();
  }

  private pixel(bg: number, x: number, y: number): number {
    const { io, vram } = this.hw as Hardware, mode = (this.u16[io >> 1] ?? 0) & 7;
    // Turned and stretched layers are laid out differently, and read this way they would be noise.
    if (mode && (mode === 1 ? bg === 2 : bg > 1)) return 0;
    const control = this.u16[(io >> 1) + 4 + bg] ?? 0;
    const sx = x + (this.u16[(io >> 1) + 8 + bg * 2] ?? 0), sy = y + (this.u16[(io >> 1) + 9 + bg * 2] ?? 0);
    const wide = control & 0x4000 ? 1 : 0, block = ((control >> 8) & 31) + (wide && sx & 256 ? 1 : 0) + (control & 0x8000 && sy & 256 ? 1 + wide : 0);
    const entry = this.u16[(vram + block * 0x800 + ((sy >> 3) & 31) * 64 + ((sx >> 3) & 31) * 2) >> 1] ?? 0;
    const tx = entry & 0x400 ? 7 - (sx & 7) : sx & 7, ty = entry & 0x800 ? 7 - (sy & 7) : sy & 7;
    if (control & 0x80) return this.u8[vram + ((control >> 2) & 3) * 0x4000 + (entry & 0x3ff) * 64 + ty * 8 + tx] ?? 0;
    const pair = this.u8[vram + ((control >> 2) & 3) * 0x4000 + (entry & 0x3ff) * 32 + ty * 4 + (tx >> 1)] ?? 0;
    const c = tx & 1 ? pair >> 4 : pair & 15;
    return c ? ((entry >> 12) << 4) | c : 0;
  }

  /** The map's background layers, nearest first. */
  private layers(): { bg: number; priority: number }[] {
    const at = (this.hw as Hardware).io >> 1, dispcnt = this.u16[at] ?? 0;
    return [1, 2, 3].filter((b) => dispcnt & (0x100 << b))
      .map((bg) => ({ bg, priority: (this.u16[at + 4 + bg] ?? 0) & 3 }))
      .sort((a, b) => a.priority - b.priority || a.bg - b.bg);
  }

  private drawGround(colours: Uint32Array): void {
    const image = new ImageData(W, GROUND_H), px = new Uint32Array(image.data.buffer), layers = this.layers();
    this.cover.fill(4);
    for (let y = 0; y < GROUND_H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      px[i] = colours[0] ?? 0;
      for (const { bg, priority } of layers) {
        const c = this.pixel(bg, x, y - ABOVE);
        if (c) { px[i] = colours[c] ?? 0; this.cover[i] = priority; break; }
      }
    }
    this.ground.getContext('2d')?.putImageData(image, 0, 0);
  }

  private actors(colours: Uint32Array, masked: boolean): Actor[] {
    const { oam, vram } = this.hw as Hardware, found: Actor[] = [], me = this.heroNow(), hero = this.black.ready ? me : null, black = this.look.art === 'black', surfer = hero?.gait === 'swim' ? this.rides() : null, lone = hero?.gait === 'swim' && !surfer, live = { u8: this.u8, u16: this.u16, u32: this.u32, ...this.hw as Hardware }, strips = new Map<Actor, Strip>(), blue = this.blueShapes();
    for (let n = 127; n >= 0; n--) {
      const at = (oam >> 1) + n * 4, a = this.u16[at] ?? 0, b = this.u16[at + 1] ?? 0, c = this.u16[at + 2] ?? 0;
      if ((a & 0x300) === 0x200 || a & 0x2000 || (a & 0xc00) === 0x800) continue;
      // Mist is a wall of big see-through squares. The solid world has air of its own, and these would stand up in it.
      if ((a & 0xcc00) === 0x400 && b >> 14 === 3) continue;
      const shape = SIZES[a >> 14]?.[b >> 14];
      if (!shape) continue;
      const [w, h] = shape, affine = a & 0x100;
      const x0 = (b & 0x1ff) >= W ? (b & 0x1ff) - 512 : b & 0x1ff, y0 = (a & 255) >= H ? (a & 255) - 256 : a & 255;
      if (x0 <= -w || y0 <= -h) continue;
      const upsideDown = affine ? ((this.u16[(oam >> 1) + ((b >> 9) & 31) * 16 + 15] ?? 0) & 0x8000) !== 0 : (b & 0x2000) !== 0;
      if (upsideDown && ((c >> 10) & 3) === 3 && h === 32 && w <= 32) {
        const frame = hero && black && hero.gait !== 'swim' && (c & 0x3ff) === hero.tile ? this.black.walker(this.look.slot, hero.gait, hero.way, hero.step) : null;
        found.push({ image: this.mirrored(colours, c, w, x0 + w / 2, y0, frame), x: x0 + w / 2 - 16, y: y0, w: 32, h: 32, shadow: false, flat: true });
        continue;
      }
      if (hero && (c & 0x3ff) === hero.tile && h === 32 && c >> 12 === hero.bank) {
        const frame = black ? this.black.walker(this.look.slot, hero.gait, hero.way, hero.step) : null;
        if (hero.gait === 'swim' && w === 32) {
          const image = surfer ? this.afloat(surfer, hero.way, frame ?? this.fromScreen(c, (b & 0x1000) !== 0)) : this.paddle(live, this.look.art, this.look.slot, hero.way);
          if (image) { this.follow(image, hero.bank, colours); found.push({ image, x: x0 - 16, y: y0 + 30 - WATERLINE, w: 64, h: 64, shadow: false, size: (lone ? 1 : SWIM_SIZE) * (black ? HERO_SIZE : 1), person: true }); continue; }
        }
        if (frame) {
          const image = new ImageData(64, 64);
          for (let y = 0; y < 32; y++) image.data.set(frame.data.subarray(y * 128, y * 128 + 128), y * 256);
          this.soak(image);
          this.follow(image, hero.bank, colours);
          found.push({ image, x: x0 + w / 2 - 16, y: y0, w: 32, h: 32, shadow: true, size: HERO_SIZE, hero: true });
          continue;
        }
      }
      const raft = w === 32 && h === 32 && blue.has(c & 0x3ff);
      if (raft && hero && (surfer || lone)) { this.raft = { alone: lone, tile: c & 0x3ff, way: hero.way, at: performance.now() }; continue; }
      // Hopping ashore, the game leaves its blue shape in the water for a moment. The Pokemon waits there instead.
      if (hero && !surfer && !lone && (c & 0x3ff) === this.raft.tile && w === 32 && h === 32 && performance.now() - this.raft.at < LEAVING) {
        if (this.raft.alone) continue;
        const image = this.afloat(this.ride(), this.raft.way, null);
        if (image) { this.follow(image, hero.bank, colours); found.push({ image, x: x0 - 16, y: y0 + 22 - WATERLINE, w: 64, h: 64, shadow: false, size: SWIM_SIZE * (black ? HERO_SIZE : 1), person: true, behind: true }); continue; }
      }
      if (raft) continue;
      const image = new ImageData(64, 64), px = new Uint32Array(image.data.buffer), priority = (c >> 10) & 3;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const gx = x0 + x, gy = y0 + y + ABOVE;
        if (masked && gx >= 0 && gx < W && gy >= 0 && gy < GROUND_H && (this.cover[gy * W + gx] ?? 4) < priority) continue;
        const sx = !affine && b & 0x1000 ? w - 1 - x : x, sy = !affine && b & 0x2000 ? h - 1 - y : y;
        const tile = (c & 0x3ff) + (sy >> 3) * (w >> 3) + (sx >> 3);
        const pair = this.u8[vram + 0x10000 + (tile & 0x3ff) * 32 + (sy & 7) * 4 + ((sx & 7) >> 1)] ?? 0;
        const v = sx & 1 ? pair >> 4 : pair & 15;
        if (v) px[y * 64 + x] = colours[256 + ((c >> 12) << 4) + v] ?? 0;
      }
      if (h === 32 && (c & 0x3ff) === me?.tile && c >> 12 === me.bank) this.soak(image);
      const actor: Actor = { image, x: x0, y: y0, w, h, fixed: priority === 2 && Math.min(w, h) === 8, shadow: priority === 2 && h === 32 && w <= 32, hero: h === 32 && (c & 0x3ff) === me?.tile && c >> 12 === me.bank };
      strips.set(actor, { image, x: x0, y: y0, w, h, tile: c & 0x3ff, bank: c >> 12 });
      found.push(actor);
    }
    if (masked) return found;
    for (const group of gather([...strips.values()].reverse())) {
      if (group.length < 2) continue;
      const own = found.filter((a) => group.some((s) => s.image === a.image)), first = own[0];
      if (!first) continue;
      const thing = join(group), person = thing.h === 32 && thing.w <= 32;
      found.splice(found.indexOf(first), 1, { ...thing, shadow: true, fixed: Math.max(thing.w, thing.h) <= 24 && own.every((a) => a.fixed), hero: own.some((a) => a.hero) || (person && group[0]?.tile === me?.tile) });
      for (const a of own.slice(1)) found.splice(found.indexOf(a), 1);
    }
    return found;
  }

  /** People our wider view shows although the game's own screen does not. */
  private beyond(colours: Uint32Array, map: MapView): Actor[] {
    const { u8, u16, u32 } = this, { wram, vram } = this.hw as Hardware, avatar = wram + SPRITES + (u8[wram + AVATAR + 4] ?? 0) * SPRITE_SIZE, bank = (u16[(avatar + 4) >> 1] ?? 0) >> 12;
    return this.people.beyond({ u8, u16, u32, ...this.hw as Hardware }, map, (a, b) => SIZES[a >> 14]?.[b >> 14]).map(({ x, y, w, h, sprite, image: drawn }) => {
      const image = new ImageData(64, 64);
      if (drawn) {
        for (let k = 0; k < h; k++) image.data.set(drawn.data.subarray(k * w * 4, (k + 1) * w * 4), k * 256);
        this.follow(image, bank, colours);
      } else if (sprite) {
        const px = new Uint32Array(image.data.buffer), { b, c } = sprite;
        for (let row = 0; row < h; row++) for (let k = 0; k < w; k++) {
          const sx = b & 0x1000 ? w - 1 - k : k, tile = (c & 0x3ff) + (row >> 3) * (w >> 3) + (sx >> 3), pair = u8[vram + 0x10000 + (tile & 0x3ff) * 32 + (row & 7) * 4 + ((sx & 7) >> 1)] ?? 0, v = sx & 1 ? pair >> 4 : pair & 15;
          if (v) px[row * 64 + k] = colours[256 + ((c >> 12) << 4) + v] ?? 0;
        }
      }
      return { image, x, y, w, h, shadow: h === 32 && w <= 32 };
    });
  }

  /** The boy or girl of the story being played, and the art it was last played in. Null while no story is running. */
  story(): { slot: Slot; art: Art | null } | null {
    const at = this.owner();
    if (!at || this.opening || this.start.open || this.choosing()) return null;
    const named = this.u8[at] !== 0xff && this.u8.subarray(at, at + 7).some(Boolean), gender = this.u8[at + GENDER] ?? 0xff, mark = this.u8[at + ART_MARK];
    if (!named || gender > 1) return null;
    return { slot: gender ? 'girl' : 'boy', art: mark === ART_MARKS.black ? 'black' : mark === ART_MARKS.game ? 'game' : null };
  }

  /** Notes the art in the story itself, so every save remembers its own. */
  markArt(art: Art): void { const at = this.owner(); if (at) this.u8[at + ART_MARK] = ART_MARKS[art]; }

  private owner(): number {
    if (!this.hw) return 0;
    const { iwram, wram } = this.hw, at = (this.u32[(iwram + SETTINGS_POINTER) >> 2] ?? 0) - 0x02000000 + wram;
    return at >= wram && at <= wram + 0x3f000 ? at : 0;
  }

  /** What the other player needs to know about this one, or null while there is nothing to show. */
  place(): Place | null {
    if (!this.hw || this.callback !== ON_MAP) return null;
    const { iwram, wram } = this.hw, base = (p: number) => (this.u32[(iwram + p) >> 2] ?? 0) - 0x02000000 + wram, save = base(SAVE_POINTER), owner = base(SETTINGS_POINTER), hero = this.hero();
    if (!hero || save < wram || save > wram + 0x3c000 || owner < wram || owner > wram + 0x3f000) return null;
    return { name: this.named(owner), art: this.look.art, slot: this.look.slot, map: [this.u8[save + 4] ?? 0, this.u8[save + 5] ?? 0], x: signed(this.u16[save >> 1]), y: signed(this.u16[(save + 2) >> 1]), way: hero.way, gait: hero.gait, mon: hero.gait === 'swim' ? this.rides()?.dex ?? 0 : 0 };
  }

  private named(at: number): string {
    let name = '';
    for (let n = 0; n < 7; n++) {
      const c = this.u8[at + n] ?? 0xff;
      if (c === 0xff) break;
      name += c >= 0xbb && c <= 0xd4 ? String.fromCharCode(c - 0xbb + 65) : c >= 0xd5 && c <= 0xee ? String.fromCharCode(c - 0xd5 + 97) : c >= 0xa1 && c <= 0xaa ? String(c - 0xa1) : ' ';
    }
    return name.trim() || 'FRIEND';
  }

  /** The other player, standing in the same world. */
  private visitor(colours: Uint32Array, map: MapView): Actor[] {
    const { friend, u8, u16, u32 } = this, hw = this.hw as Hardware;
    if (!friend) return [];
    const { place } = friend, live = { u8, u16, u32, ...hw }, offset = this.people.where(live, map, place.map[0], place.map[1]);
    if (!offset) return [];
    const { x, y, step } = friend.at(performance.now()), swims = place.gait === 'swim', lone = swims && !place.mon, black = place.art === 'black' && this.black.ready, pose = swims ? 0 : step;
    const across = x + offset[0] - map.heroX, down = y + offset[1] - map.heroY;
    if (Math.abs(across) > 14 || down < -14 || down > 9) return [];
    const drawn = black ? this.black.walker(place.slot, place.gait, place.way, pose) : this.people.hero(live, place.slot, place.gait, place.way, pose);
    if (!drawn) return [];
    const rider = this.square(drawn), image = lone ? this.paddle(live, black ? 'black' : 'game', place.slot, place.way, step > 0) : swims ? this.afloat({ dex: place.mon, shiny: false, name: '', metres: 1 }, place.way, rider) : this.whole(rider);
    if (!image) return [];
    const bank = (u16[(hw.wram + SPRITES + (u8[hw.wram + AVATAR + 4] ?? 0) * SPRITE_SIZE + 4) >> 1] ?? 0) >> 12;
    this.follow(image, bank, colours);
    this.tag(image, place.name, lone ? 22 : swims ? 8 : 20);
    const foot = map.top + down * 16 + 16;
    return [{ image, x: map.left + across * 16 - 24, y: swims ? foot - 2 - WATERLINE : foot - 64, w: 64, h: 64, shadow: !swims, size: (swims && !lone ? SWIM_SIZE : 1) * (black ? HERO_SIZE : 1), person: true }];
  }

  /** A picture of a person, made 32 by 32 if the game's is narrower. */
  private square(from: ImageData): ImageData {
    if (from.width === 32) return from;
    const image = new ImageData(32, 32), edge = (32 - from.width) >> 1;
    for (let y = 0; y < from.height; y++) image.data.set(from.data.subarray(y * from.width * 4, (y + 1) * from.width * 4), (y * 32 + edge) * 4);
    return image;
  }

  private whole(person: ImageData): ImageData {
    const image = new ImageData(64, 64);
    for (let y = 0; y < 32; y++) image.data.set(person.data.subarray(y * 128, y * 128 + 128), ((y + 32) * 64 + 16) * 4);
    return image;
  }

  private tag(image: ImageData, name: string, top: number): void {
    let words = this.tags.get(name);
    if (!words) {
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 16 }), g = c.getContext('2d', { willReadFrequently: true }), { rom } = this.hw as Hardware;
      if (!g) return;
      this.font.write(g, this.u8, rom, name, Math.max(0, Math.round((64 - this.font.width(this.u8, rom, name)) / 2)), 0, 1, '#fff', '#303850');
      words = g.getImageData(0, 0, 64, 16);
      this.tags.clear();
      this.tags.set(name, words);
    }
    const px = new Uint32Array(image.data.buffer), ink = new Uint32Array(words.data.buffer);
    for (let i = 0; i < ink.length; i++) if (ink[i]) px[top * 64 + i] = ink[i] ?? 0;
  }

  private watchWater(next: Water): void {
    if (next === this.water) return;
    this.water = next;
    if ((this.u8[(this.hw as Hardware).wram + AVATAR] ?? 0) & SURFING) this.tell(next === 'calm' ? 'The sea is calm again.' : this.alone ? 'The water is getting rough. Swim for the shore!' : next === 'choppy' ? 'The sea is getting choppy.' : 'The sea is turning rough. Hold on!');
  }

  /** The game drops the hero's details a moment before a battle starts, so keep the last ones while the same picture is showing. */
  private heroNow(): Hero | null {
    const { oam } = this.hw as Hardware, live = this.hero(), now = performance.now();
    const showing = (h: Hero) => Array.from({ length: 128 }, (_, n) => (oam >> 1) + n * 4).some((at) => ((this.u16[at] ?? 0) & 0x300) !== 0x200 && ((this.u16[at + 2] ?? 0) & 0x3ff) === h.tile && (this.u16[at + 2] ?? 0) >> 12 === h.bank);
    if (live && showing(live)) { this.last = { hero: live, at: now }; return live; }
    return this.last && now - this.last.at < KEEP_HERO && showing(this.last.hero) ? this.last.hero : live;
  }

  /** Fades our artwork exactly as the game is fading the hero's own colours. */
  private follow(image: ImageData, bank: number, colours: Uint32Array): void {
    const { wram } = this.hw as Hardware, at = ((wram + UNFADED) >> 1) + 256 + bank * 16;
    for (let k = 0; k < 3; k++) {
      const full = Array.from({ length: 15 }, (_, i) => (((this.u16[at + 1 + i] ?? 0) >> (k * 5)) & 31) * 8.226), now = full.map((_, i) => ((colours[257 + bank * 16 + i] ?? 0) >> (k * 8)) & 255);
      const low = full.indexOf(Math.min(...full)), high = full.indexOf(Math.max(...full)), range = (full[high] ?? 0) - (full[low] ?? 0);
      const scale = range > 24 ? Math.max(0, Math.min(1, ((now[high] ?? 0) - (now[low] ?? 0)) / range)) : 1, add = (now[low] ?? 0) - (full[low] ?? 0) * scale;
      if (scale > 0.98 && Math.abs(add) < 3) continue;
      for (let i = k; i < image.data.length; i += 4) image.data[i] = (image.data[i] ?? 0) * scale + add;
    }
  }

  /** Emerald's own hero, scaled so both heroes sit at the same size. */
  private fromScreen(word: number, flip: boolean): ImageData {
    const { vram, wram } = this.hw as Hardware, colour = (i: number) => { const c = this.u16[((wram + UNFADED) >> 1) + i] ?? 0; return (0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3)) >>> 0; }, image = new ImageData(32, 32), px = new Uint32Array(image.data.buffer);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const sx = flip ? 31 - x : x, pair = this.u8[vram + 0x10000 + (((word & 0x3ff) + (y >> 3) * 4 + (sx >> 3)) & 0x3ff) * 32 + (y & 7) * 4 + ((sx & 7) >> 1)] ?? 0, v = sx & 1 ? pair >> 4 : pair & 15;
      if (v) px[y * 32 + x] = colour(256 + ((word >> 12) << 4) + v);
    }
    return image;
  }

  private ride(): Surfer { return this.surfer() ?? STAND_IN; }

  private going(now: number): boolean {
    const t = this.travelled;
    if (t.x !== this.moved.x || t.y !== this.moved.y) this.moved = { x: t.x, y: t.y, at: now };
    return now - this.moved.at < 160;
  }

  /** The hero swimming by themselves: their own walking pictures, chest deep, with each step a stroke. */
  private paddle(live: Live, art: Art, slot: Slot, way: Way, moving?: boolean): ImageData | null {
    const now = performance.now(), going = moving ?? this.going(now), stroke = going ? 1 + (Math.floor(now / 170) & 1) : 0;
    const drawn = (art === 'black' ? this.black.walker(slot, 'walk', way, stroke) : null) ?? this.people.hero(live, slot, 'walk', way, stroke);
    if (!drawn) return null;
    const from = new Uint32Array(drawn.data.buffer), all = [...from.keys()].filter((i) => (from[i] ?? 0) >>> 24), xs = all.map((i) => i % drawn.width), ys = all.map((i) => Math.floor(i / drawn.width));
    if (!all.length) return null;
    const left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left + 1, tall = Math.max(...ys) - top + 1, px = new Uint32Array(wide * tall);
    for (const i of all) px[(Math.floor(i / drawn.width) - top) * wide + (i % drawn.width) - left] = from[i] ?? 0;
    return this.float({ px, wide, tall }, way, null, going, Math.round(tall * 0.32));
  }

  /** Clothes stay dark and drip for a while after a swim. */
  private soak(image: ImageData): void {
    const now = performance.now(), wet = 1 - (now - this.wetAt) / WET_MS;
    if (wet <= 0) return;
    const { data, width } = image, px = new Uint32Array(data.buffer), dark = 1 - 0.34 * Math.min(1, wet * 1.6);
    let left = width, right = 0, bottom = 0;
    for (let i = 0; i < px.length; i++) {
      if (!((px[i] ?? 0) >>> 24)) continue;
      left = Math.min(left, i % width); right = Math.max(right, i % width); bottom = Math.floor(i / width);
      data[i * 4] = (data[i * 4] ?? 0) * dark;
      data[i * 4 + 1] = (data[i * 4 + 1] ?? 0) * (dark + 0.05);
      data[i * 4 + 2] = (data[i * 4 + 2] ?? 0) * (dark + 0.14);
    }
    for (let n = 0; n < Math.ceil(wet * 5); n++) {
      const life = now / 620 + n * 0.37, x = left + 1 + ((Math.floor(life) * 7 + n * 5) % Math.max(1, right - left - 1)), y = Math.round(bottom - 14 + (life % 1) * 14);
      if (y >= 0) px[y * width + x] = 0xe0fff0d8;
    }
  }

  /** The hero riding a Pokemon that swims low in the water. */
  private afloat(surfer: Surfer, way: Way, rider: ImageData | null): ImageData | null {
    const now = performance.now(), going = this.going(now), body = this.black.swimmer(surfer.dex, surfer.shiny, way, Math.floor(now / (going ? 190 : 480)) & 1);
    return body && this.float(body, way, rider, going, Math.max(3, Math.round(body.tall * 0.24)));
  }

  /** Someone low in the water, with foam around them. Rougher water throws them about more. */
  private float(body: Swimmer, way: Way, rider: ImageData | null, going: boolean, deep: number): ImageData {
    const now = performance.now(), S = 64;
    const image = new ImageData(S, S), px = new Uint32Array(image.data.buffer), person = rider ? new Uint32Array(rider.data.buffer) : null;
    const swell = this.water === 'rough' ? 2.4 : this.water === 'choppy' ? 1.6 : 0.8, pace = this.water === 'rough' ? 280 : going ? 330 : 520;
    const bob = Math.round(Math.sin(now / pace) * swell), late = Math.round(Math.sin(now / pace - 0.7) * swell);
    const { wide, tall } = body, left = 32 - (wide >> 1), top = WATERLINE - tall + deep + bob, half = wide / 2, small = wide < 26;
    const swim = () => {
      for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) {
        const c = body.px[y * wide + x] ?? 0, at = (top + y) * S + left + x;
        if (!c || top + y < 0 || top + y >= S || left + x < 0 || left + x >= S) continue;
        if (top + y < WATERLINE) px[at] = c;
        else if (!px[at]) px[at] = (0x70000000 | ((((c >> 16) & 255) + 190 * 2) / 3) << 16 | ((((c >> 8) & 255) + 90 * 2) / 3) << 8 | ((c & 255) + 60 * 2) / 3) >>> 0;
      }
    };
    const seat = Math.round(top + tall * (way === 'down' ? 0.34 : way === 'up' ? 0.62 : small ? 0.6 : 0.42)) - bob + late, back = (way === 'left' ? 1 : way === 'right' ? -1 : 0) * (small ? 4 : Math.round(3 + wide * 0.16));
    const sit = () => {
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const c = person?.[y * 32 + x] ?? 0, row = seat - 29 + y;
        if (c >>> 24 && row >= 0 && row < WATERLINE) px[row * S + 16 + back + x] = c;
      }
    };
    if (way === 'down') { sit(); swim(); } else { swim(); sit(); }
    const foam = (x: number, y: number, strength: number) => {
      const i = Math.round(y) * S + Math.round(x);
      if (x >= 0 && x < S - 0.5 && y >= 0 && y < S - 0.5 && (px[i] ?? 0) >>> 24 < 200) px[i] = ((Math.round(strength * 255) << 24) | 0xfff4e0) >>> 0;
    };
    const arc = (reach: number, strength: number, gap: number) => {
      const count = Math.round(reach * 3.2);
      for (let a = 0; a <= count; a++) if ((a + gap) % 7 < 5) foam(32 + Math.cos((a / count) * Math.PI) * reach, WATERLINE + Math.sin((a / count) * Math.PI) * reach * 0.2, strength);
    };
    const spread = (now / (going ? 700 : 1500)) % 1;
    arc(half, 0.9, Math.floor(now / 220));
    if (!going) { arc(half + 1 + spread * 6, 0.6 * (1 - spread), 0); return image; }
    const [dx, dy] = STEPS[way];
    for (let n = 0; n < 16; n++) for (const side of [-1, 1]) {
      if ((n + Math.floor(now / 70)) % 5 === 0) continue;
      const strength = 0.85 * (1 - n / 16);
      if (dx) foam(32 - dx * (half - 3 + n), WATERLINE + side * (1 + n * 0.28), strength);
      else foam(32 + side * (half - 1 + n * 0.45), WATERLINE - dy * n * 0.75, strength);
    }
    for (let n = 0; n < 5; n++) {
      const life = (now / 260 + n / 5) % 1, side = n % 2 ? 1 : -1;
      foam(32 + dx * (half + life * 3) + (dx ? 0 : side * (half * 0.5 + life * 4)), WATERLINE - Math.sin(life * Math.PI) * 4 + (dy > 0 ? 3 : 0), 0.95 * (1 - life * 0.5));
    }
    return image;
  }

  /** The pictures of every blue water shape on screen. */
  private blueShapes(): Set<number> {
    const { wram } = this.hw as Hardware, out = new Set<number>();
    for (let at = wram + SPRITES, n = 0; n < 64; n++, at += SPRITE_SIZE) if ((this.u8[at + IN_USE] ?? 0) & 1 && this.u32[(at + CALLBACK) >> 2] === BLUE_SHAPE) out.add((this.u16[(at + 4) >> 1] ?? 0) & 0x3ff);
    return out;
  }

  /** What the hero is doing right now, read from the animation frame the game has chosen. */
  private hero(): Hero | null {
    const { wram, rom } = this.hw as Hardware, { u8, u16, u32 } = this, flags = u8[wram + AVATAR] ?? 0, sprite = wram + SPRITES + (u8[wram + AVATAR + 4] ?? 0) * SPRITE_SIZE;
    const way = WAYS[(u8[wram + OBJECTS + (u8[wram + AVATAR + 5] ?? 0) * OBJECT_SIZE + 0x18] ?? 0) & 15], host = (p: number) => (p >= 0x08000000 && p < 0x09000000 && !(p & 3) ? p - 0x08000000 + rom : 0);
    const table = host(u32[(sprite + 8) >> 2] ?? 0), list = table && host(u32[(table >> 2) + (u8[sprite + 0x2a] ?? 0)] ?? 0);
    if (!way || !list) return null;
    const n = u16[(list + (u8[sprite + 0x2b] ?? 0) * 4) >> 1] ?? 0, held = u16[(sprite + 4) >> 1] ?? 0, ran = n >= 9 && n < 18, k = ran ? n - 9 : n;
    const gait: Gait = flags & 8 ? 'swim' : flags & 6 ? 'bike' : ran ? 'run' : 'walk';
    return { tile: held & 0x3ff, bank: held >> 12, way, step: k >= 3 && k < 9 ? 1 + ((k - 3) & 1) : 0, gait };
  }

  /** Someone's reflection, feet first, kept to where the game leaves the water uncovered. */
  private mirrored(colours: Uint32Array, look: number, wide: number, middle: number, top: number, frame: ImageData | null): ImageData {
    const { oam, vram } = this.hw as Hardware, image = new ImageData(64, 64), px = new Uint32Array(image.data.buffer), from = frame && new Uint32Array(frame.data.buffer), size = PEOPLE * (frame ? HERO_SIZE : 1), now = performance.now();
    // The game's reflection has washed-out colours of its own. The person standing there has the right ones, and the right way round.
    let bank = look >> 12, turned = false;
    const layers = this.layers();
    for (let n = 0; n < 128; n++) {
      const at = (oam >> 1) + n * 4, a = this.u16[at] ?? 0, b = this.u16[at + 1] ?? 0, c = this.u16[at + 2] ?? 0;
      if ((a & 0x300) === 0 && (c & 0x3ff) === (look & 0x3ff) && ((c >> 10) & 3) !== 3) { bank = c >> 12; turned = (b & 0x1000) !== 0; break; }
    }
    for (let y = 0; y < 32; y++) {
      const v = 31 - Math.floor(y / size), sway = Math.round(Math.sin(now / 520 + y * 0.35) * 0.6);
      if (v < 0) break;
      for (let x = 0; x < 32; x++) {
        const gx = Math.floor(middle) - 16 + x, gy = top + y + ABOVE, u = Math.floor((x + sway - 15.5) / size + (frame ? 16 : wide / 2));
        if (u < 0 || u >= (frame ? 32 : wide) || gx < 0 || gx >= W || gy < 0 || gy >= GROUND_H || (layers.find(({ bg }) => this.pixel(bg, gx, gy - ABOVE))?.priority ?? 4) < 3) continue;
        let colour = 0;
        if (from) colour = from[v * 32 + u] ?? 0;
        else {
          const sx = turned ? wide - 1 - u : u, tile = (look & 0x3ff) + (v >> 3) * (wide >> 3) + (sx >> 3), pair = this.u8[vram + 0x10000 + (tile & 0x3ff) * 32 + (v & 7) * 4 + ((sx & 7) >> 1)] ?? 0, ink = sx & 1 ? pair >> 4 : pair & 15;
          if (ink) colour = colours[256 + (bank << 4) + ink] ?? 0;
        }
        if (colour >>> 24) px[y * 64 + x] = ((colour & 0xffffff) | (REFLECTED << 24)) >>> 0;
      }
    }
    return image;
  }

  private drawActors(g: CanvasRenderingContext2D, colours: Uint32Array, left: number, top: number): void {
    for (const { image, x, y, w, h, shadow, size = 1 } of this.actors(colours, true)) {
      if (shadow) {
        g.fillStyle = 'rgba(11, 18, 48, 0.28)';
        g.beginPath();
        g.ellipse(left + (x + w / 2 + 1) * ZOOM, top + (y + h - 1) * ZOOM, 7 * ZOOM, 2.5 * ZOOM, 0, 0, Math.PI * 2);
        g.fill();
      }
      this.piece.getContext('2d')?.putImageData(image, 0, 0);
      g.drawImage(this.piece, 0, 0, w, h, left + (x + (w * (1 - size)) / 2) * ZOOM, top + (y + h * (1 - size)) * ZOOM, w * size * ZOOM, h * size * ZOOM);
    }
  }

  /** The last known position, in the squares of the area the hero is in now. A border is crossed mid-step, when the picture alone cannot say which square the hero left. */
  private carried(key: string): typeof this.anchor {
    const old = this.anchor, { u8, u16, u32 } = this, hw = this.hw as Hardware;
    if (!old || old.map === key) return old;
    const by = this.ahead.shift({ u8, u16, u32, wram: hw.wram, rom: hw.rom, vram: hw.vram }, Number(old.map.split(':')[0]));
    return by && { x: old.x - by.x, y: old.y - by.z, dx: old.dx - by.x, dy: old.dy - by.z, map: key, from: '' };
  }

  /** Reads the live map and works out where the hero's square sits in the picture, including mid-step. */
  private findMap(): MapView | null {
    const { io, iwram, wram } = this.hw as Hardware, { u16, u32, u8 } = this;
    const type = u8[wram + MAP_TYPE] ?? 0;
    if (!OUTDOORS.has(type) && !((type === ROOM || type === UNDERGROUND || this.modelled()) && this.solid3d)) { this.anchor = null; return null; }
    const save = (u32[(iwram + SAVE_POINTER) >> 2] ?? 0) - 0x02000000, map = (u32[(iwram + MAP_LAYOUT + 8) >> 2] ?? 0) - 0x02000000;
    const width = u32[(iwram + MAP_LAYOUT) >> 2] ?? 0, height = u32[(iwram + MAP_LAYOUT + 4) >> 2] ?? 0;
    if (save < 0 || save > 0x3fffc || save & 3 || map < 0 || map & 1 || width > 512 || height > 512 || map + width * height * 2 > 0x40000) return null;
    // For one picture at a border the game counts the hero as a square before the first.
    const heroX = signed(u16[(wram + save) >> 1]), heroY = signed(u16[(wram + save + 2) >> 1]);
    const scrollX = u16[(io >> 1) + 10] ?? 0, scrollY = u16[(io >> 1) + 11] ?? 0, key = `${u32[(wram + MAP_HEADER) >> 2]}:${width}x${height}`;
    // The game shakes its scroll values to ripple the screen as a battle starts, so hold the map where it was.
    if (this.callback === BATTLE_STARTING && this.still?.key === key && this.still.view.heroX === heroX && this.still.view.heroY === heroY) return this.still.view;
    const column = (scrollX + HERO_X) / 16, line = (scrollY + HERO_Y) / 16;
    // A step always starts by moving the hero's square, so a small offset tells us which way the picture is heading.
    const target = (v: number) => (v % 1 < 0.5 ? Math.ceil(v) : Math.floor(v));
    const resting = Number.isInteger(column) && Number.isInteger(line), old = this.carried(key);
    const kept = old && old.map === key && Math.abs(heroX - old.x) <= 2 && Math.abs(heroY - old.y) <= 2;
    // The hero's square changes a moment before the picture starts to scroll. Measuring in that gap would shift the whole map by a square.
    const agrees = old && (heroX - column - old.dx) % 16 === 0 && (heroY - line - old.dy) % 16 === 0;
    this.unsettled = resting && kept && !agrees ? this.unsettled + 1 : 0;
    // Coming through a door, the game places the picture a moment after the hero. With no step taken, the picture is right and the old measure is not.
    const here = `${heroX},${heroY}`, misread = resting && !agrees && old?.from === here;
    const a = kept && !misread && (!resting || this.unsettled < SETTLE_FRAMES) ? { ...old, x: heroX, y: heroY, from: resting && agrees ? here : old.from } : { x: heroX, y: heroY, dx: heroX - target(column), dy: heroY - target(line), map: key, from: here };
    this.anchor = a;
    // Mid-step the game has already moved the hero's square, so measure how far the picture still lags behind it.
    const lag = (hero: number, shown: number) => ((((hero - shown) % 16) + 24) % 16) - 8;
    const left = HERO_X + lag(heroX, column + a.dx) * 16, top = HERO_Y + lag(heroY, line + a.dy) * 16;
    const view = { data: map, width, height, heroX, heroY, left, top };
    this.still = { view, key };
    return view;
  }

  /** Finds the map squares the hero cannot walk through: trees, buildings, signs and fences. */
  private findSolid({ data: map, width, height, heroX, heroY, left, top }: MapView): Square[] {
    const { wram } = this.hw as Hardware, { u16 } = this;
    const blocked = (mx: number, my: number) => {
      const x = mx + MAP_BORDER, y = my + MAP_BORDER;
      return x >= 0 && y >= 0 && x < width && y < height && ((u16[(wram + map + (y * width + x) * 2) >> 1] ?? 0) & 0xc00) !== 0;
    };
    const solid: Square[] = [];
    const firstX = Math.floor(-left / 16), lastX = Math.ceil((W - left) / 16), firstY = Math.floor((-ABOVE - top) / 16), lastY = Math.ceil((GROUND_H - ABOVE - top) / 16);
    for (let c = firstX; c < lastX; c++) for (let r = firstY; r < lastY; r++) {
      if (blocked(heroX + c, heroY + r)) solid.push({ x: left + c * 16, top: top + r * 16 });
    }
    return solid;
  }

  /** Copies those squares without the grass behind them, so their shadows follow their shape. */
  private drawStanding(colours: Uint32Array, dispcnt: number, solid: Square[]): void {
    const image = new ImageData(W, GROUND_H), px = new Uint32Array(image.data.buffer);
    const upper = [1, 2, 3].filter((b) => dispcnt & (0x100 << b));
    for (const { x: left, top: ty } of solid) {
      const layers = new Uint8Array(256), shown = new Uint8Array(256);
      let raised = 0;
      for (let i = 0; i < 256; i++) {
        const x = left + (i & 15), y = ty + (i >> 4);
        const hits = upper.map((bg) => this.pixel(bg, x, y)).filter((c) => c);
        shown[i] = hits[0] ?? 0;
        layers[i] = hits.length;
        if (hits.length > 1) raised++;
      }
      const cutOut = raised > 64;
      for (let i = 0; i < 256; i++) {
        const x = left + (i & 15), y = ty + (i >> 4) + ABOVE;
        if (x < 0 || x >= W || y < 0 || y >= GROUND_H) continue;
        if (shown[i] && (!cutOut || (layers[i] ?? 0) > 1)) px[y * W + x] = colours[shown[i] ?? 0] ?? 0;
      }
    }
    this.standing.getContext('2d')?.putImageData(image, 0, 0);
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, colours: Uint32Array, dispcnt: number): void {
    this.windows.open = false;
    if (!(dispcnt & 0x100)) return;
    this.windows.drawOnMap(ctx, (bg, x, y) => this.pixel(bg, x, y), colours, this.resting);
  }
}
