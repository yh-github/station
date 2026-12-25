import { describe, expect, it } from 'vitest';
import { apply, compile, legalMoves, status, type Puzzle } from '../src/core/rules.ts';
import { Solver } from '../src/core/solver.ts';
import type { State } from '../src/core/types.ts';
import { randomLevels } from './helpers.ts';

/** Independent search that tries every single moment for every bus, and remembers nothing. */
function brute(p: Puzzle, s: State): { wins: boolean; randomWin: number; longest: number } {
  const moves = legalMoves(p, s);
  if (!moves.length) { const wins = status(p, s) === 'won'; return { wins, randomWin: wins ? 1 : 0, longest: 0 }; }
  const r = moves.flatMap((m) => s.ring.map((_, first) => brute(p, apply(p, s, m, first).state)));
  return {
    wins: r.some((x) => x.wins),
    randomWin: r.reduce((n, x) => n + x.randomWin, 0) / r.length,
    longest: 1 + Math.max(...r.map((x) => x.longest)),
  };
}

describe('solver', () => {
  it('agrees with brute force over every moment, and its solutions win', () => {
    let winnable = 0;
    for (const l of randomLevels(200, 3, 4)) {
      const p = compile(l);
      const solver = new Solver(p);
      const truth = brute(p, p.start);
      const found = solver.analyse();
      expect(found.winnable).toBe(truth.wins);
      expect(found.randomWin).toBeCloseTo(truth.randomWin, 10);
      if (!truth.wins) expect(found.fuse).toBe(truth.longest);
      for (const chance of [found.playerWin, found.instinctWin]) {
        expect(chance).toBeGreaterThanOrEqual(0);
        expect(chance).toBeLessThanOrEqual(1 + 1e-9);
        if (!truth.wins) expect(chance).toBe(0);
      }
      const solution = solver.solution();
      expect(solution !== null).toBe(truth.wins);
      if (solution) {
        winnable++;
        expect(status(p, solution.reduce((s, m) => apply(p, s, m.bus, m.first).state, p.start))).toBe('won');
      }
    }
    expect(winnable).toBeGreaterThan(15);
    expect(winnable).toBeLessThan(200);
  });
});
