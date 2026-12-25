import { apply, busSeats, compile, refusal, status, type Puzzle, type Refusal } from '../core/rules.ts';
import { Solver, type Move } from '../core/solver.ts';
import { EMPTY, type GameEvent, type Group, type Level, type State, type Status } from '../core/types.ts';

export type Hint =
  /** The position is lost. `undo` moves back it could still be won. */
  | { readonly kind: 'lost'; readonly undo: number }
  | { readonly kind: 'solvable' }
  /** A tempting bus that would lose the level. */
  | { readonly kind: 'trap'; readonly bus: number }
  /** `group` must be the first to board, if the moment matters. */
  | { readonly kind: 'move'; readonly bus: number; readonly group: Group | null };

/** Ticks from a tap until the bus is at its stop. */
export const DRIVE = 2;

interface Boarding extends Move { readonly events: readonly GameEvent[]; readonly end: State; readonly ticks: number; readonly since: number }
interface Driving { readonly bus: number; readonly arrives: number }

/**
 * One attempt at a level, in time. Every tick the carousel moves one tile.
 *
 * A tapped bus leaves at once, but doors open one departure at a time, when the
 * carousel is calm. So play is always a series of (bus, moment) moves on calm
 * states, which is exactly what the solver searches, however fast one taps.
 */
export class Session {
  readonly puzzle: Puzzle;
  /** Changes whenever something other than the clock does. */
  version = 0;
  /** Ticks so far. Tile `clock % tiles` is at the gate. */
  clock = 0;

  // What is on screen, which runs behind the rules while people board.
  ring: Group[] = [];
  fromLeft = 0;
  fromRight = 0;
  gone = 0;
  turn = 0;
  /** Buses at (or on their way to) each stop. */
  readonly stops: (number | null)[];
  readonly seats: (readonly [number, number])[];
  /** The bus each group boarded. */
  readonly aboard = new Map<Group, number>();

  private state: State;
  private history: { state: State; move: Move }[] = [];
  private boarding: Boarding | null = null;
  private driving: Driving[] = [];
  private solver: Solver | null = null;
  private hintsHere = 0;

  /** Replays saved moves, stopping at the first that is not legal. */
  constructor(level: Level, moves: readonly Move[] = []) {
    this.puzzle = compile(level);
    this.state = this.puzzle.start;
    this.stops = Array<number | null>(level.stops).fill(null);
    this.seats = level.buses.map(busSeats);
    this.show();
    for (const move of moves) {
      if (!Number.isInteger(move?.bus) || !Number.isInteger(move.first) || !level.buses[move.bus] || move.first < 0 || move.first >= level.ring.length || !this.tap(move.bus)) break;
      this.driving = [];
      const { state: end, events, ticks } = apply(this.puzzle, this.state, move.bus, move.first);
      this.boarding = { ...move, events, end, ticks, since: 0 };
      events.forEach((e) => this.happen(e));
      this.finish();
    }
  }

  get busy(): boolean { return this.boarding !== null || this.driving.length > 0; }
  /** Judged only once all is calm, so it can never be wrong for a moment. */
  get status(): Status { return this.busy ? 'playing' : status(this.puzzle, this.state); }
  get canUndo(): boolean { return this.busy || this.history.length > 0; }
  /** Moves so far, including one whose passengers are still boarding. */
  get moves(): Move[] {
    const { boarding } = this;
    return [...this.history.map((h) => h.move), ...(boarding ? [{ bus: boarding.bus, first: boarding.first }] : [])];
  }

  /** Why a bus cannot leave right now, or null. */
  refusal(bus: number): Refusal | null {
    return refusal(this.puzzle, { gone: this.gone, turn: this.turn, parked: this.stops.filter((s) => s !== null) }, bus);
  }

  tap(bus: number): boolean {
    if (this.refusal(bus)) return false;
    for (const b of this.puzzle.convoy[bus]!) {
      this.stops[this.stops.indexOf(null)] = b;
      this.gone |= 1 << b;
    }
    this.turn++;
    this.driving.push({ bus, arrives: this.clock + DRIVE });
    this.changed();
    return true;
  }

  tick(): void {
    this.clock++;
    const next = this.driving[0];
    if (!this.boarding && next && next.arrives <= this.clock) {
      this.driving.shift();
      const first = this.clock % this.ring.length;
      const { state: end, events, ticks } = apply(this.puzzle, this.state, next.bus, first);
      this.boarding = { bus: next.bus, first, events, end, ticks, since: this.clock };
      this.changed();
    }
    if (!this.boarding) return;
    const now = this.clock - this.boarding.since;
    for (const e of this.boarding.events) if (e.tick === now) this.happen(e);
    if (now >= this.boarding.ticks) this.finish();
  }

  private happen(e: GameEvent): void {
    const { buses } = this.puzzle.level;
    if (e.type === 'boarded') {
      const [a, b] = this.seats[e.bus]!;
      this.seats[e.bus] = buses[e.bus]!.color === this.puzzle.colorOf[e.group] ? [a - 1, b] : [a, b - 1];
      this.ring[e.tile] = EMPTY;
      this.aboard.set(e.group, e.bus);
    } else if (e.type === 'entered') {
      this.ring[e.tile] = e.group;
      if (e.side === 'left') this.fromLeft++;
      else this.fromRight++;
    } else {
      this.stops[this.stops.indexOf(e.bus)] = null;
    }
    this.changed();
  }

  private finish(): void {
    const { bus, first, end } = this.boarding!;
    this.history.push({ state: this.state, move: { bus, first } });
    this.state = end;
    this.boarding = null;
    this.changed();
  }

  /** Takes back the last tap, whatever stage it has reached. */
  undo(): void {
    const last = this.driving.pop();
    if (last) {
      for (const b of this.puzzle.convoy[last.bus]!) {
        this.stops[this.stops.indexOf(b)] = null;
        this.gone &= ~(1 << b);
      }
      this.turn--;
    } else if (this.boarding) {
      this.boarding = null;
      this.show();
    } else {
      const previous = this.history.pop();
      if (previous) this.state = previous.state;
      this.show();
    }
    this.changed();
  }

  restart(): void {
    this.history = [];
    this.boarding = null;
    this.driving = [];
    this.state = this.puzzle.start;
    this.show();
    this.changed();
  }

  private changed(): void {
    this.version++;
    this.hintsHere = 0;
  }

  /** Puts the calm state on screen. */
  private show(): void {
    const { state } = this;
    this.ring = [...state.ring];
    ({ fromLeft: this.fromLeft, fromRight: this.fromRight, gone: this.gone, turn: this.turn } = state);
    const keep = this.stops.map((b) => (state.parked.some((p) => p.bus === b) ? b : null));
    for (const { bus } of state.parked) if (!keep.includes(bus)) keep[keep.indexOf(null)] = bus;
    keep.forEach((b, i) => { this.stops[i] = b; });
    this.puzzle.level.buses.forEach((b, i) => {
      this.seats[i] = state.parked.find((p) => p.bus === i)?.left ?? busSeats(b);
    });
    const waiting = new Set([...state.ring, ...this.puzzle.colorOf.map((_, g) => g).filter((g) => this.queued(g))]);
    for (const g of this.aboard.keys()) if (waiting.has(g)) this.aboard.delete(g);
  }

  private queued(g: Group): boolean {
    const n = this.ring.length;
    const { left } = this.puzzle.level;
    return g < n ? false : g < n + left.length ? g - n >= this.fromLeft : g - n - left.length >= this.fromRight;
  }

  /**
   * Each request in the same position says a little more: whether it can still
   * be solved, then which bus is a trap (if one is tempting), then what to send.
   * Null while people are boarding.
   */
  hint(): Hint | null {
    if (this.busy) return null;
    this.solver ??= new Solver(this.puzzle);
    const solver = this.solver;
    if (!solver.analyse(this.state).winnable) {
      const at = this.history.findLastIndex((h) => solver.analyse(h.state).winnable);
      return { kind: 'lost', undo: this.history.length - at };
    }
    const trap = solver.trap(this.state);
    const best = solver.best(this.state)!;
    const hints: Hint[] = [
      { kind: 'solvable' },
      ...(trap === null ? [] : [{ kind: 'trap', bus: trap } as const]),
      { kind: 'move', bus: best.bus, group: best.timed ? this.state.ring[best.first]! : null },
    ];
    return hints[Math.min(this.hintsHere++, hints.length - 1)]!;
  }
}
