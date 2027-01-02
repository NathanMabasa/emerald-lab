/** Wally's first catch, which the game plays by itself. It never asks for a button, so what it shows is read from how far its text layer has scrolled. */
const WALLYS_LESSON = 0x200, ACTIONS_AT = 160, MOVES_AT = 320, TALL = 511;

export const isLesson = (kind: number): boolean => (kind & WALLYS_LESSON) !== 0;
export const lessonShows = (scroll: number): 'action' | 'moves' | 'tap' => ((scroll & TALL) === ACTIONS_AT ? 'action' : (scroll & TALL) === MOVES_AT ? 'moves' : 'tap');
