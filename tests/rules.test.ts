import { describe, expect, it } from 'vitest';
import { apply, compile, legalMoves, levelErrors, moments, refusal, status } from '../src/core/rules.ts';
import { seeded } from '../src/core/random.ts';
import { EMPTY, type Level } from '../src/core/types.ts';
import { level, randomLevels } from './helpers.ts';

const _ = EMPTY;
const crowd = (ring: number[], left: number[] = [], right: number[] = []) => ({ ring, left, right });
const play = (l: Level, ...moves: number[]) => {
  const p = compile(l);
  return { p, s: moves.reduce((s, m) => apply(p, s, m, 0).state, p.start) };
};
/** A bus against the left edge, free to leave to the right. */
const row = (y: number, color: number, len = 2) => ({ x: len - 1, y, dir: 'right' as const, len, color });

describe('the lot', () => {
  it('refuses a blocked bus, naming the blocker, until the blocker leaves', () => {
    const { p, s } = play(level(
      [{ x: 2, y: 3, dir: 'up', len: 2, color: 0 }, { x: 3, y: 1, dir: 'right', len: 2, color: 1 }], crowd([1, 1, 0, 0])));
    expect(refusal(p, s, 0)).toEqual({ reason: 'blocked', buses: [1], gates: [] });
    expect(refusal(p, apply(p, s, 1, 0).state, 0)).toBeNull();
  });

  it('is stuck when every stop is taken by buses nobody can board', () => {
    const { p, s } = play(level([row(0, 0), row(1, 1), row(2, 2, 3), row(3, 2)], crowd([2, 2, 2, 2], [2, 0, 1], [0, 1])), 0, 1);
    expect(status(p, s)).toBe('stuck');
    expect(refusal(p, s, 2)?.reason).toBe('noStop');
    expect(() => apply(p, s, 2, 0)).toThrow();
  });

  it('two buses facing each other can never leave', () => {
    const { p, s } = play(level(
      [{ x: 1, y: 0, dir: 'right', len: 2, color: 0 }, { x: 4, y: 0, dir: 'left', len: 2, color: 0 }], crowd([0, 0, 0, 0])));
    expect(status(p, s)).toBe('stuck');
  });

  it('linked buses leave together, need two stops and count as one move', () => {
    const l = { ...level([row(0, 0), row(1, 1), row(2, 2)], crowd([1, 1, 0, 0], [2], [2])), links: [[0, 1]] as const };
    const { p, s } = play(l);
    expect(legalMoves(p, s)).toEqual([0, 2]);
    const both = apply(p, s, 1, 0).state;
    expect(both).toMatchObject({ gone: 3, turn: 1, parked: [] });
    expect(refusal(p, apply(p, s, 2, 0).state, 0)?.reason).toBe('noStop');
  });

  it('a linked bus is held back by whatever blocks its partner', () => {
    const l = { ...level([row(0, 0), row(1, 1), { x: 4, y: 1, dir: 'down', len: 2, color: 2 }], crowd([2, 2, 1, 1], [0], [0])), links: [[0, 1]] as const };
    const { p, s } = play(l);
    expect(refusal(p, s, 0)).toEqual({ reason: 'blocked', buses: [2], gates: [] });
  });

  it('bollards flip after every move', () => {
    const l = { ...level([row(0, 0), row(1, 1), row(2, 1)], crowd([1, 1, 0, 0], [1], [1])), gates: [{ x: 4, y: 0, open: false }] };
    const { p, s } = play(l);
    expect(refusal(p, s, 0)).toEqual({ reason: 'blocked', buses: [], gates: [0] });
    const one = apply(p, s, 1, 0).state;
    expect(refusal(p, one, 0)).toBeNull();
    expect(refusal(p, apply(p, one, 2, 0).state, 0)?.reason).toBe('blocked');
  });
});

describe('the carousel', () => {
  it('boards matching groups as they pass, and refills each tile from its own side', () => {
    const { p, s } = play(level([row(0, 0), row(1, 1, 3), row(2, 2, 3)], crowd([0, 0, 1, 1], [1, 2, 2], [2])));
    const { state, events } = apply(p, s, 0, 0);
    expect(events.map((e) => [e.tick, e.type])).toEqual([
      [0, 'boarded'], [1, 'boarded'], [1, 'busDeparted'], [1, 'entered'], [4, 'entered']]);
    // Tile 0 is light and got the left queue's 1; tile 1 is dark and got the right queue's 2.
    expect(state.ring.map((g) => p.colorOf[g])).toEqual([1, 2, 1, 1]);
    expect([state.fromLeft, state.fromRight]).toEqual([1, 1]);
  });

  it('timing decides which groups board, and so which queue moves', () => {
    const l = level([row(0, 0), row(1, 0), row(2, 1), row(3, 2)], crowd([0, 1, 0, 0, 1, 0], [2], [2]));
    const { p, s } = play(l);
    expect(moments(p, s, 0)).toEqual([{ first: 0, width: 1 }, { first: 2, width: 2 }, { first: 3, width: 1 }, { first: 5, width: 2 }]);
    const light = apply(p, s, 0, 0).state; // takes tiles 0 and 2, both light
    const mixed = apply(p, s, 0, 1).state; // takes tiles 2 and 3
    expect([light.fromLeft, light.fromRight]).toEqual([1, 0]);
    expect([mixed.fromLeft, mixed.fromRight]).toEqual([1, 1]);
  });

  it('an empty tile stays empty once its own queue has run out', () => {
    const { p, s } = play(level([row(0, 0), row(1, 1), row(2, 2)], crowd([0, 1, 0, 1], [], [2, 2])), 0);
    expect(s.ring.map((g) => (g === _ ? _ : p.colorOf[g]))).toEqual([_, 1, _, 1]);
    expect(s.fromRight).toBe(0);
  });

  it('fills the earlier arrival first when two buses match', () => {
    const { p, s } = play(level([row(0, 0, 3), row(1, 0), row(2, 1), row(3, 1)], crowd([1, 1, 0, 0], [1, 0, 0], [1, 0])), 0, 1);
    expect(s.parked).toEqual([{ bus: 0, left: [1, 0] }, { bus: 1, left: [2, 0] }]);
    expect(status(p, s)).toBe('stuck');
  });

  it('a shared bus waits for both colours', () => {
    const { p, s } = play(level([{ ...row(0, 0, 3), color2: 1 }, row(1, 2)], crowd([0, 2, 1, 2], [], [0])), 0);
    expect(s.parked).toEqual([{ bus: 0, left: [1, 0] }]);
    expect(status(p, apply(p, s, 1, 0).state)).toBe('won');
  });
});

it('reports malformed levels', () => {
  expect(levelErrors(level([row(0, 0), row(0, 1)], crowd([0, 0, 1, _])))).toHaveLength(3);
  expect(levelErrors(level([{ x: 0, y: 0, dir: 'right', len: 2, color: 0 }], crowd([0, 0, _, _])))).toHaveLength(1);
  expect(levelErrors(level([row(0, 0)], crowd([0, 0, _])))).toHaveLength(1);
  expect(levelErrors(level([row(0, 0)], crowd([0, _, _, _], [0])))).toHaveLength(1);
});

it('on random play: conserves passengers, leaves the carousel calm, and is stuck exactly when no bus can leave', () => {
  const rnd = seeded(7);
  for (const l of randomLevels(500, 1, 8)) {
    const p = compile(l);
    let s = p.start;
    for (let turn = 0; turn <= l.buses.length; turn++) {
      const seated = s.parked.reduce((n, x) => n + l.buses[x.bus]!.len - x.left[0] - x.left[1], 0);
      const departed = l.buses.reduce(
        (n, b, i) => ((s.gone >> i) & 1 && !s.parked.some((x) => x.bus === i) ? n + b.len : n), 0);
      const riding = s.ring.filter((g) => g !== _);
      const all = l.buses.reduce((n, b) => n + b.len, 0);
      expect(new Set(riding).size).toBe(riding.length);
      expect(seated + departed + riding.length + l.left.length - s.fromLeft + l.right.length - s.fromRight).toBe(all);
      expect(s.parked.length).toBeLessThanOrEqual(l.stops);
      s.ring.forEach((g, i) => { if (g === _) expect(i % 2 ? s.fromRight : s.fromLeft).toBe((i % 2 ? l.right : l.left).length); });
      const moves = legalMoves(p, s);
      expect(moves).toEqual(l.buses.flatMap((_b, i) => (refusal(p, s, i) || p.convoy[i]![0] !== i ? [] : [i])));
      if (!moves.length) {
        expect(status(p, s)).toBe(seated + departed === all && !s.parked.length ? 'won' : 'stuck');
        break;
      }
      expect(status(p, s)).toBe('playing');
      s = apply(p, s, moves[rnd(moves.length)]!, rnd(s.ring.length)).state;
    }
  }
});
