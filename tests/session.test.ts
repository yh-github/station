import { describe, expect, it } from 'vitest';
import { apply, compile, legalMoves } from '../src/core/rules.ts';
import { seeded } from '../src/core/random.ts';
import { Solver } from '../src/core/solver.ts';
import { EMPTY, type State } from '../src/core/types.ts';
import { parseProgress } from '../src/game/progress.ts';
import { DRIVE, Session } from '../src/game/session.ts';
import { parseSpeed, SPEED } from '../src/game/settings.ts';
import { LEVELS } from '../src/levels/index.ts';
import { randomLevels } from './helpers.ts';

const rest = (s: Session) => { while (s.busy) s.tick(); };
/** Taps at the moment that makes `first` the tile at the gate when the doors open. */
const send = (s: Session, bus: number, first: number) => {
  const n = s.ring.length;
  while ((s.clock + DRIVE) % n !== first) s.tick();
  expect(s.tap(bus)).toBe(true);
  rest(s);
};
const screen = (s: Session) => ({
  ring: [...s.ring], fromLeft: s.fromLeft, fromRight: s.fromRight, gone: s.gone, turn: s.turn,
  parked: s.stops.filter((b) => b !== null).sort().map((bus) => ({ bus, left: s.seats[bus] })), aboard: s.aboard.size,
});
const expected = (state: State, groups: number) => ({
  ...state, parked: [...state.parked].sort((a, b) => a.bus - b.bus),
  aboard: groups - state.ring.filter((g) => g !== EMPTY).length,
});
const replay = (s: Session) => s.moves.reduce((state, m) => apply(s.puzzle, state, m.bus, m.first).state, s.puzzle.start);

describe('live play', () => {
  it('always comes to rest where the rules say, however wildly one taps and undoes', () => {
    const rnd = seeded(5);
    let undone = 0;
    let wins = 0;
    for (const l of randomLevels(300, 11, 7)) {
      const s = new Session(l);
      const winnable = new Solver(s.puzzle).analyse().winnable;
      for (let i = 0; i < 120; i++) {
        s.tap(rnd(l.buses.length)); // often refused
        for (let t = rnd(5); t > 0; t--) s.tick();
        if (rnd(12) === 0) { s.undo(); undone++; }
      }
      rest(s);
      const state = replay(s);
      const waiting = l.left.length - state.fromLeft + l.right.length - state.fromRight;
      expect(screen(s)).toEqual(expected(state, s.puzzle.colorOf.filter((c) => c !== EMPTY).length - waiting));
      if (s.status === 'won') { wins++; expect(winnable).toBe(true); }
    }
    expect(undone).toBeGreaterThan(1000);
    expect(wins).toBeGreaterThan(10);
  });

  it('undo takes back exactly one tap, at any stage', () => {
    for (const l of randomLevels(100, 21, 7)) {
      for (const wait of [0, 1, DRIVE, DRIVE + 1, 200]) {
        const s = new Session(l);
        const p = s.puzzle;
        const first = legalMoves(p, p.start)[0];
        if (first === undefined) continue;
        send(s, first, 0);
        const before = screen(s);
        const next = l.buses.findIndex((_, i) => !s.refusal(i));
        if (next < 0) continue;
        s.tap(next);
        for (let t = 0; t < wait; t++) s.tick();
        s.undo();
        expect(screen(s)).toEqual(before);
        expect(s.moves).toHaveLength(1);
      }
    }
  });

  it('is never stuck or won while people are still moving', () => {
    const s = new Session(LEVELS[0]!);
    for (const m of new Solver(s.puzzle).solution()!) {
      s.tap(m.bus);
      expect(s.status).toBe('playing');
      rest(s);
    }
  });
});

it('restores saved moves and survives bad saves', () => {
  const level = LEVELS[4]!;
  const solution = new Solver(compile(level)).solution()!;
  const s = new Session(level, solution.slice(0, 3));
  expect(s.moves).toEqual(solution.slice(0, 3));
  expect(s.busy).toBe(false);
  expect(new Session(level, [solution[0]!, { bus: 99, first: 0 }, solution[1]!]).moves).toEqual([solution[0]]);
  expect(new Session(level, ['x', null, 3, { bus: 0, first: 77 }] as never).moves).toEqual([]);
  for (const bad of [null, '', '{', '[]', '{"version":9}', '{"version":1,"moves":[1]}', '{"version":2,"moves":5}']) {
    expect(parseProgress(bad)).toEqual({ version: 2, current: null, moves: [], solved: [], unaided: [], aided: false });
  }
});

it('falls back to the default speed when none usable is saved', () => {
  expect(parseSpeed('65')).toBe(65);
  for (const bad of [null, '', 'fast', '0', '9999']) expect(parseSpeed(bad)).toBe(SPEED.default);
});

it.each(LEVELS.map((l) => [l.name, l] as const))('hints alone solve %s', (_, l) => {
  const s = new Session(l);
  while (s.status !== 'won') {
    let hint = s.hint()!;
    expect(hint).toEqual({ kind: 'solvable' });
    while (hint.kind !== 'move') {
      hint = s.hint()!;
      if (hint.kind === 'trap') { // the bus called a trap really does lose, and the way back works
        s.tap(hint.bus);
        expect(s.hint()).toBeNull();
        rest(s);
        expect(s.hint()).toEqual({ kind: 'lost', undo: 1 });
        s.undo();
        expect(s.hint()!.kind).toBe('solvable');
        s.hint();
      }
    }
    // Untimed moves must win at any moment, so send those at a random one.
    send(s, hint.bus, hint.group === null ? s.moves.length % s.ring.length : s.ring.indexOf(hint.group));
  }
});
