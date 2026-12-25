import { compile } from '../src/core/rules.ts';
import { seeded } from '../src/core/random.ts';
import { Solver, TooLarge, type Metrics } from '../src/core/solver.ts';
import type { Level } from '../src/core/types.ts';
import { mutate, randomLevel, type Recipe } from './build.ts';

/**
 * What kind of hard a level should be. Difficulty says how often people fail;
 * flavour says why, and rotating it keeps neighbouring levels from feeling alike.
 *   lure    - the natural move is wrong, repeatedly, starting with the first
 *   garden  - a garden path: the wrong idea keeps working for many moves
 *   needle  - very few orders work at all
 *   timing  - the right bus at the wrong moment loses
 */
export type Flavour = 'lure' | 'garden' | 'needle' | 'timing';

export interface Slot extends Recipe {
  readonly target: number;
  readonly flavour: Flavour;
  /** Set on teaching levels, which may be won on instinct. */
  readonly tip?: string;
}
export interface Found { readonly level: Level; readonly metrics: Metrics; readonly mechanic: number; readonly loss: number }

/** Longest queue that fits on the screen, in groups. */
export const MAX_QUEUE = 11;
/** When timing matters, the player gets at least this many tiles' worth of time each lap. */
export const MIN_WINDOW = 3;
/** Highest chance of winning on instinct alone for a level to count as a riddle. */
export const MAX_INSTINCT = 0.05;
/** A chapter's mechanic must make its level at least this much harder than without it. */
export const MIN_MECHANIC = 0.5;

/** Keeps the search fast and hints instant. Riddles need few positions, not many. */
export const MAX_STATES = 900;

function measure(level: Level): Metrics | null {
  try {
    return new Solver(compile(level), MAX_STATES).metrics();
  } catch (e) {
    if (e instanceof TooLarge) return null;
    throw e;
  }
}

/** How much harder links and bollards make the level. Shared buses need no check: their
 *  passengers have nowhere else to sit. Infinity when the level has neither. */
export function mechanicValue(level: Level, difficulty: number): number {
  let least = Infinity;
  for (const without of [{ links: undefined }, { gates: undefined }]) {
    const key = Object.keys(without)[0] as 'links' | 'gates';
    if (level[key]?.length) least = Math.min(least, difficulty - (measure({ ...level, ...without })?.difficulty ?? 0));
  }
  return least;
}

/** Lower loss is better. Null for levels that cannot be used at all, above all unsolvable ones. */
export function judge(level: Level, slot: Slot): Found | null {
  const puzzle = compile(level);
  const metrics = measure(level);
  if (!metrics?.winnable) return null;
  const mechanic = mechanicValue(level, metrics.difficulty);

  const blocking = puzzle.blockers.reduce((a, b) => a | b, 0);
  const idle = puzzle.blockers.filter((m, i) =>
    !m && !((blocking >> i) & 1) && !puzzle.gates[i]!.length && puzzle.convoy[i]!.length === 1).length;
  const free = puzzle.blockers.filter((m) => !m).length;
  const unusedGates = (level.gates ?? []).filter((_, g) => !puzzle.gates.some((list) => list.includes(g))).length;
  const taste = {
    lure: slot.tip ? 0 : 1.5 * Math.min(metrics.surprises, 4) + (metrics.openingLure ? 2 : 0),
    garden: 1.5 * Math.min(metrics.lureDepth, 5),
    timing: 2 * Math.min(metrics.timings, 3),
    needle: -0.5 * Math.max(-14, Math.log2(metrics.randomWin)),
  }[slot.flavour];
  const loss =
    6 * Math.abs(metrics.difficulty - slot.target) +
    (slot.tip ? 0 : 40 * Math.max(0, metrics.instinctWin - MAX_INSTINCT)) +
    6 * Math.max(0, MIN_MECHANIC - mechanic) +
    3 * Math.max(0, level.left.length - MAX_QUEUE, level.right.length - MAX_QUEUE) +
    12 * Math.max(0, MIN_WINDOW - metrics.window) +
    (slot.flavour === 'timing' && !metrics.timings ? 8 : 0) +
    (slot.lot ? 0 : 2 * idle + Math.max(0, free - level.buses.length / 2)) +
    4 * unusedGates -
    taste;
  return { level, metrics, mechanic, loss };
}

/** Whether a level meets its brief well enough to ship. */
export function meetsBrief({ level, metrics: m, mechanic }: Found, slot: Slot): boolean {
  return Math.abs(m.difficulty - slot.target) < 0.45 && m.window >= MIN_WINDOW && mechanic >= MIN_MECHANIC &&
    (slot.tip !== undefined || m.instinctWin <= MAX_INSTINCT) &&
    (slot.flavour !== 'timing' || m.timings > 0) &&
    Math.max(level.left.length, level.right.length) <= MAX_QUEUE;
}

/** Hill climbing with restarts. The effort is a count of tries, not a time, so a seed always gives the same level. */
export function search(slot: Slot, seed: number, tries: number): Found | null {
  const rnd = seeded(seed);
  let best: Found | null = null;
  while (tries > 0) {
    let here: Found | null = null;
    while (!here && tries-- > 0) {
      const level = randomLevel(rnd, slot);
      here = level && judge(level, slot);
    }
    for (let stale = 0; here && stale < 400 && tries-- > 0; stale++) {
      const level = mutate(rnd, here.level, slot.lot !== undefined);
      const next = level && judge(level, slot);
      if (next && next.loss <= here.loss) {
        if (next.loss < here.loss) stale = 0;
        here = next;
      }
    }
    if (here && (!best || here.loss < best.loss)) best = here;
  }
  return best;
}
