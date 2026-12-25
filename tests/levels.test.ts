import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { busCells, compile } from '../src/core/rules.ts';
import { Solver } from '../src/core/solver.ts';
import type { Level } from '../src/core/types.ts';
import { CHAPTERS, LEVELS } from '../src/levels/index.ts';
import { PALETTE } from '../src/view/palette.ts';
import { MAX_INSTINCT, MAX_QUEUE, MAX_STATES, mechanicValue, MIN_MECHANIC, MIN_WINDOW } from '../tools/search.ts';

const metrics = LEVELS.map((l) => new Solver(compile(l)).metrics());

/** The same for a lot and its mirror images, whatever the colours. */
function shape(level: Level): string {
  const flips = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
  return flips.map(([fx, fy]) => level.buses.map((b) =>
    busCells(b).map(([x, y]) => `${fx ? level.cols - 1 - x : x}${fy ? level.rows - 1 - y : y}`).join('-')).sort().join('|')).sort()[0]!;
}

describe('shipped levels', () => {
  it.each(LEVELS.map((l, i) => [l.name, l, metrics[i]!] as const))('%s is solvable, fits, and is a riddle', (_, l, m) => {
    expect(m.winnable).toBe(true);
    expect(Math.max(l.left.length, l.right.length)).toBeLessThanOrEqual(MAX_QUEUE);
    expect(m.states).toBeLessThanOrEqual(MAX_STATES + 50);
    expect(m.window).toBeGreaterThanOrEqual(MIN_WINDOW);
    expect(l.cols <= 6 && l.rows <= 6 && l.stops <= 4).toBe(true);
    expect(l.buses.every((b) => b.color < PALETTE.length)).toBe(true);
    if (!l.teaching) {
      expect(m.instinctWin).toBeLessThanOrEqual(MAX_INSTINCT);
      expect(mechanicValue(l, m.difficulty)).toBeGreaterThanOrEqual(MIN_MECHANIC - 0.05);
    }
  });

  it.each(CHAPTERS)('$name gets harder from each level to the next', ({ from, to }) => {
    const scores = metrics.slice(from, to).map((m) => m.difficulty);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(new Set(scores).size).toBe(scores.length);
  });

  it('each chapter peaks above the last', () => {
    const peaks = CHAPTERS.map(({ to }) => metrics[to - 1]!.difficulty);
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
  });

  it('need good timing sometimes, but not always', () => {
    const timed = metrics.filter((m) => m.timings > 0).length;
    expect(timed).toBeGreaterThan(LEVELS.length / 4);
    expect(timed).toBeLessThan((LEVELS.length * 3) / 4);
  });

  it('are all different, with unique ids', () => {
    expect(LEVELS).toHaveLength(CHAPTERS.at(-1)!.to);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    expect(new Set(LEVELS.map(shape)).size).toBe(LEVELS.length);
  });
});

it('core imports nothing from outside core', () => {
  const dir = new URL('../src/core/', import.meta.url);
  for (const file of readdirSync(dir)) {
    for (const [, from] of readFileSync(new URL(file, dir), 'utf8').matchAll(/from '(.+)'/g)) expect(from).toMatch(/^\.\/[^/]+$/);
  }
});
