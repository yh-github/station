import { EMPTY, type Bus, type Color, type Dir, type GameEvent, type Gate, type Level, type ParkedBus, type State, type Status } from './types.ts';

export const STEP: Record<Dir, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

export type Cell = readonly [x: number, y: number];

export function busCells(bus: Bus): Cell[] {
  const [dx, dy] = STEP[bus.dir];
  return Array.from({ length: bus.len }, (_, i) => [bus.x - dx * i, bus.y - dy * i] as const);
}

/** Seats for the first and second colour. */
export function busSeats(bus: Bus): readonly [number, number] {
  const second = bus.color2 === undefined ? 0 : Math.floor(bus.len / 2);
  return [bus.len - second, second];
}

export const busColors = (bus: Bus): Color[] => (bus.color2 === undefined ? [bus.color] : [bus.color, bus.color2]);

/** Cells between the front of the bus and the edge, nearest first. */
export function exitPath(level: Level, bus: Bus): Cell[] {
  const [dx, dy] = STEP[bus.dir];
  const path: Cell[] = [];
  let x = bus.x + dx;
  let y = bus.y + dy;
  while (x >= 0 && y >= 0 && x < level.cols && y < level.rows) {
    path.push([x, y]);
    x += dx;
    y += dy;
  }
  return path;
}

export const isOpen = (gate: Gate, turn: number) => gate.open === (turn % 2 === 0);

/** A level plus the lookups that never change while playing it. */
export interface Puzzle {
  readonly level: Level;
  /** For each bus, a bit mask of the buses parked across its exit path. */
  readonly blockers: readonly number[];
  /** For each bus, the bollards on its exit path. */
  readonly gates: readonly (readonly number[])[];
  /** For each bus, all buses that leave with it, itself included, lowest first. */
  readonly convoy: readonly (readonly number[])[];
  readonly all: number;
  /** Colour of each group of passengers. */
  readonly colorOf: readonly Color[];
  readonly start: State;
}

/** Problems that make a level malformed. Says nothing about solvability. */
export function levelErrors(level: Level): string[] {
  const errors: string[] = [];
  const taken = new Map<string, number>();
  const spare = new Map<Color, number>();
  const add = (color: Color, n: number) => spare.set(color, (spare.get(color) ?? 0) + n);
  if (level.buses.length > 30) errors.push('more than 30 buses');
  if (level.stops < 1) errors.push('no stops');
  level.buses.forEach((bus, i) => {
    const seats = busSeats(bus);
    add(bus.color, seats[0]);
    if (bus.color2 !== undefined) add(bus.color2, seats[1]);
    if (bus.color2 === bus.color) errors.push(`bus ${i} shares with its own colour`);
    for (const [x, y] of busCells(bus)) {
      if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) errors.push(`bus ${i} is outside the lot`);
      const other = taken.get(`${x},${y}`);
      if (other !== undefined) errors.push(`buses ${other} and ${i} overlap`);
      taken.set(`${x},${y}`, i);
    }
  });
  for (const { x, y } of level.gates ?? []) {
    if (taken.has(`${x},${y}`)) errors.push(`bollards at ${x},${y} are on something else`);
    taken.set(`${x},${y}`, -1);
  }
  const linked = new Set<number>();
  for (const pair of level.links ?? []) {
    const [a, b] = pair.map((i) => level.buses[i]);
    if (!a || !b || a === b) { errors.push(`bad link ${pair}`); continue; }
    if (level.stops < 2) errors.push('linked buses need two stops');
    // Different colours, so it never matters which of the two arrives first.
    if (busColors(a).some((c) => busColors(b).includes(c))) errors.push(`link ${pair} joins one colour`);
    for (const [from, to] of [[a, pair[1]], [b, pair[0]]] as const) {
      if (exitPath(level, from).some(([x, y]) => taken.get(`${x},${y}`) === to)) errors.push(`link ${pair} blocks itself`);
    }
    for (const i of pair) {
      if (linked.has(i)) errors.push(`bus ${i} is linked twice`);
      linked.add(i);
    }
  }
  const { length } = level.ring;
  if (length < 4 || length % 2) errors.push('the carousel needs an even number of tiles, at least 4');
  if (level.ring.some((c, i) => c === EMPTY && level[i % 2 ? 'right' : 'left'].length)) errors.push('an empty tile could be refilled at the start');
  for (const color of [...level.ring, ...level.left, ...level.right]) if (color !== EMPTY) add(color, -1);
  for (const [color, n] of spare) if (n !== 0) errors.push(`colour ${color}: seats minus passengers is ${n}`);
  return errors;
}

export function compile(level: Level): Puzzle {
  const errors = levelErrors(level);
  if (errors.length) throw new Error(`Bad level ${level.id}: ${errors.join('; ')}`);
  const owner = new Map<string, number>();
  level.buses.forEach((bus, i) => busCells(bus).forEach(([x, y]) => owner.set(`${x},${y}`, i)));
  const paths = level.buses.map((bus) => exitPath(level, bus));
  const convoy = level.buses.map((_, i) => [i]);
  for (const [a, b] of level.links ?? []) convoy[a] = convoy[b] = a < b ? [a, b] : [b, a];
  return {
    level,
    convoy,
    blockers: paths.map((path) => path.reduce((mask, [x, y]) => {
      const other = owner.get(`${x},${y}`);
      return other === undefined ? mask : mask | (1 << other);
    }, 0)),
    gates: paths.map((path) =>
      (level.gates ?? []).flatMap((g, i) => (path.some(([x, y]) => g.x === x && g.y === y) ? [i] : []))),
    all: 2 ** level.buses.length - 1,
    colorOf: [...level.ring, ...level.left, ...level.right],
    start: { gone: 0, turn: 0, ring: level.ring.map((c, i) => (c === EMPTY ? EMPTY : i)), fromLeft: 0, fromRight: 0, parked: [] },
  };
}

/** Where tiles meet the queues, in tiles past the gate. */
export const entries = (tiles: number) => ({ left: tiles / 2 - 1, right: tiles / 2 + 1 });

const wrap = (i: number, n: number) => ((i % n) + n) % n;

export type Refusal =
  | { readonly reason: 'gone' }
  | { readonly reason: 'noStop' }
  | { readonly reason: 'blocked'; readonly buses: readonly number[]; readonly gates: readonly number[] };

/** The part of a state that decides which buses may leave. */
export type Lot = Pick<State, 'gone' | 'turn'> & { readonly parked: readonly unknown[] };

/** Why a bus (with any linked bus) cannot leave now, or null if it can. */
export function refusal(puzzle: Puzzle, state: Lot, bus: number): Refusal | null {
  if ((state.gone >> bus) & 1) return { reason: 'gone' };
  const convoy = puzzle.convoy[bus]!;
  const mask = convoy.reduce((m, i) => m | puzzle.blockers[i]!, 0) & ~state.gone;
  const gates = convoy.flatMap((i) => puzzle.gates[i]!.filter((g) => !isOpen(puzzle.level.gates![g]!, state.turn)));
  if (mask || gates.length) {
    const buses = puzzle.level.buses.flatMap((_, i) => ((mask >> i) & 1 ? [i] : []));
    return { reason: 'blocked', buses, gates };
  }
  return state.parked.length + convoy.length > puzzle.level.stops ? { reason: 'noStop' } : null;
}

/** Buses that can leave now. A linked pair is one move, listed under its lowest bus. */
export function legalMoves(puzzle: Puzzle, state: State): number[] {
  const free = puzzle.level.stops - state.parked.length;
  const moves: number[] = [];
  if (free <= 0) return moves;
  for (let i = 0; i < puzzle.convoy.length; i++) {
    const convoy = puzzle.convoy[i]!;
    if (convoy[0] !== i || (state.gone >> i) & 1 || convoy.length > free) continue;
    if (convoy.every((b) => !(puzzle.blockers[b]! & ~state.gone) &&
        puzzle.gates[b]!.every((g) => isOpen(puzzle.level.gates![g]!, state.turn)))) moves.push(i);
  }
  return moves;
}

/** A choice of moment: the first tile to pass the open doors, and how many tiles' worth of
 *  waiting leads to the same result. */
export interface Moment { readonly first: number; readonly width: number }

/**
 * The moments worth telling apart. Until a matching group reaches the gate nothing
 * happens, so all moments before the same group are equivalent.
 */
export function moments(puzzle: Puzzle, state: State, bus: number): Moment[] {
  const colors = puzzle.convoy[bus]!.flatMap((b) => busColors(puzzle.level.buses[b]!));
  const n = state.ring.length;
  const tiles = state.ring.flatMap((g, i) => (g !== EMPTY && colors.includes(puzzle.colorOf[g]!) ? [i] : []));
  if (!tiles.length) return [{ first: 0, width: n }];
  return tiles.map((first, i) => ({ first, width: tiles.length === 1 ? n : wrap(first - tiles.at(i - 1)!, n) }));
}

/**
 * The only function that changes the game. Everything else derives from it.
 * `first` is the tile at the gate when the doors open. Runs the carousel until all is calm.
 */
export function apply(puzzle: Puzzle, state: State, bus: number, first: number): { state: State; events: GameEvent[]; ticks: number } {
  const no = refusal(puzzle, state, bus);
  if (no) throw new Error(`Illegal move: bus ${bus} (${no.reason})`);
  const { buses, left, right } = puzzle.level;
  const { colorOf } = puzzle;
  const ring = [...state.ring];
  const n = ring.length;
  const at = entries(n);
  let { fromLeft, fromRight, gone } = state;

  const parked: ParkedBus[] = [...state.parked];
  for (const b of puzzle.convoy[bus]!) {
    parked.push({ bus: b, left: busSeats(buses[b]!) });
    gone |= 1 << b;
  }
  /** `parked` is in arrival order, so the earliest bus with a free seat fills first. */
  const taker = (color: Color) => parked.findIndex(({ bus: b, left: free }) =>
    (free[0] > 0 && buses[b]!.color === color) || (free[1] > 0 && buses[b]!.color2 === color));
  const events: GameEvent[] = [];
  // A whole lap without an event means there will never be another one.
  let ticks = 0;
  for (let tick = 0; tick < ticks + n; tick++) {
    const tile = (first + tick) % n;
    const before = events.length;
    const group = ring[tile]!;
    const i = group === EMPTY ? -1 : taker(colorOf[group]!);
    if (i >= 0) {
      const p = parked[i]!;
      const second = buses[p.bus]!.color !== colorOf[group];
      const free = second ? [p.left[0], p.left[1] - 1] as const : [p.left[0] - 1, p.left[1]] as const;
      ring[tile] = EMPTY;
      events.push({ tick, type: 'boarded', tile, group, bus: p.bus });
      if (free[0] + free[1] === 0) {
        events.push({ tick, type: 'busDeparted', bus: p.bus });
        parked.splice(i, 1);
      } else {
        parked[i] = { bus: p.bus, left: free };
      }
    }
    const l = wrap(tile - at.left, n);
    if (l % 2 === 0 && ring[l] === EMPTY && fromLeft < left.length) {
      ring[l] = n + fromLeft++;
      events.push({ tick, type: 'entered', tile: l, group: ring[l]!, side: 'left' });
    }
    const r = wrap(tile - at.right, n);
    if (r % 2 === 1 && ring[r] === EMPTY && fromRight < right.length) {
      ring[r] = n + left.length + fromRight++;
      events.push({ tick, type: 'entered', tile: r, group: ring[r]!, side: 'right' });
    }
    if (events.length > before) ticks = tick + 1;
  }
  return { state: { gone, turn: state.turn + 1, ring, fromLeft, fromRight, parked }, events, ticks };
}

/** Won, stuck, or neither. "Stuck" means exactly: not won, and no legal move. */
export function status(puzzle: Puzzle, state: State): Status {
  if (state.gone === puzzle.all && state.parked.length === 0) return 'won';
  return legalMoves(puzzle, state).length ? 'playing' : 'stuck';
}
