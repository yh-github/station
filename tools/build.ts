import { busCells, busColors, busSeats, levelErrors } from '../src/core/rules.ts';
import { EMPTY, type Bus, type Color, type Dir, type Gate, type Level } from '../src/core/types.ts';

/** The construction knobs. Solvability and difficulty are judged elsewhere. */
export interface Recipe {
  readonly cols?: number;
  readonly rows?: number;
  readonly buses: number;
  readonly colors: number;
  readonly stops: number;
  /** Tiles on the carousel. Fewer tiles show less of the queues and jam sooner. */
  readonly tiles: number;
  /** Most groups of one colour in a row. Short runs interleave demand and strain the stops. */
  readonly clump?: number;
  readonly links?: number;
  readonly gates?: number;
  readonly shared?: number;
  /** A hand-drawn lot: the search may then change only paint, links and the crowd. */
  readonly lot?: string;
}
type Rnd = (below: number) => number;

const DIRS: Dir[] = ['up', 'down', 'left', 'right'];
const ARROWS: Record<string, Dir> = { '^': 'up', v: 'down', '<': 'left', '>': 'right' };

/** Reads a drawn lot. A letter is a bus, its arrow cell the front; "+" / "-" are open / shut bollards.
 *  Every cell is two characters: "a>" front, "a " body, "+ ", "- " or ". ". */
export function readLot(text: string): { cols: number; rows: number; buses: Bus[]; gates: Gate[] } {
  const grid = text.trim().split('\n').map((row) => row.trim().padEnd(99).match(/../g)!);
  const cols = Math.max(...text.trim().split('\n').map((row) => Math.ceil(row.trim().length / 2)));
  const cells = grid.flatMap((row, y) => row.slice(0, cols).map((c, x) => ({ name: c[0]!, mark: c[1]!, x, y })));
  const buses = cells.filter((c) => ARROWS[c.mark]).map(({ name, mark, x, y }) =>
    ({ x, y, dir: ARROWS[mark]!, len: cells.filter((c) => c.name === name).length, color: 0 }));
  const drawn = buses.flatMap((b) => busCells(b).map(String)).sort();
  const wanted = cells.filter((c) => /[a-z]/i.test(c.name)).map((c) => `${c.x},${c.y}`).sort();
  if (drawn.join() !== wanted.join()) throw new Error(`Misdrawn lot:\n${text}`);
  const gates = cells.filter((c) => '+-'.includes(c.name)).map((c) => ({ x: c.x, y: c.y, open: c.name === '+' }));
  return { cols, rows: grid.length, buses, gates };
}

const shuffle = <T>(rnd: Rnd, items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
};

const inside = (level: Pick<Level, 'cols' | 'rows'>, bus: Bus) =>
  busCells(bus).every(([x, y]) => x >= 0 && y >= 0 && x < level.cols && y < level.rows);

/** Random crowd, in runs of one colour, with one group per seat. */
function crowdFor(rnd: Rnd, buses: readonly Bus[], clump: number, tiles: number): Crowd {
  const seats = new Map<Color, number>();
  for (const b of buses) {
    const n = busSeats(b);
    busColors(b).forEach((c, k) => seats.set(c, (seats.get(c) ?? 0) + n[k]!));
  }
  const groups: Color[][] = [];
  for (const [color, total] of seats) {
    for (let left = total; left > 0; ) {
      const n = Math.min(left, 1 + rnd(clump));
      groups.push(Array<Color>(n).fill(color));
      left -= n;
    }
  }
  const all = shuffle(rnd, groups).flat();
  return split(all, tiles, Math.ceil(Math.max(0, all.length - tiles) / 2));
}

type Crowd = Pick<Level, 'ring' | 'left' | 'right'>;
/** Deals one row of groups out as carousel, left queue and right queue. */
const split = (all: readonly Color[], tiles: number, left: number): Crowd => ({
  ring: Array.from({ length: tiles }, (_, i) => all[i] ?? EMPTY),
  left: all.slice(tiles, tiles + left),
  right: all.slice(tiles + left),
});

/** Two buses close enough for their chain to be readable. */
function randomLink(rnd: Rnd, buses: readonly Bus[], used: ReadonlySet<number>): [number, number] | null {
  const mid = (b: Bus) => { const c = busCells(b); return [(c[0]![0] + c.at(-1)![0]) / 2, (c[0]![1] + c.at(-1)![1]) / 2] as const; };
  const pairs: [number, number][] = [];
  buses.forEach((a, i) => buses.forEach((b, j) => {
    const [p, q] = [mid(a), mid(b)];
    if (i < j && !used.has(i) && !used.has(j) && Math.hypot(p[0] - q[0], p[1] - q[1]) <= 3 &&
      !busColors(a).some((c) => busColors(b).includes(c))) pairs.push([i, j]);
  }));
  return pairs.length ? pairs[rnd(pairs.length)]! : null;
}

export function randomLevel(rnd: Rnd, r: Recipe): Level | null {
  const drawn = r.lot === undefined ? null : readLot(r.lot);
  const size = { cols: drawn?.cols ?? r.cols ?? 6, rows: drawn?.rows ?? r.rows ?? 7 };
  let buses: Bus[] = drawn?.buses ?? [];
  const taken = new Set<string>();
  for (let tries = 0; !drawn && tries < 300 && buses.length < r.buses; tries++) {
    const bus: Bus = { x: rnd(size.cols), y: rnd(size.rows), dir: DIRS[rnd(4)]!, len: 2 + rnd(2), color: 0 };
    const cells = busCells(bus).map(String);
    if (!inside(size, bus) || cells.some((c) => taken.has(c))) continue;
    cells.forEach((c) => taken.add(c));
    buses.push(bus);
  }
  if (buses.length < r.buses) return null;

  const paint = shuffle(rnd, buses.map((_, i) => i % r.colors));
  const mixed = new Set(shuffle(rnd, buses.map((_, i) => i)).slice(0, r.shared ?? 0));
  buses = buses.map((b, i) => ({ ...b, color: paint[i]!,
    ...(mixed.has(i) && { color2: (paint[i]! + 1 + rnd(r.colors - 1)) % r.colors }) }));

  const gates: Gate[] = drawn?.gates ?? [];
  if (!drawn) {
    const free = shuffle(rnd, Array.from({ length: size.cols * size.rows }, (_, i) => [i % size.cols, Math.floor(i / size.cols)] as const)
      .filter((c) => !taken.has(String(c))));
    for (const [x, y] of free.slice(0, r.gates ?? 0)) gates.push({ x, y, open: rnd(2) === 0 });
  }
  const links: [number, number][] = [];
  for (let n = 0; n < (r.links ?? 0); n++) {
    const link = randomLink(rnd, buses, new Set(links.flat()));
    if (!link) return null;
    links.push(link);
  }
  const level: Level = { id: '', name: '', ...size, stops: r.stops, buses, ...crowdFor(rnd, buses, r.clump ?? 2, r.tiles),
    ...(links.length && { links }), ...(gates.length && { gates }) };
  return levelErrors(level).length ? null : level;
}

/** One small random change, or null if it did not fit. */
export function mutate(rnd: Rnd, level: Level, fixedLot = false): Level | null {
  const i = rnd(level.buses.length);
  const bus = level.buses[i]!;
  const replace = (k: number, b: Bus) => level.buses.map((old, n) => (n === k ? b : old));
  let next: Level;
  const kind = rnd(fixedLot ? 4 : 8);
  if (kind <= 1) { // move a run of groups elsewhere in the crowd, or shift the queues' balance
    const all = [...level.ring, ...level.left, ...level.right].filter((c) => c !== EMPTY);
    const from = rnd(all.length);
    let n = 1;
    while (n < 3 && all[from + n] === all[from]) n++;
    const run = all.splice(from, n);
    all.splice(rnd(all.length + 1), 0, ...run);
    const queued = level.left.length + level.right.length;
    const left = Math.min(Math.ceil(queued / 2) + 2, Math.max(Math.floor(queued / 2) - 2, level.left.length + rnd(3) - 1));
    next = { ...level, ...split(all, level.ring.length, Math.min(queued, Math.max(0, left))) };
  } else if (kind === 2) { // swap the paint of two buses of the same length
    const j = rnd(level.buses.length);
    const other = level.buses[j]!;
    if (i === j || other.len !== bus.len) return null;
    const painted = (b: Bus, from: Bus): Bus => {
      const { color2: _, ...rest } = b;
      return { ...rest, color: from.color, ...(from.color2 !== undefined && { color2: from.color2 }) };
    };
    next = { ...level, buses: level.buses.map((b, k) => (k === i ? painted(b, other) : k === j ? painted(b, bus) : b)) };
  } else if (kind === 3 && level.links?.length) { // link a different pair
    const n = rnd(level.links.length);
    const others = level.links.filter((_, k) => k !== n);
    const link = randomLink(rnd, level.buses, new Set(others.flat()));
    if (!link) return null;
    next = { ...level, links: [...others, link] };
  } else if (kind === 4 && level.gates?.length) { // move or flip bollards
    const n = rnd(level.gates.length);
    next = { ...level, gates: level.gates.map((g, k) => (k !== n ? g
      : rnd(3) ? { x: rnd(level.cols), y: rnd(level.rows), open: g.open } : { ...g, open: !g.open })) };
  } else if (!fixedLot) { // move or turn a bus
    const moved: Bus = { ...bus, x: rnd(level.cols), y: rnd(level.rows), dir: DIRS[rnd(4)]! };
    if (!inside(level, moved)) return null;
    next = { ...level, buses: replace(i, moved) };
  } else return null;
  return levelErrors(next).length ? null : next;
}
