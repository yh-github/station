import { instincts } from './instincts.ts';
import { apply, legalMoves, moments, status, type Moment, type Puzzle } from './rules.ts';
import { EMPTY, type State } from './types.ts';

/** A simulated player notices a losing move if it gets stuck within this many further moves. */
const FORESIGHT = 2;
/** How much each instinct's vote pulls on the simulated player, against 1 for any legal move. */
const PULL = 3;

/**
 * Exhaustive solver. Every move removes a bus from the lot, so play can never
 * loop and each position needs analysing only once. Between moves the carousel
 * can be waited out, so a move is a bus plus a moment to send it. Results are exact.
 */
export interface Move { readonly bus: number; readonly first: number }

export interface Analysis {
  readonly winnable: boolean;
  /** Chance that uniformly random legal play wins from here. */
  readonly randomWin: number;
  /** Chance that a player who only follows instinct wins. */
  readonly instinctWin: number;
  /** Chance that the simulated player wins: tempted by instinct, but avoids losses they can foresee. */
  readonly playerWin: number;
  /** Fewest times any winning route must go against every favourite move. */
  readonly surprises: number;
  /** Fewest moves on any winning route whose timing matters. */
  readonly timings: number;
  /** On the most forgiving winning route, the tightest window for a timed move, in tiles. */
  readonly window: number;
  /** For a lost position, the most moves that can still be made before getting stuck. */
  readonly fuse: number;
}

export interface Metrics extends Analysis {
  /** The first move that instinct likes best always loses. */
  readonly openingLure: boolean;
  /** Average fuse of the losing moves instinct likes best: how long a wrong idea seems to work. */
  readonly lureDepth: number;
  readonly states: number;
  /** Doublings of attempts the simulated player needs. 0 = always wins, 5 = 1 in 32. */
  readonly difficulty: number;
}

const WON: Analysis = { winnable: true, randomWin: 1, instinctWin: 1, playerWin: 1, surprises: 0, timings: 0, window: Infinity, fuse: 0 };
const STUCK: Analysis = { winnable: false, randomWin: 0, instinctWin: 0, playerWin: 0, surprises: 0, timings: 0, window: 0, fuse: 0 };

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: readonly number[]) => (values.length ? sum(values) / values.length : 0);

interface Outcome extends Moment { readonly then: Analysis }

const wins = (outcomes: readonly Outcome[]) => outcomes.some((o) => o.then.winnable);
/** Average over a randomly chosen moment. */
const onAverage = (outcomes: readonly Outcome[], value: (a: Analysis) => number) =>
  sum(outcomes.map((o) => o.width * value(o.then))) / sum(outcomes.map((o) => o.width));

export class TooLarge extends Error {}

export class Solver {
  readonly puzzle: Puzzle;
  private readonly memo = new Map<string, Analysis>();
  private readonly lures: number[] = [];

  private readonly maxStates: number;

  /** Throws TooLarge while analysing if more than `maxStates` positions turn up. */
  constructor(puzzle: Puzzle, maxStates = Infinity) {
    this.puzzle = puzzle;
    this.maxStates = maxStates;
  }

  analyse(state: State = this.puzzle.start): Analysis {
    const key = this.keyOf(state);
    const known = this.memo.get(key);
    if (known) return known;
    if (this.memo.size > this.maxStates) throw new TooLarge();
    const result = this.compute(state);
    this.memo.set(key, result);
    return result;
  }

  /** Turning the carousel by two tiles changes nothing that matters, so such states share a key. */
  private keyOf(s: State): string {
    const tiles = s.ring.map((g) => (g === EMPTY ? '.' : String.fromCharCode(97 + this.puzzle.colorOf[g]!))).join('');
    let ring = tiles;
    for (let i = 2; i < tiles.length; i += 2) {
      const turned = tiles.slice(i) + tiles.slice(0, i);
      if (turned < ring) ring = turned;
    }
    return `${s.gone}|${ring}|${s.fromLeft}|${s.fromRight}|${s.parked.map((p) => p.bus + ':' + p.left).join(';')}`;
  }

  outcomes(state: State, bus: number): Outcome[] {
    return moments(this.puzzle, state, bus).map((m) => ({ ...m, then: this.analyse(apply(this.puzzle, state, bus, m.first).state) }));
  }

  private compute(state: State): Analysis {
    const moves = legalMoves(this.puzzle, state);
    if (!moves.length) return status(this.puzzle, state) === 'won' ? WON : STUCK;
    const next = moves.map((m) => this.outcomes(state, m));
    const good = next.filter(wins);
    if (!good.length) return { ...STUCK, fuse: 1 + Math.max(...next.flat().map((o) => o.then.fuse)) };

    const votes = instincts(this.puzzle, state, moves);
    const top = Math.max(...votes);
    const favourites = next.filter((_, i) => votes[i] === top);
    for (const f of favourites) if (!wins(f)) this.lures.push(Math.max(...f.map((o) => o.then.fuse)));
    const pull = next.map((n, i) => (n.every((o) => !o.then.winnable && o.then.fuse < FORESIGHT) ? 0 : 1 + PULL * votes[i]!));
    const routes = good.flatMap((n) => {
      const timed = n.some((o) => !o.then.winnable);
      return n.filter((o) => o.then.winnable).map((o) => ({ timed, ...o }));
    });
    return {
      winnable: true,
      randomWin: mean(next.map((n) => onAverage(n, (a) => a.randomWin))),
      instinctWin: mean(favourites.map((n) => onAverage(n, (a) => a.instinctWin))),
      playerWin: sum(next.map((n, i) => onAverage(n, (a) => a.playerWin) * pull[i]!)) / sum(pull),
      surprises: (favourites.some(wins) ? 0 : 1) + Math.min(...routes.map((r) => r.then.surprises)),
      timings: Math.min(...routes.map((r) => r.then.timings + (r.timed ? 1 : 0))),
      window: Math.max(...routes.map((r) => Math.min(r.timed ? r.width : Infinity, r.then.window))),
      fuse: 0,
    };
  }

  /** Buses that can still win, if sent at the right moment. */
  winningMoves(state: State): number[] {
    return legalMoves(this.puzzle, state).filter((m) => wins(this.outcomes(state, m)));
  }

  /** The most forgiving winning move, or null. `timed` means other moments would lose. */
  best(state: State): (Moment & { bus: number; timed: boolean }) | null {
    const ease = (o: Outcome, timed: boolean) => Math.min(timed ? o.width : Infinity, o.then.window);
    let best: (Outcome & { bus: number; timed: boolean }) | null = null;
    for (const bus of legalMoves(this.puzzle, state)) {
      const all = this.outcomes(state, bus);
      const timed = all.some((o) => !o.then.winnable);
      for (const o of all) {
        if (o.then.winnable && (!best || ease(o, timed) > ease(best, best.timed))) best = { ...o, bus, timed };
      }
    }
    return best;
  }

  /** The most tempting legal move that loses a position that can still be won, or null. */
  trap(state: State): number | null {
    if (!this.analyse(state).winnable) return null;
    const moves = legalMoves(this.puzzle, state);
    const winning = this.winningMoves(state);
    const votes = instincts(this.puzzle, state, moves);
    let best: number | null = null;
    let most = 0;
    moves.forEach((m, i) => {
      if (!winning.includes(m) && votes[i]! > most) { best = m; most = votes[i]!; }
    });
    return best;
  }

  /** One winning sequence, or null. */
  solution(state: State = this.puzzle.start): Move[] | null {
    if (!this.analyse(state).winnable) return null;
    const moves: Move[] = [];
    while (status(this.puzzle, state) !== 'won') {
      const { bus, first } = this.best(state)!;
      moves.push({ bus, first });
      state = apply(this.puzzle, state, bus, first).state;
    }
    return moves;
  }

  metrics(): Metrics {
    const root = this.analyse();
    const moves = legalMoves(this.puzzle, this.puzzle.start);
    const votes = instincts(this.puzzle, this.puzzle.start, moves);
    const winning = this.winningMoves(this.puzzle.start);
    const top = Math.max(...votes);
    return {
      ...root,
      openingLure: root.winnable && !moves.some((m, i) => votes[i] === top && winning.includes(m)),
      lureDepth: mean(this.lures),
      states: this.memo.size,
      difficulty: -Math.log2(root.playerWin) || 0,
    };
  }
}
