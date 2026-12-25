import { busColors, busSeats, type Puzzle } from './rules.ts';
import { EMPTY, type State } from './types.ts';

/**
 * How tempting each legal move looks to a person who has not worked the level
 * out. Three common instincts each vote for the moves they like:
 *   - fill:   send the bus that would fill up best from the carousel right now
 *   - dig:    clear the way to the easiest bus for the commonest colour on the carousel
 *   - opener: send the bus that frees the most others
 * Returns 0-3 votes per move. A move that many instincts like, but which
 * loses, is a lure.
 */
export function instincts(puzzle: Puzzle, state: State, moves: readonly number[]): number[] {
  const { level, blockers, convoy } = puzzle;
  const here = ~state.gone;
  const count = new Map<number, number>();
  for (const g of state.ring) if (g !== EMPTY) count.set(puzzle.colorOf[g]!, (count.get(puzzle.colorOf[g]!) ?? 0) + 1);
  const waiting = level.buses.map((b, i) => ((here >> i) & 1 ? busColors(b).map((c) => count.get(c) ?? 0) : [0]));
  const commonest = Math.max(...waiting.flat());

  let dig = 0;
  let digSize = Infinity;
  for (let i = 0; i < level.buses.length; i++) {
    if (!((here >> i) & 1) || !waiting[i]!.includes(commonest)) continue;
    let need = 0;
    const queue = [i];
    for (let b = queue.pop(); b !== undefined; b = queue.pop()) {
      if ((need >> b) & 1) continue;
      need |= 1 << b;
      queue.push(...convoy[b]!);
      for (let m = blockers[b]! & here; m; m &= m - 1) queue.push(31 - Math.clz32(m & -m));
    }
    const size = bits(need);
    if (size < digSize) { dig = need; digSize = size; }
    else if (size === digSize) dig |= need;
  }

  /** Share of the move's seats that could be taken at once. */
  const fill = moves.map((m) => {
    let taken = 0;
    let seats = 0;
    for (const b of convoy[m]!) busSeats(level.buses[b]!).forEach((n, k) => {
      seats += n;
      taken += Math.min(n, waiting[b]![k] ?? 0);
    });
    return taken / seats;
  });
  const frees = moves.map((m) => {
    const after = convoy[m]!.reduce((left, b) => left & ~(1 << b), here);
    return blockers.filter((b, i) => (after >> i) & 1 && b & here && !(b & after)).length;
  });
  const fullest = Math.max(...fill);
  const most = Math.max(...frees);
  return moves.map((m, i) =>
    (convoy[m]!.some((b) => (dig >> b) & 1) ? 1 : 0) + (fullest > 0 && fill[i] === fullest ? 1 : 0) + (most > 0 && frees[i] === most ? 1 : 0));
}

function bits(mask: number): number {
  let n = 0;
  for (; mask; mask &= mask - 1) n++;
  return n;
}
