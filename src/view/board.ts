import { busCells, busSeats, exitPath, isOpen, STEP } from '../core/rules.ts';
import type { Bus, Dir, Group, Level } from '../core/types.ts';
import { DRIVE, type Session } from '../game/session.ts';
import { Crowd } from './crowd.ts';
import { busLength, CELL, HEIGHT, LOT, Path, ROAD_Y, slotWidth, slotX, STATION, STOP_Y, TICK_MS, WIDTH, type Point } from './layout.ts';
import { PALETTE } from './palette.ts';

const HOLD_MS = 300;
const ANGLE: Record<Dir, number> = { right: 0, down: 90, left: 180, up: -90 };

interface Pose { x: number; y: number; angle: number; scale: number }
interface BusNode { group: SVGGElement; seats: SVGGElement[]; symbols: SVGPathElement[]; home: Pose; marker: SVGGElement }
/** Where a bus is: in the lot, at a stop (by number), or away. */
type Place = 'lot' | number | 'away';
interface Trip { readonly start: number; readonly ms: number; readonly draw: (t: number) => void }

const NS = 'http://www.w3.org/2000/svg';
function el<K extends keyof SVGElementTagNameMap>(
  name: K, attrs: Record<string, string | number>, parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.append(node);
  return node;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** Draws the session as it is each frame, and turns touches into taps. */
export class Board {
  readonly element = document.createElement('div');
  onTap: (bus: number) => void = () => {};
  private readonly svg: SVGSVGElement;
  private readonly crowd: Crowd;
  private readonly session: Session;
  private readonly level: Level;
  private readonly lotX: number;
  private readonly lotY: number;
  private readonly preview: SVGGElement;
  private readonly stops: SVGGElement;
  private readonly gates: SVGGElement[];
  private readonly buses: BusNode[];
  private readonly chains: SVGGElement[];
  private readonly places: Place[];
  private readonly trips = new Map<number, Trip>();
  private drawn = -1;

  constructor(session: Session) {
    this.session = session;
    const level = this.level = session.puzzle.level;
    this.lotX = LOT.x + ((LOT.cols - level.cols) * CELL) / 2;
    this.lotY = LOT.y + ((LOT.rows - level.rows) * CELL) / 2;
    this.element.className = 'board';
    this.svg = el('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'group', 'aria-label': 'Bus lot' });
    el('rect', { x: 0, y: 0, width: WIDTH, height: STOP_Y + 28, rx: 14, class: 'platform' }, this.svg);
    this.stops = el('g', {}, this.svg);
    const width = slotWidth(level.stops);
    for (let i = 0; i < level.stops; i++) {
      el('rect', { x: slotX(i, level.stops) - width / 2, y: STOP_Y - 23, width, height: 46, rx: 8, class: 'stop' }, this.stops);
    }
    el('rect', { x: this.lotX, y: this.lotY, width: level.cols * CELL, height: level.rows * CELL, rx: 6, class: 'lot' }, this.svg);
    for (let x = 0; x < level.cols; x++) for (let y = 0; y < level.rows; y++) {
      el('circle', { cx: this.lotX + (x + 0.5) * CELL, cy: this.lotY + (y + 0.5) * CELL, r: 1.6, class: 'dot' }, this.svg);
    }
    this.gates = (level.gates ?? []).map((g) => this.makeGate(g.x, g.y));
    this.preview = el('g', { class: 'preview' }, this.svg);
    this.buses = level.buses.map((bus, i) => this.makeBus(bus, i));
    this.chains = (level.links ?? []).map(([a, b]) => this.makeChain(a, b));
    this.crowd = new Crowd(session);
    this.crowd.canvas.style.height = `${(STATION / HEIGHT) * 100}%`;
    this.element.append(this.svg, this.crowd.canvas);
    this.places = level.buses.map((_, i) => this.placeOf(i));
    this.places.forEach((_, i) => this.settle(i));
  }

  // --- each frame ---------------------------------------------------------

  /** `now` is play time in ms, `time` the session clock with its fraction, `dt` seconds since the last frame. */
  draw(now: number, time: number, dt: number): void {
    if (this.drawn !== this.session.version) this.update(now);
    for (const [bus, trip] of this.trips) {
      const t = (now - trip.start) / trip.ms;
      if (t >= 1) {
        this.trips.delete(bus);
        this.settle(bus);
      } else if (t >= 0) trip.draw(t);
    }
    this.crowd.draw(time, dt, 1000 / TICK_MS);
  }

  private placeOf(bus: number): Place {
    if (!((this.session.gone >> bus) & 1)) return 'lot';
    const slot = this.session.stops.indexOf(bus);
    return slot < 0 ? 'away' : slot;
  }

  /** Catches up with the session. Buses drive to their new place, except when a move is taken back. */
  private update(now: number): void {
    this.drawn = this.session.version;
    this.clearMarks();
    this.buses.forEach((_, i) => {
      const [from, to] = [this.places[i]!, this.placeOf(i)];
      this.fill(i, this.session.seats[i]!);
      if (from === to) return;
      this.places[i] = to;
      if (from === 'lot' && typeof to === 'number') this.trips.set(i, this.tripToStop(i, to, now));
      else if (typeof from === 'number' && to === 'away') this.trips.set(i, this.tripAway(i, from, now));
      else {
        this.trips.delete(i);
        this.settle(i);
      }
      this.buses[i]!.group.setAttribute('tabindex', to === 'lot' ? '0' : '-1');
      this.buses[i]!.group.classList.toggle('parked', to !== 'lot');
    });
    this.level.links?.forEach(([a], i) => this.chains[i]!.setAttribute('visibility', this.places[a] === 'lot' ? 'visible' : 'hidden'));
    this.drawGates(this.session.turn);
    this.crowd.describe();
  }

  /** Puts a bus exactly where it belongs. */
  private settle(bus: number): void {
    const place = this.places[bus]!;
    const { group, home } = this.buses[bus]!;
    group.setAttribute('visibility', place === 'away' ? 'hidden' : 'visible');
    if (place !== 'away') this.pose(bus, place === 'lot' ? home : this.stopPose(bus, place));
  }

  private tripToStop(index: number, slot: number, start: number): Trip {
    const { home } = this.buses[index]!;
    const stop = this.stopPose(index, slot);
    const route = this.exitRoute(this.level.buses[index]!, home, slot);
    return { start, ms: DRIVE * TICK_MS * 0.9, draw: (t) => {
      const p = route.spot(ease(t) * route.length, 14);
      const end = Math.max(0, (t - 0.75) / 0.25);
      this.pose(index, { ...p, angle: t < 0.06 ? home.angle : p.angle * (1 - end), scale: 1 + (stop.scale - 1) * t });
    } };
  }

  /** Waits a moment, so that the last passengers can get in. */
  private tripAway(index: number, slot: number, now: number): Trip {
    const stop = this.stopPose(index, slot);
    const route = new Path([[stop.x, stop.y], [stop.x + 30, ROAD_Y], [WIDTH + 90, ROAD_Y]]);
    return { start: now + TICK_MS * 0.6, ms: TICK_MS * 0.9, draw: (t) =>
      this.pose(index, { ...route.spot(t * t * route.length, 14), scale: stop.scale }) };
  }

  // --- geometry -----------------------------------------------------------

  private stopPose(bus: number, slot: number): Pose {
    const { stops } = this.level;
    const scale = Math.min(0.9, (slotWidth(stops) - 8) / busLength(this.level.buses[bus]!));
    return { x: slotX(slot, stops), y: STOP_Y, angle: 0, scale };
  }

  private exitRoute(bus: Bus, home: Pose, slot: number): Path {
    const left = LOT.x / 2;
    const right = WIDTH - LOT.x / 2;
    const bottom = this.lotY + this.level.rows * CELL + 8;
    const target = slotX(slot, this.level.stops);
    const start: Point = [home.x, home.y];
    const side = home.x < WIDTH / 2 ? left : right;
    const out: Record<Dir, Point[]> = {
      up: [[home.x, ROAD_Y]],
      left: [[left, home.y], [left, ROAD_Y]],
      right: [[right, home.y], [right, ROAD_Y]],
      down: [[home.x, bottom], [side, bottom], [side, ROAD_Y]],
    };
    return new Path([start, ...out[bus.dir], [target, ROAD_Y], [target, STOP_Y]]);
  }

  // --- drawing ------------------------------------------------------------

  private makeBus(bus: Bus, index: number): BusNode {
    const color = PALETTE[bus.color]!;
    const cells = busCells(bus);
    const mid = (k: 0 | 1) => cells.reduce((n, c) => n + c[k], 0) / cells.length + 0.5;
    const home = { x: this.lotX + mid(0) * CELL, y: this.lotY + mid(1) * CELL, angle: ANGLE[bus.dir], scale: 1 };
    const group = el('g', {
      class: 'bus', tabindex: 0, role: 'button', 'data-bus': index,
      'aria-label': this.describe(bus, index),
    }, this.svg);
    const half = busLength(bus) / 2;
    el('rect', { x: -half - 3, y: -CELL / 2, width: 2 * half + 6, height: CELL, fill: 'transparent' }, group);
    const body = el('g', { class: 'body' }, group);
    el('rect', { x: -half, y: -16, width: 2 * half, height: 36, rx: 8, class: 'shadow' }, body);
    el('rect', { x: -half, y: -19, width: 2 * half, height: 37, rx: 8, fill: color.fill, class: 'shell' }, body);
    const [firstSeats] = busSeats(bus);
    const color2 = bus.color2 === undefined ? color : PALETTE[bus.color2]!;
    const first = -half + 17;
    const gap = (half - 42 - first) / (bus.len - 1);
    if (bus.color2 !== undefined) { // the rear is painted in the second colour
      const w = gap * (bus.len - firstSeats) - gap / 2 + 17;
      el('path', { d: `M${-half + w}-19H${-half + 8}a8 8 0 0 0-8 8V10a8 8 0 0 0 8 8H${-half + w}Z`, fill: color2.fill }, body);
      el('path', { d: `M${-half + w}-19V18`, class: 'seam' }, body);
    }
    el('rect', { x: half - 8, y: -14, width: 5, height: 27, rx: 2.5, class: 'glass' }, body);
    el('path', { d: `M${half - 24}-8L${half - 14}-.5L${half - 24} 7`, class: 'arrow' }, body);
    const symbols: SVGPathElement[] = [];
    const seats = Array.from({ length: bus.len }, (_, i) => {
      const seat = el('g', { class: 'seat', transform: `translate(${first + gap * (bus.len - 1 - i)} -.5)` }, body);
      el('circle', { r: 11 }, seat);
      symbols.push(el('path', { d: (i < firstSeats ? color : color2).symbol }, seat));
      return seat;
    });
    const marker = el('g', { class: 'marker', visibility: 'hidden' }, group);
    el('rect', { x: -half - 1, y: -21, width: 2 * half + 2, height: 41, rx: 10 }, marker);
    this.listen(group, index);
    return { group, seats, symbols, home, marker };
  }

  private describe(bus: Bus, index: number): string {
    const [n, n2] = busSeats(bus);
    const seats = `${n} ${PALETTE[bus.color]!.name}` + (bus.color2 === undefined ? '' : ` and ${n2} ${PALETTE[bus.color2]!.name}`);
    const partner = this.session.puzzle.convoy[index]!.find((b) => b !== index);
    return `Bus ${index + 1}, seats ${seats}, facing ${bus.dir}` + (partner === undefined ? '' : `, chained to bus ${partner + 1}`);
  }

  /** Raised bollards are tall and striped; lowered ones are flat rings. */
  private makeGate(x: number, y: number): SVGGElement {
    const node = el('g', { transform: `translate(${this.lotX + (x + 0.5) * CELL} ${this.lotY + (y + 0.5) * CELL})` }, this.svg);
    el('rect', { x: -21, y: -21, width: 42, height: 42, rx: 6, class: 'pad' }, node);
    for (const px of [-11, 11]) for (const py of [-11, 11]) {
      const post = el('g', { transform: `translate(${px} ${py})` }, node);
      el('circle', { r: 6, class: 'ring' }, post);
      const up = el('g', { class: 'post' }, post);
      el('rect', { x: -6, y: -12, width: 12, height: 18, rx: 6, class: 'pole' }, up);
      el('rect', { x: -6, y: -6, width: 12, height: 5, class: 'band' }, up);
    }
    return node;
  }

  private drawGates(turn: number): void {
    this.level.gates?.forEach((g, i) => {
      const open = isOpen(g, turn);
      this.gates[i]!.setAttribute('class', open ? 'gate' : 'gate up');
      this.gates[i]!.setAttribute('role', 'img');
      this.gates[i]!.setAttribute('aria-label', `Bollards, column ${g.x + 1}, row ${g.y + 1}, ${open ? 'down' : 'up'}`);
    });
  }

  private makeChain(a: number, b: number): SVGGElement {
    const [p, q] = [this.buses[a]!.home, this.buses[b]!.home];
    const chain = el('g', { class: 'chain' }, this.svg);
    for (const name of ['chain-edge', 'chain-links']) el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: name }, chain);
    for (const end of [p, q]) el('circle', { cx: end.x, cy: end.y, r: 5 }, chain);
    return chain;
  }

  /** Points out one bus, a trap to avoid or a move to make, and perhaps who should board it first. */
  mark(bus: number, kind: 'trap' | 'move', group: Group | null = null): void {
    this.clearMarks();
    this.crowd.marked = group;
    for (const b of this.session.puzzle.convoy[bus]!) {
      const { marker, group } = this.buses[b]!;
      marker.setAttribute('class', `marker ${kind}`);
      marker.setAttribute('visibility', 'visible');
      if (kind === 'trap') {
        const cross = el('path', { d: 'M-11-11L11 11M11-11L-11 11', class: 'cross' }, marker);
        cross.setAttribute('transform', 'translate(0 -.5)');
      }
      group.parentNode!.insertBefore(group, this.chains[0] ?? null); // draw its outline over its neighbours
    }
  }

  clearMarks(): void {
    this.crowd.marked = null;
    for (const { marker } of this.buses) {
      marker.setAttribute('visibility', 'hidden');
      marker.querySelector('.cross')?.remove();
    }
  }

  private pose(bus: number, p: Pose): void {
    const { group, symbols } = this.buses[bus]!;
    group.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${p.angle}) scale(${p.scale})`);
    for (const symbol of symbols) symbol.setAttribute('transform', `rotate(${-p.angle})`); // stay upright
  }

  /** `left` is the free seats per colour; seats fill from the front of each part. */
  private fill(bus: number, left: readonly [number, number]): void {
    const [n, n2] = busSeats(this.level.buses[bus]!);
    this.buses[bus]!.seats.forEach((s, i) => s.classList.toggle('taken', i < n ? i < n - left[0] : i - n < n2 - left[1]));
  }

  // --- feedback -----------------------------------------------------------

  private flash(node: Element, name: string): void {
    node.classList.remove(name);
    void node.getBoundingClientRect(); // restart the CSS animation
    node.classList.add(name);
  }

  showBlocked(bus: number, blockers: readonly number[], gates: readonly number[]): void {
    for (const b of this.session.puzzle.convoy[bus]!) this.flash(this.buses[b]!.group, 'nudge');
    for (const b of blockers) this.flash(this.buses[b]!.group, 'warn');
    for (const g of gates) this.flash(this.gates[g]!, 'warn');
  }

  showNoStop(): void { this.flash(this.stops, 'warn'); }

  private showPreview(index: number): void {
    this.preview.replaceChildren();
    for (const i of this.session.puzzle.convoy[index]!) {
      const bus = this.level.buses[i]!;
      for (const [x, y] of exitPath(this.level, bus)) {
        el('rect', { x: this.lotX + x * CELL + 3, y: this.lotY + y * CELL + 3, width: CELL - 6, height: CELL - 6, rx: 8 }, this.preview);
      }
      const [dx, dy] = STEP[bus.dir];
      const { x, y } = this.buses[i]!.home;
      el('line', { x1: x, y1: y, x2: x + dx * 400, y2: y + dy * 400 }, this.preview);
    }
  }

  // --- input --------------------------------------------------------------

  /** Tap sends a bus; holding previews its path and never commits. */
  private listen(group: SVGGElement, index: number): void {
    let timer = 0;
    let armed = false;
    let from: Point = [0, 0];
    const inLot = () => !((this.session.gone >> index) & 1);
    const end = () => {
      clearTimeout(timer);
      armed = false;
      this.preview.replaceChildren();
    };
    group.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      group.setPointerCapture(e.pointerId);
      from = [e.clientX, e.clientY];
      armed = true;
      timer = window.setTimeout(() => {
        armed = false;
        if (inLot()) this.showPreview(index);
      }, HOLD_MS);
    });
    group.addEventListener('pointermove', (e) => {
      if (armed && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 24) end();
    });
    group.addEventListener('pointerup', () => {
      const tapped = armed;
      end();
      if (tapped) this.onTap(index);
    });
    group.addEventListener('pointercancel', end);
    group.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      this.onTap(index);
    });
  }
}
